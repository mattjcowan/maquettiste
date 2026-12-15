using System.Text;
using System.Text.Json;
using Maquettiste.Engine;
using ModelContextProtocol.Server;

namespace Maquettiste.Mcp;

/// <summary>What a tool does, so a host can offer each caller only the tools their role allows.</summary>
public enum McpToolAccess
{
    /// <summary>Reads, validates, previews or explains; changes nothing.</summary>
    Read,

    /// <summary>Changes the model, the packs, the extensions or the snapshots.</summary>
    Write,

    /// <summary>Writes generated files (<c>generate</c>, <c>apply_plan</c>).</summary>
    GenerationWrite,
}

/// <summary>A host's refusal of one tool call: the problem the tool answers.</summary>
/// <param name="Code">The stable code, as the HTTP API's.</param>
/// <param name="Status">The HTTP status the API answers with.</param>
/// <param name="Title">The plain message.</param>
public sealed record McpRefusal(string Code, int Status, string Title);

/// <summary>Who calls an <see cref="McpModelServer"/> for one request.</summary>
public sealed class McpCaller
{
    /// <summary>Whether the caller may change the model and packs (editor or admin); else only read tools are offered.</summary>
    public bool CanWrite { get; init; }

    /// <summary>Whether <c>generate</c> and <c>apply_plan</c> are offered (with <see cref="CanWrite"/>).</summary>
    public bool GenerationWrites { get; init; }

    /// <summary>The host's own check before a call, by tool name and arguments: a refusal, or <see langword="null"/> to go on.</summary>
    public Func<string, IReadOnlyDictionary<string, JsonElement>, CancellationToken, ValueTask<McpRefusal?>>? Guard { get; init; }
}

/// <summary>The settings of an <see cref="McpModelServer"/>.</summary>
public sealed class McpModelServerOptions
{
    /// <summary>The repository root (the output root), for the project name and the repository's own conventions.</summary>
    public required string RepoRoot { get; init; }

    /// <summary>What the checkout is called, which <c>get_project</c> reports; <see langword="null"/> means nothing is known.</summary>
    public WorkspaceInfo? Workspace { get; init; }

    /// <summary>The mode <c>get_project</c> reports: <c>local</c> or <c>hosted</c>.</summary>
    public string Mode { get; init; } = "local";

    /// <summary>Whether a baseline may name a folder; false on a server, where a path would name the server's own folders.</summary>
    public bool AllowFolderBaselines { get; init; }

    /// <summary>What writes are recorded as.</summary>
    public ChangeSource Source { get; init; } = ChangeSource.Cli;

    /// <summary>Where an internal failure is reported, one line each; <see langword="null"/> drops them.</summary>
    public Action<string>? Log { get; init; }
}

/// <summary>
/// The model's MCP tools for a host that serves them itself (the editor server's <c>/mcp</c>): the same tools as <c>maquettiste mcp</c>
/// over one store, made once, with server options per caller that list only the tools the caller may use.
/// </summary>
public sealed class McpModelServer
{
    private static readonly HashSet<string> GenerationWrites = new(StringComparer.Ordinal) { "apply_plan", "generate" };
    private static readonly HashSet<string> UnsavedTextTools = new(StringComparer.Ordinal) { "preview_unit", "unit_paths" };
    private static readonly string[] UnsavedTextArguments = ["overlay", "unitOverride", "parameters"];

    private readonly ModelTools _tools;
    private readonly IReadOnlyList<McpServerTool> _all;
    private readonly string _repoRoot;

    /// <summary>Creates the tools over a store and its generation service.</summary>
    /// <param name="store">The model store.</param>
    /// <param name="generation">The generation service over <paramref name="store"/>.</param>
    /// <param name="options">The host's settings.</param>
    public McpModelServer(ModelStore store, GenerationService generation, McpModelServerOptions options)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(generation);
        ArgumentNullException.ThrowIfNull(options);
        _repoRoot = options.RepoRoot;
        _tools = new ModelTools(store, generation, options.RepoRoot, new LineWriter(options.Log), options.Workspace, options.Mode,
            options.AllowFolderBaselines, options.Source);
        _all = McpServerSetup.CreateTools(_tools);
    }

    /// <summary>Every tool's name and access, ordered by name.</summary>
    public IReadOnlyList<KeyValuePair<string, McpToolAccess>> Tools =>
        [.. _all.Select(t => new KeyValuePair<string, McpToolAccess>(t.ProtocolTool.Name, AccessOf(t)))];

    /// <summary>
    /// The access of a tool: <see cref="McpToolAccess.GenerationWrite"/> for <c>generate</c> and <c>apply_plan</c>, <see cref="McpToolAccess.Read"/>
    /// for a tool marked read-only, else <see cref="McpToolAccess.Write"/>.
    /// </summary>
    /// <param name="tool">The tool.</param>
    /// <returns>The access.</returns>
    public static McpToolAccess AccessOf(McpServerTool tool)
    {
        ArgumentNullException.ThrowIfNull(tool);
        return GenerationWrites.Contains(tool.ProtocolTool.Name) ? McpToolAccess.GenerationWrite
            : tool.ProtocolTool.Annotations?.ReadOnlyHint == true ? McpToolAccess.Read
            : McpToolAccess.Write;
    }

    /// <summary>
    /// Creates server options for one caller: they list and serve only the tools the caller may use (a tool not listed cannot be called),
    /// refuse unsaved template text (<c>overlay</c>, <c>unitOverride</c>, <c>parameters</c> of <c>preview_unit</c> and <c>unit_paths</c>) to a
    /// caller who cannot write, as the HTTP API does, and run the host's own check (<see cref="McpCaller.Guard"/>) before each call.
    /// </summary>
    /// <param name="caller">Who calls.</param>
    /// <returns>The options; one per server instance.</returns>
    public McpServerOptions CreateOptions(McpCaller caller)
    {
        ArgumentNullException.ThrowIfNull(caller);
        var options = McpServerSetup.CreateOptions(_all, _tools, _repoRoot, t => AccessOf(t) switch
        {
            McpToolAccess.Read => true,
            McpToolAccess.Write => caller.CanWrite,
            _ => caller.CanWrite && caller.GenerationWrites,
        });
        options.Filters.Request.CallToolFilters.Add(next => async (request, ct) =>
        {
            var name = request.Params?.Name ?? "";
            IReadOnlyDictionary<string, JsonElement> arguments = request.Params?.Arguments is { } given
                ? given.ToDictionary(StringComparer.Ordinal)
                : new Dictionary<string, JsonElement>(StringComparer.Ordinal);
            // Unsaved text is code the server renders or runs: it needs the role that may save it (the HTTP API's rule).
            if (!caller.CanWrite && UnsavedTextTools.Contains(name)
                && UnsavedTextArguments.Any(a => arguments.TryGetValue(a, out var v) && v.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined)))
                return _tools.Refusal("forbidden", 403, "This needs the editor role.");
            if (caller.Guard is { } guard && await guard(name, arguments, ct).ConfigureAwait(false) is { } refusal)
                return _tools.Refusal(refusal.Code, refusal.Status, refusal.Title);
            return await next(request, ct).ConfigureAwait(false);
        });
        return options;
    }

    /// <summary>A writer that hands each complete line to a callback.</summary>
    private sealed class LineWriter(Action<string>? log) : TextWriter
    {
        private readonly StringBuilder _line = new();

        public override Encoding Encoding => Encoding.UTF8;

        public override void Write(char value)
        {
            lock (_line)
            {
                if (value == '\n')
                {
                    var text = _line.ToString().TrimEnd('\r');
                    _line.Clear();
                    log?.Invoke(text);
                }
                else
                {
                    _line.Append(value);
                }
            }
        }
    }
}
