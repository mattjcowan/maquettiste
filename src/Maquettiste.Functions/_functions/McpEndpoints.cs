using System.Text.Json;
using Maquettiste.Engine;
using Maquettiste.Mcp;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using ModelContextProtocol;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace Maquettiste.Functions;

/// <summary>
/// <c>/mcp</c> in hosted mode: the model's MCP tools (the same as <c>maquettiste mcp</c>) over the protocol's streamable HTTP transport,
/// stateless, for Claude Desktop and other MCP clients. The sign-in gate identifies the caller by an API key (<c>Authorization: Bearer
/// mq_...</c>) or the session cookie and refuses an account that must change its password; each POST serves one JSON-RPC message with a
/// server that lists only the tools the caller's role allows (viewers read; editors also write; generating files on the server follows
/// the server's setting). Saves go through the editor's store, so open editors see them and they name the key's owner.
/// </summary>
public static class McpEndpoints
{
    /// <summary>The path.</summary>
    public const string Path = "/mcp";

    private static readonly string[] Roles = AccountStore.Roles;

    /// <summary>Serves one JSON-RPC message: the answer as a server-sent event stream, or 202 for a notification or a response.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="tools">The model's MCP tools.</param>
    /// <param name="store">The model store, for the checks the HTTP API makes before a settings save or a restore.</param>
    /// <param name="settings">The editor settings (the model root).</param>
    /// <returns>The answer, already written, or a problem (400 <c>too-large</c> over 4 MB, as every JSON endpoint).</returns>
    [HttpPost(Path)]
    public static async Task<IResult> Post(HttpContext context, EditorAuth auth, McpModelServer tools, ModelStore store, EditorSettings settings)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(auth);
        ArgumentNullException.ThrowIfNull(tools);
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(settings);
        if (!auth.IsHosted(context))
            return Api.NotHosted();
        if (EditorUser.From(context.User) is not { } user)
            return Api.Problem("unauthenticated", "Send an API key as Authorization: Bearer mq_...", StatusCodes.Status401Unauthorized);

        var ct = context.RequestAborted;
        var (body, tooLarge) = await Api.ReadBodyAsync(context.Request, ct).ConfigureAwait(false);
        if (tooLarge is not null)
            return tooLarge;
        JsonRpcMessage? message;
        try
        {
            message = (JsonRpcMessage?)JsonSerializer.Deserialize(body, McpJsonUtilities.DefaultOptions.GetTypeInfo(typeof(JsonRpcMessage)));
        }
        catch (JsonException)
        {
            message = null;
        }

        if (message is null)
            return Results.Json(new JsonRpcError { Error = new JsonRpcErrorDetail { Code = -32600, Message = "The body is not a JSON-RPC message." } },
                McpJsonUtilities.DefaultOptions, statusCode: StatusCodes.Status400BadRequest);
        message.Context ??= new JsonRpcMessageContext();
        message.Context.User = context.User;
        if (context.Request.Headers["MCP-Protocol-Version"].ToString() is { Length: > 0 } version)
            message.Context.ProtocolVersion = version;

        var editor = Array.IndexOf(Roles, user.Role) >= Array.IndexOf(Roles, "editor");
        var generationWrites = editor && AccountEndpoints.ServerSettingsOf(context) is { GenerationWrites: true };
        var options = tools.CreateOptions(new McpCaller
        {
            CanWrite = editor,
            GenerationWrites = generationWrites,
            Guard = (name, arguments, token) => GuardAsync(context, store, settings, auth, name, arguments, token),
        });
        options.ScopeRequests = false;

        // One server per request (stateless): no session to keep, so any request may reach any process. The request's execution context
        // flows into the tool, so a save names the caller (SaveAuthors.Current, set by the gate) in model.changed.
        var factory = NullLoggerFactory.Instance;
        var transport = new StreamableHttpServerTransport(factory) { Stateless = true, FlowExecutionContextFromRequests = true };
        var server = McpServer.Create(transport, options, factory);
        using var stop = new CancellationTokenSource();
        var run = server.RunAsync(stop.Token);
        try
        {
            var response = context.Response;
            response.Headers.ContentType = "text/event-stream";
            response.Headers.CacheControl = "no-cache,no-store";
            response.Headers.ContentEncoding = "identity";
            response.Headers["X-Accel-Buffering"] = "no";
            context.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
            if (!await transport.HandlePostRequestAsync(message, response.Body, ct).ConfigureAwait(false))
            {
                response.Headers.ContentType = default;
                response.StatusCode = StatusCodes.Status202Accepted;
            }
        }
        finally
        {
            await transport.DisposeAsync().ConfigureAwait(false);
            await stop.CancelAsync().ConfigureAwait(false);
            try
            {
                await run.ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                // Stopped after the answer.
            }

            await server.DisposeAsync().ConfigureAwait(false);
        }

        return Results.Empty;
    }

    /// <summary>
    /// The checks the HTTP API makes beyond the role, for the same actions: while a hosted server has no model, only an admin saves the
    /// settings or restores a snapshot (<see cref="ProjectEndpoints.RequireAdminWhileEmptyAsync"/>), and only an admin changes branding.
    /// </summary>
    private static async ValueTask<McpRefusal?> GuardAsync(HttpContext context, ModelStore store, EditorSettings settings, EditorAuth auth, string name,
        IReadOnlyDictionary<string, JsonElement> arguments, CancellationToken ct)
    {
        if (name is not ("save_settings" or "restore_snapshot"))
            return null;
        if (await ProjectEndpoints.RefusedWhileEmptyAsync(context, store, settings, auth, ct).ConfigureAwait(false))
            return new McpRefusal("forbidden", StatusCodes.Status403Forbidden, ProjectEndpoints.SetUpTitle);
        if (name == "save_settings" && Api.Require(context, "admin") is not null && arguments.TryGetValue("settings", out var sent)
            && await ProjectEndpoints.ChangesBrandingAsync(store, System.Text.Encoding.UTF8.GetBytes(sent.ValueKind == JsonValueKind.String ? sent.GetString() ?? "" : sent.GetRawText()), ct).ConfigureAwait(false))
            return new McpRefusal("branding-admin-only", StatusCodes.Status403Forbidden, ProjectEndpoints.BrandingTitle);
        return null;
    }

    /// <summary>The event stream a client may open for messages the server sends on its own: none here (stateless), so 405.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>405, or 404 in local mode.</returns>
    [HttpGet(Path)]
    public static IResult Get(HttpContext context, EditorAuth auth) => NotAllowed(context, auth);

    /// <summary>Ends a session: there are none here (stateless), so 405.</summary>
    /// <param name="context">The request.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>405, or 404 in local mode.</returns>
    [HttpDelete(Path)]
    public static IResult Delete(HttpContext context, EditorAuth auth) => NotAllowed(context, auth);

    private static IResult NotAllowed(HttpContext context, EditorAuth auth)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(auth);
        if (!auth.IsHosted(context))
            return Api.NotHosted();
        context.Response.Headers.Allow = "POST";
        return Api.Problem("method-not-allowed", "This server keeps no MCP sessions: send each message with POST.", StatusCodes.Status405MethodNotAllowed);
    }
}
