using System.Security.Cryptography;
using System.Text;
using Maquettiste.Engine;
using Maquettiste.Mcp;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.DependencyInjection;
using StaticSiteHost.Functions;

namespace Maquettiste.Functions;

/// <summary>Registers the editor's services (phase2-design.md section 3.5).</summary>
public static class EditorSetup
{
    /// <summary>
    /// Registers singletons only: <see cref="EditorSettings"/>, its <see cref="EngineOptions"/>, the <see cref="ModelStore"/> (no I/O,
    /// never throws for model content), the <see cref="GenerationService"/>, the <see cref="SnapshotLibrary"/>, the <see cref="JobQueue"/> (16 queued jobs), the sign-in
    /// state, the realtime publisher, the presence registry, the git reader, the assistant service and the backups. The container disposes the store and the queue.
    /// </summary>
    /// <param name="services">The functions' services.</param>
    /// <param name="variables">The site's variables.</param>
    /// <param name="data">The site's data folder: the model root in local mode (the compose file mounts <c>.maquettiste/</c> there); in hosted
    /// mode it holds <c>model/</c>, <c>server/</c> and <c>output/</c> (<see cref="EditorSettings.From"/>).</param>
    [ConfigureServices]
    public static void Configure(IServiceCollection services, ISiteVariables variables, DirectoryInfo data)
    {
        var settings = EditorSettings.From(variables, data);

        services.AddSingleton(settings);
        services.AddSingleton(settings.Engine);
        services.AddSingleton(sp => new ModelStore(sp.GetRequiredService<EngineOptions>()));
        // A plan's against takes snapshot ids only (AllowFolderBaselines stays false): a path would name a folder of the server.
        services.AddSingleton(sp => new GenerationService(sp.GetRequiredService<ModelStore>(), sp.GetRequiredService<EngineOptions>())
        {
            Baselines = sp.GetRequiredService<SnapshotLibrary>(),
        });
        services.AddSingleton(sp => new DatabaseTables(sp.GetRequiredService<GenerationService>()));
        services.AddSingleton(sp => new SnapshotLibrary(sp.GetRequiredService<ModelStore>()));
        services.AddSingleton(sp => new JobQueue(sp.GetRequiredService<GenerationService>(), sp.GetRequiredService<EngineOptions>(), capacity: 16));
        services.AddSingleton<EditorAuth>();
        services.AddSingleton<EditorEvents>();
        services.AddSingleton<PresenceRegistry>();
        services.AddSingleton<GitStatusReader>();
        services.AddSingleton<AssistService>();
        services.AddSingleton<AccountStore>();
        services.AddSingleton<SaveAuthors>();
        services.AddSingleton<BackupService>();
        // The MCP tools of /mcp (hosted mode): the same as maquettiste mcp, writing as the editor does, never naming a folder baseline.
        services.AddSingleton(sp => new McpModelServer(sp.GetRequiredService<ModelStore>(), sp.GetRequiredService<GenerationService>(), new McpModelServerOptions
        {
            RepoRoot = settings.Engine.RepoRoot,
            Workspace = WorkspaceDetection.Detect(settings.Engine.RepoRoot, variables.Get(EditorSettings.WorkspaceVariable)),
            Mode = "hosted",
            Source = ChangeSource.Editor,
            Log = line => sp.GetRequiredService<ILoggerFactory>().CreateLogger("Maquettiste.Mcp").LogError("maquettiste: {Line}", line),
        }));
    }
}

/// <summary>What the site variables say, built once per load without I/O (phase2-design.md section 3.2).</summary>
public sealed class EditorSettings
{
    /// <summary>The variable naming the mode: <c>local</c> (also when empty) or <c>hosted</c>.</summary>
    public const string ModeVariable = "MAQUETTISTE_MODE";

    /// <summary>The variable naming the repository root.</summary>
    public const string RepoRootVariable = "MAQUETTISTE_REPO_ROOT";

    /// <summary>The secret variable holding the editor token.</summary>
    public const string TokenVariable = "MAQUETTISTE_EDITOR_TOKEN";

    /// <summary>The secret variable holding the first admin's password in hosted mode; empty means a generated one.</summary>
    public const string AdminPasswordVariable = "MAQUETTISTE_ADMIN_PASSWORD";

    /// <summary>The variable naming the index cache root.</summary>
    public const string CacheVariable = "MAQUETTISTE_CACHE_DIR";

    /// <summary>The variable naming the local developer.</summary>
    public const string LocalUserVariable = "MAQUETTISTE_LOCAL_USER";

    /// <summary>The variable naming where the host's management UI is (the assistant's Settings link to the site's AI page); empty means none.</summary>
    public const string HostAiUrlVariable = "MAQUETTISTE_HOST_AI_URL";

    /// <summary>The variable naming the workspace the top bar shows (<see cref="WorkspaceInfo.Variable"/>); empty means what git says.</summary>
    public const string WorkspaceVariable = WorkspaceInfo.Variable;

    /// <summary>The engine options.</summary>
    public required EngineOptions Engine { get; init; }

    /// <summary>The cache root the engine's <see cref="EngineOptions.CacheDirectory"/> is a folder of.</summary>
    public required string CacheRoot { get; init; }

    /// <summary>Whether <see cref="EngineOptions.RepoRoot"/> came from <c>MAQUETTISTE_REPO_ROOT</c> (else the data folder's parent).</summary>
    public required bool RepoRootConfigured { get; init; }

    /// <summary>
    /// Hosted mode only: the folder of the server's own state (accounts, keys, server settings), <c>&lt;data&gt;/server</c>, never inside
    /// the model root; <see langword="null"/> in local mode, which has no accounts.
    /// </summary>
    public string? ServerRoot { get; init; }

    /// <summary>
    /// Builds the settings. Local mode: <c>RepoRoot</c> from <c>MAQUETTISTE_REPO_ROOT</c> (else the data folder's parent), <c>ModelRoot</c>
    /// the data folder. Hosted mode (<c>MAQUETTISTE_MODE=hosted</c> when the functions load): <c>ModelRoot</c> <c>&lt;data&gt;/model</c>,
    /// <see cref="ServerRoot"/> <c>&lt;data&gt;/server</c>, <c>RepoRoot</c> from <c>MAQUETTISTE_REPO_ROOT</c> else <c>&lt;data&gt;/output</c>.
    /// Either way <c>CacheDirectory</c> is <c>&lt;cache root&gt;/&lt;first 16 hex of SHA-256(full RepoRoot)&gt;</c>, parallelism 0.
    /// </summary>
    /// <param name="variables">The site's variables.</param>
    /// <param name="data">The site's data folder.</param>
    /// <returns>The settings.</returns>
    public static EditorSettings From(ISiteVariables variables, DirectoryInfo data)
    {
        ArgumentNullException.ThrowIfNull(variables);
        ArgumentNullException.ThrowIfNull(data);
        var hosted = ModeOf(variables) == "hosted";
        var configured = variables.Get(RepoRootVariable).Trim();
        var repoRoot = Path.TrimEndingDirectorySeparator(Path.GetFullPath(configured.Length > 0
            ? configured
            : hosted ? Path.Combine(data.FullName, "output") : data.Parent?.FullName ?? data.FullName));
        var cacheRoot = variables.Get(CacheVariable).Trim();
        if (cacheRoot.Length == 0)
            cacheRoot = Path.Combine(Path.GetTempPath(), "maquettiste-cache");
        var key = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(repoRoot)))[..16];
        return new EditorSettings
        {
            Engine = new EngineOptions
            {
                RepoRoot = repoRoot,
                ModelRoot = hosted ? Path.Combine(data.FullName, "model") : data.FullName,
                CacheDirectory = Path.Combine(cacheRoot, key),
                MaxDegreeOfParallelism = 0,
            },
            CacheRoot = cacheRoot,
            RepoRootConfigured = configured.Length > 0,
            ServerRoot = hosted ? Path.Combine(data.FullName, "server") : null,
        };
    }

    /// <summary>The mode the variables name now: <c>hosted</c> or <c>local</c>.</summary>
    /// <param name="variables">The variables.</param>
    /// <returns>The mode.</returns>
    public static string ModeOf(ISiteVariables variables) =>
        string.Equals(variables.Get(ModeVariable).Trim(), "hosted", StringComparison.OrdinalIgnoreCase) ? "hosted" : "local";
}
