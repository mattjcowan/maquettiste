using System.Globalization;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Serialization;
using Maquettiste.Cli.Mcp;
using Maquettiste.Engine.Writing;

namespace Maquettiste.Cli.Commands;

/// <summary>
/// What <c>maquettiste pull</c> records in <c>.maquettiste/.cache/pull.json</c> (local state, never in a snapshot): the server, when, who,
/// and the hash of every pack file as pulled (or as last pushed), so <c>push --packs</c> knows each file's base version.
/// </summary>
/// <param name="Server">The server's base address.</param>
/// <param name="PulledUtc">When the pull ran (UTC, ISO 8601).</param>
/// <param name="User">The account the key belongs to, when the server said.</param>
/// <param name="PackFiles">Model-relative pack file paths (<c>templates/&lt;pack&gt;/…</c>) and their hashes, ordinal.</param>
internal sealed record PullRecord(string Server, string PulledUtc, string? User, SortedDictionary<string, string> PackFiles)
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>The record's path under a repo root.</summary>
    /// <param name="repo">The repo root.</param>
    /// <returns>The absolute path.</returns>
    public static string PathOf(string repo) => Path.Combine(repo, GlobalContext.ModelFolder, ".cache", "pull.json");

    /// <summary>Reads the record, or <see langword="null"/> when there is none (or it cannot be read).</summary>
    /// <param name="repo">The repo root.</param>
    /// <returns>The record.</returns>
    public static PullRecord? Read(string repo)
    {
        try
        {
            var record = JsonSerializer.Deserialize<PullRecord>(File.ReadAllBytes(PathOf(repo)), Options);
            return record is { Server.Length: > 0 } ? record with { PackFiles = new SortedDictionary<string, string>(record.PackFiles ?? [], StringComparer.Ordinal) } : null;
        }
        catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>Writes the record (a temporary file, then a move).</summary>
    /// <param name="repo">The repo root.</param>
    /// <param name="ct">Cancellation.</param>
    public async Task WriteAsync(string repo, CancellationToken ct)
    {
        var path = PathOf(repo);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await AtomicFile.WriteAsync(path, JsonSerializer.SerializeToUtf8Bytes(this, Options), "pull", ct).ConfigureAwait(false);
    }
}

/// <summary>The server address, the key and the HTTP client <c>pull</c> and <c>push</c> share.</summary>
internal static class HostedRemote
{
    /// <summary>The environment variable that may hold the server address.</summary>
    public const string UrlVariable = "MAQUETTISTE_URL";

    /// <summary>What <see cref="McpBridge.CheckAsync"/> says of a server in local mode.</summary>
    private const string LocalMode = "Pull and push work with a hosted server; on this computer the editor already reads the repository's model.";

    /// <summary>
    /// The server's base address (<c>--url</c>, else <c>$MAQUETTISTE_URL</c>, else the last pull's server) and the key (<c>--key</c>, else
    /// <c>$MAQUETTISTE_KEY</c>).
    /// </summary>
    /// <param name="context">The global context.</param>
    /// <param name="verb">The command, for messages.</param>
    /// <param name="record">The last pull, or <see langword="null"/>.</param>
    /// <returns>The base address and the key.</returns>
    /// <exception cref="UsageException">No address, an address that is not http(s), or no key.</exception>
    public static (Uri Root, string Key) Resolve(GlobalContext context, string verb, PullRecord? record)
    {
        var url = context.Line.Value("--url") ?? (context.Environment.GetEnvironmentVariable(UrlVariable) is { Length: > 0 } u ? u : record?.Server);
        if (string.IsNullOrWhiteSpace(url))
            throw new UsageException($"{verb} needs the server's address: --url <address>, or the environment variable {UrlVariable}.");
        McpBridge.RefuseUserInfo(url);
        if (McpBridge.Endpoints(url) is not var (_, root))
            throw new UsageException($"--url must be the server's http:// or https:// address; got '{url}'.");
        var key = context.Line.Value("--key") ?? context.Environment.GetEnvironmentVariable(McpBridge.KeyVariable);
        if (string.IsNullOrWhiteSpace(key))
            throw new UsageException($"{verb} needs an API key: --key <key>, or the environment variable {McpBridge.KeyVariable}. Make one in the editor: account menu, API keys.");
        return (root, key.Trim());
    }

    /// <summary>A client that sends the key on every request; no time limit (a large model takes a while).</summary>
    /// <param name="context">The global context (the test handler).</param>
    /// <param name="key">The API key.</param>
    /// <returns>The client.</returns>
    public static HttpClient Client(GlobalContext context, string key)
    {
        var http = context.Environment.HttpHandler is { } handler ? new HttpClient(handler, disposeHandler: false) : new HttpClient();
        http.Timeout = Timeout.InfiniteTimeSpan;
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", key);
        http.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("maquettiste", Engine.EngineVersion.Product));
        return http;
    }

    /// <summary>Checks the server and the key; writes the problem and returns <see langword="false"/> when something is wrong.</summary>
    /// <param name="context">The global context.</param>
    /// <param name="http">The client.</param>
    /// <param name="root">The base address.</param>
    /// <param name="key">The key.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>Whether to go on.</returns>
    public static async Task<bool> CheckAsync(GlobalContext context, HttpClient http, Uri root, string key, CancellationToken ct)
    {
        if (root.Scheme == Uri.UriSchemeHttp && !root.IsLoopback)
            await context.Error.WriteLineAsync($"maquettiste: {root} is plain http, so the API key travels unencrypted; use https:// if the server offers it.").ConfigureAwait(false);
        if (await McpBridge.CheckAsync(http, root, key, ct, LocalMode).ConfigureAwait(false) is not { } problem)
            return true;
        await context.Error.WriteLineAsync("maquettiste: " + problem).ConfigureAwait(false);
        return false;
    }

    /// <summary>The account name <c>GET /api/session</c> answers for the key, or <see langword="null"/>.</summary>
    /// <param name="http">The client.</param>
    /// <param name="root">The base address.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The user name.</returns>
    public static async Task<string?> UserAsync(HttpClient http, Uri root, CancellationToken ct)
    {
        try
        {
            using var document = JsonDocument.Parse(await http.GetStringAsync(new Uri(root, "api/session"), ct).ConfigureAwait(false));
            return document.RootElement.TryGetProperty("user", out var user) && user.ValueKind == JsonValueKind.Object
                && user.TryGetProperty("name", out var name) && name.ValueKind == JsonValueKind.String ? name.GetString() : null;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException)
        {
            return null;
        }
    }

    /// <summary>The <c>title</c> of a problem answer, else the status line.</summary>
    /// <param name="response">The answer.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>A message for people.</returns>
    public static async Task<string> ProblemAsync(HttpResponseMessage response, CancellationToken ct)
    {
        var status = ((int)response.StatusCode).ToString(CultureInfo.InvariantCulture);
        try
        {
            using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false));
            var root = document.RootElement;
            if (root.ValueKind == JsonValueKind.Object && root.TryGetProperty("title", out var title) && title.ValueKind == JsonValueKind.String)
                return $"{title.GetString()} ({status})";
            if (root.ValueKind == JsonValueKind.Object && root.TryGetProperty("diagnostics", out var diagnostics) && diagnostics.ValueKind == JsonValueKind.Array
                && diagnostics.GetArrayLength() > 0 && diagnostics[0].TryGetProperty("message", out var message))
                return $"{message.GetString()} ({status})";
        }
        catch (JsonException)
        {
        }

        return $"the server answered {status} {response.ReasonPhrase}";
    }
}
