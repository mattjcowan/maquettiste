using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.Extensions.Logging.Abstractions;
using ModelContextProtocol;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace Maquettiste.Cli.Mcp;

/// <summary>
/// <c>maquettiste mcp --url &lt;server&gt; --key &lt;api key&gt;</c>: a stdio MCP server with no tools of its own that passes every message
/// through to a hosted server's <c>/mcp</c> and its answers back. It exists for servers on a company network, which Claude's connectors
/// (they connect from Anthropic's cloud) cannot reach. Before it starts it checks the address and the key, and says on stderr what is
/// wrong: a server it cannot reach, an address that is not a hosted Maquettiste server, or a key the server refuses.
/// </summary>
internal static class McpBridge
{
    /// <summary>The environment variable that may hold the key, so it need not sit in a config file's arguments (also read by <c>pull</c> and <c>push</c>).</summary>
    public const string KeyVariable = "MAQUETTISTE_KEY";

    /// <summary>How long the startup check waits for the server (30 seconds; tests shorten it). Tool calls have no limit.</summary>
    internal static TimeSpan CheckTimeout { get; set; } = TimeSpan.FromSeconds(30);

    /// <summary>The server's MCP address for what the user gave: the address as is when it ends with <c>/mcp</c>, else with <c>/mcp</c> added.</summary>
    /// <param name="url">The server address.</param>
    /// <returns>The MCP endpoint and the server's base address, or <see langword="null"/> for an address that is not http(s).</returns>
    public static (Uri Endpoint, Uri Base)? Endpoints(string url)
    {
        if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            return null;
        var path = uri.AbsolutePath.TrimEnd('/');
        var basePath = path.EndsWith("/mcp", StringComparison.OrdinalIgnoreCase) ? path[..^4] : path;
        var root = new UriBuilder(uri) { Path = basePath + "/", Query = "", Fragment = "" }.Uri;
        return (new Uri(root, "mcp"), root);
    }

    /// <summary>Refuses a server address that holds a user name or password (<c>https://user:pass@host</c>): the key goes in <c>--key</c>.</summary>
    /// <param name="url">The server address.</param>
    /// <exception cref="UsageException">The address holds user information.</exception>
    public static void RefuseUserInfo(string url)
    {
        if (Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri) && uri.UserInfo.Length > 0)
            throw new UsageException($"The server address must not hold a user name or password; give the API key with --key or {KeyVariable} instead.");
    }

    /// <summary>Checks the server and the key, then passes messages through until the client closes stdin.</summary>
    /// <param name="context">The global context (stdin, stdout, stderr).</param>
    /// <param name="url">The server address.</param>
    /// <param name="key">The API key.</param>
    /// <param name="handler">The HTTP handler (tests); <see langword="null"/> for the default.</param>
    /// <param name="ct">Cancellation (Ctrl+C).</param>
    /// <returns>The exit code: 0 when the client disconnected, 1 when the server or the key is wrong.</returns>
    public static async Task<int> RunAsync(GlobalContext context, string url, string key, HttpMessageHandler? handler, CancellationToken ct)
    {
        RefuseUserInfo(url);
        if (Endpoints(url) is not var (endpoint, root))
            throw new UsageException($"--url must be the server's http:// or https:// address; got '{url}'.");
        if (context.Environment.OpenStandardInput is not { } openInput || context.Environment.OpenStandardOutput is not { } openOutput)
            throw new UsageException("mcp needs the process's standard input and output.");

        if (root.Scheme == Uri.UriSchemeHttp && !root.IsLoopback)
            await context.Error.WriteLineAsync($"maquettiste: {root} is plain http, so the API key travels unencrypted; use https:// if the server offers it.").ConfigureAwait(false);

        // No client timeout: a tool call may run long, and the call ends when the client cancels it or closes stdin. The startup
        // check has its own short limit (CheckTimeout).
        using var http = handler is null ? new HttpClient() : new HttpClient(handler, disposeHandler: false);
        http.Timeout = Timeout.InfiniteTimeSpan;
        if (await CheckAsync(http, root, key, ct).ConfigureAwait(false) is { } problem)
        {
            await context.Error.WriteLineAsync("maquettiste: " + problem).ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }

        context.Info($"maquettiste: passing MCP messages through to {endpoint} (stdio).");
        var stdio = new DrainingStdio(openInput(), openOutput());
        await using var local = new StreamServerTransport(stdio.Input, stdio.Output, "maquettiste", NullLoggerFactory.Instance);
        var remoteTransport = new HttpClientTransport(new HttpClientTransportOptions
        {
            Endpoint = endpoint,
            Name = "maquettiste",
            TransportMode = HttpTransportMode.StreamableHttp,
            AdditionalHeaders = new Dictionary<string, string> { ["Authorization"] = "Bearer " + key },
        }, http, NullLoggerFactory.Instance, ownsHttpClient: false);
        await using var remote = await remoteTransport.ConnectAsync(ct).ConfigureAwait(false);

        var down = Task.Run(async () =>
        {
            await foreach (var message in remote.MessageReader.ReadAllAsync(ct).ConfigureAwait(false))
                await local.SendMessageAsync(message, ct).ConfigureAwait(false);
        }, ct);

        var sends = new List<Task>();
        try
        {
            await foreach (var message in local.MessageReader.ReadAllAsync(ct).ConfigureAwait(false))
            {
                sends.Add(ForwardAsync(context, local, remote, message, ct));
                sends.RemoveAll(t => t.IsCompleted);
            }

            await Task.WhenAll(sends).ConfigureAwait(false);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // Ctrl+C: stop.
        }

        await remote.DisposeAsync().ConfigureAwait(false);
        try
        {
            await down.ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is OperationCanceledException or ClientTransportClosedException or ChannelClosedException)
        {
            // Stopped: the remote side closes its reader when it is disposed.
        }

        return Program.ExitCodes.Success;
    }

    /// <summary>Sends one message to the server; a request the server cannot answer gets a JSON-RPC error back, and stderr says why.</summary>
    private static async Task ForwardAsync(GlobalContext context, ITransport local, ITransport remote, JsonRpcMessage message, CancellationToken ct)
    {
        try
        {
            await remote.SendMessageAsync(message, ct).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is HttpRequestException or McpException or IOException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            var why = ex is HttpRequestException { StatusCode: HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden }
                ? "the server refused the key (it may have been deleted, or its account blocked)"
                : ex is HttpRequestException { StatusCode: null } ? "the server cannot be reached: " + ex.Message : ex.Message;
            await context.Error.WriteLineAsync("maquettiste: " + why).ConfigureAwait(false);
            if (message is JsonRpcRequest request)
            {
                await local.SendMessageAsync(new JsonRpcError
                {
                    Id = request.Id,
                    Error = new JsonRpcErrorDetail { Code = (int)McpErrorCode.InternalError, Message = "Maquettiste server: " + why },
                }, ct).ConfigureAwait(false);
            }
        }
    }

    /// <summary>
    /// Asks the server who the key belongs to (<c>GET /api/session</c>): <see langword="null"/> when it is a hosted Maquettiste server that
    /// accepts the key, else the message to print.
    /// </summary>
    /// <param name="http">The client.</param>
    /// <param name="root">The server's base address.</param>
    /// <param name="key">The API key.</param>
    /// <param name="ct">Cancellation.</param>
    /// <param name="localMode">What to say when the server runs in local mode; <see langword="null"/> for the bridge's message.</param>
    /// <returns>The problem, or <see langword="null"/>.</returns>
    internal static async Task<string?> CheckAsync(HttpClient http, Uri root, string key, CancellationToken ct, string? localMode = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(root, "api/session"));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        HttpResponseMessage response;
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(CheckTimeout);
            response = await http.SendAsync(request, timeout.Token).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            return $"cannot reach {root} ({(ex is TaskCanceledException ? "no answer in " + CheckTimeout.TotalSeconds.ToString("0", CultureInfo.InvariantCulture) + " seconds" : ex.Message)}). Check the address and that this computer can reach the server.";
        }

        using (response)
        {
            if (response.StatusCode == HttpStatusCode.Unauthorized)
                return $"{root} refused the API key. Check it, or make a new one in the editor: account menu, API keys.";
            JsonElement body = default;
            var json = response.Content.Headers.ContentType?.MediaType?.Contains("json", StringComparison.OrdinalIgnoreCase) == true;
            if (json)
            {
                try
                {
                    body = JsonSerializer.Deserialize<JsonElement>(await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false));
                }
                catch (JsonException)
                {
                    json = false;
                }
            }

            if (!json || body.ValueKind != JsonValueKind.Object)
                return $"{root} is not a Maquettiste server (GET /api/session answered {(int)response.StatusCode}).";
            if (body.TryGetProperty("code", out var code) && code.GetString() == "password-change-required")
                return "the key's account must change its password first: sign in to the editor and change it.";
            if (!response.IsSuccessStatusCode)
                return $"{root} answered {(int)response.StatusCode}: {(body.TryGetProperty("title", out var title) ? title.GetString() : "")}";
            if (!body.TryGetProperty("mode", out var mode) || mode.GetString() != "hosted")
                return localMode is null
                    ? $"{root} is a Maquettiste editor in local mode, which has no /mcp. Run maquettiste mcp in the repository instead, or use a hosted server."
                    : $"{root} is a Maquettiste editor in local mode. " + localMode;
            return null;
        }
    }
}
