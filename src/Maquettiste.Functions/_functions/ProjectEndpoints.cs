using Maquettiste.Engine;
using Maquettiste.Engine.Diagnostics;
using Maquettiste.Engine.Model;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Maquettiste.Functions;

/// <summary>The project as the editor's shell and Settings workspace see it (composed from the snapshot, the pack list and git).</summary>
/// <param name="Name"><c>settings.name</c>, else the repository folder's name.</param>
/// <param name="FormatVersion">The model format version.</param>
/// <param name="EngineVersion">The engine contract version (<see cref="Engine.EngineVersion.Value"/>), not the release.</param>
/// <param name="ProductVersion">The release running (<see cref="Engine.EngineVersion.Product"/>), such as <c>0.5.3</c>.</param>
/// <param name="Build">The build of that release (<see cref="Engine.EngineVersion.Build"/>).</param>
/// <param name="Workspace">What the checkout is called: <c>MAQUETTISTE_WORKSPACE</c>, else the git branch, else the short commit of a
/// detached head, else the linked worktree's name (<see cref="WorkspaceDetection"/>).</param>
/// <param name="Branch">The git branch, when it can be read from <c>.git</c>.</param>
/// <param name="Worktree">The linked worktree's name, or <see langword="null"/> for a main checkout.</param>
/// <param name="Repository">The main checkout's folder name, for a linked worktree.</param>
/// <param name="Mode"><c>local</c> or <c>hosted</c>.</param>
/// <param name="Settings">The typed settings.</param>
/// <param name="SettingsHash">The hash of <c>maquettiste.json</c>.</param>
/// <param name="Databases">The summaries of the database elements.</param>
/// <param name="Packs">Every pack under <c>templates/</c>, enabled or not (E2).</param>
/// <param name="PackDiagnostics">The packs' load diagnostics.</param>
/// <param name="Extensions">The extension schemas.</param>
/// <param name="Git">The git status, or <see langword="null"/> outside a git checkout.</param>
/// <param name="IconHash">The content hash of the icon <c>GET /api/project/branding/icon</c> serves, or <see langword="null"/> without one.</param>
/// <param name="ProjectKey">A stable identity of the served checkout (<see cref="ProjectEndpoints.KeyOf"/>), which the editor keys its page state by.</param>
/// <param name="Empty">Hosted mode only: the server has no model yet (no <c>maquettiste.json</c>, no element, and no file under
/// <c>templates/</c>, <c>extensions/</c> or <c>branding/</c>), so the editor shows its first-run screen and only an administrator sets the
/// model up. Always <see langword="false"/> in local mode.</param>
public sealed record ProjectInfo(string Name, int FormatVersion, string EngineVersion, string ProductVersion, string Build, string? Workspace,
    string? Branch, string? Worktree, string? Repository, string Mode, ProjectSettings Settings, string SettingsHash,
    IReadOnlyList<ElementSummary> Databases, IReadOnlyList<PackManifest> Packs, IReadOnlyList<Diagnostic> PackDiagnostics,
    IReadOnlyList<ExtensionSchema> Extensions, GitSummary? Git, string? IconHash = null, string? ProjectKey = null, bool Empty = false);

/// <summary><c>GET /api/project</c> and <c>GET</c>, <c>PUT /api/project/settings</c>.</summary>
public static class ProjectEndpoints
{
    /// <summary>The settings hash of a model folder without <c>maquettiste.json</c>.</summary>
    private static readonly string NoSettingsHash = Engine.Hashing.ContentHash.Of(ReadOnlySpan<byte>.Empty);

    /// <summary>The model folders besides <c>model/</c> whose files mean the server has a model: packs, extensions and branding.</summary>
    private static readonly string[] ContentFolders = ["templates", "extensions", "branding"];

    /// <summary>
    /// Hosted mode: while the server has no model yet (<see cref="ProjectInfo.Empty"/>), setting it up (snapshot import and restore,
    /// the settings save) is an administrator's; anyone else gets 403 <c>forbidden</c>. Once the model has content, the usual roles apply.
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="settings">The editor settings (the model root).</param>
    /// <param name="auth">The sign-in state (the mode in force).</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The refusal, or <see langword="null"/> when the caller may go on.</returns>
    public static async Task<IResult?> RequireAdminWhileEmptyAsync(HttpContext context, ModelStore store, EditorSettings settings, EditorAuth auth, CancellationToken ct) =>
        await RefusedWhileEmptyAsync(context, store, settings, auth, ct).ConfigureAwait(false)
            ? Api.Problem("forbidden", SetUpTitle, StatusCodes.Status403Forbidden)
            : null;

    /// <summary>The message of <see cref="RequireAdminWhileEmptyAsync"/>'s refusal.</summary>
    public const string SetUpTitle = "Only an administrator sets up this server's model.";

    /// <summary>The message of the <c>branding-admin-only</c> refusal.</summary>
    public const string BrandingTitle = "Only administrators change branding.";

    /// <summary>Whether <see cref="RequireAdminWhileEmptyAsync"/> refuses the caller (also for <c>/mcp</c>'s tools).</summary>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="settings">The editor settings (the model root).</param>
    /// <param name="auth">The sign-in state (the mode in force).</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns><see langword="true"/> for a non-admin on a hosted server with no model yet.</returns>
    public static async Task<bool> RefusedWhileEmptyAsync(HttpContext context, ModelStore store, EditorSettings settings, EditorAuth auth, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(settings);
        ArgumentNullException.ThrowIfNull(auth);
        if (Api.Require(context, "admin") is null || !auth.IsHosted(context))
            return false;
        return IsEmpty(await store.GetSnapshotAsync(ct).ConfigureAwait(false), settings);
    }

    /// <summary>Whether the server has no model yet (<see cref="ProjectInfo.Empty"/>, whatever the mode).</summary>
    /// <param name="store">The model store.</param>
    /// <param name="settings">The editor settings (the model root).</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns><see langword="true"/> while there is no model.</returns>
    public static async Task<bool> IsEmptyAsync(ModelStore store, EditorSettings settings, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(store);
        return IsEmpty(await store.GetSnapshotAsync(ct).ConfigureAwait(false), settings);
    }

    /// <summary>
    /// A model folder with no model yet: <c>maquettiste.json</c> was never written (its hash is the hash of no bytes), no element is
    /// loaded and no file is under <c>templates/</c>, <c>extensions/</c> or <c>branding/</c>. The settings hash is checked first, so a
    /// real model never lists a folder.
    /// </summary>
    private static bool IsEmpty(ModelSnapshot snapshot, EditorSettings settings) =>
        string.Equals(snapshot.SettingsHash, NoSettingsHash, StringComparison.Ordinal)
        && snapshot.Documents.Count == 0
        && ContentFolders.All(folder => Path.Combine(settings.Engine.ModelRoot ?? Path.Combine(settings.Engine.RepoRoot, ".maquettiste"), folder) is var full
            && (!Directory.Exists(full) || !Directory.EnumerateFiles(full, "*", SearchOption.AllDirectories).Any()));

    /// <summary>Settings, format version, databases, installed packs, extension schemas and git status.</summary>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="generation">The generation service (pack list).</param>
    /// <param name="settings">The editor settings.</param>
    /// <param name="git">The git reader.</param>
    /// <param name="auth">The sign-in state (the mode in force).</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with <see cref="ProjectInfo"/>.</returns>
    [HttpGet("/api/project")]
    public static Task<IResult> Get(HttpContext context, ModelStore store, GenerationService generation, EditorSettings settings, GitStatusReader git,
        EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(generation);
        ArgumentNullException.ThrowIfNull(settings);
        ArgumentNullException.ThrowIfNull(git);
        ArgumentNullException.ThrowIfNull(auth);
        var snapshot = await store.GetSnapshotAsync(ct).ConfigureAwait(false);
        var packs = await generation.GetPacksAsync(ct).ConfigureAwait(false);
        var status = await git.ReadAsync(ct).ConfigureAwait(false);
        var icon = await store.ReadBrandingIconAsync(ct).ConfigureAwait(false);
        var name = snapshot.Settings.Name is { Length: > 0 } n ? n : Path.GetFileName(settings.Engine.RepoRoot);
        var variables = auth.VariablesFor(context);
        var where = WorkspaceDetection.Detect(settings.Engine.RepoRoot, variables.Get(EditorSettings.WorkspaceVariable));
        var mode = EditorSettings.ModeOf(variables);
        var empty = auth.IsHosted(context) && IsEmpty(snapshot, settings);
        return Api.Json(new ProjectInfo(name, snapshot.Settings.FormatVersion, Engine.EngineVersion.Value, Engine.EngineVersion.Product,
            Engine.EngineVersion.Build, where.Workspace, where.Branch, where.Worktree, where.Repository, mode,
            snapshot.Settings, snapshot.SettingsHash, [.. snapshot.Summaries().Where(s => s.Kind == "database")], packs.Packs, packs.Diagnostics,
            [.. snapshot.Extensions.Select(e => e.Schema)], status, icon?.Hash, KeyOf(settings.Engine.RepoRoot), empty));
    });

    /// <summary>The first 16 hex digits of the SHA-256 of the full root path: the same checkout keeps its key across a rename of
    /// <c>settings.name</c>, and two checkouts with one name get two keys.</summary>
    /// <param name="repoRoot">The repository root.</param>
    /// <returns>16 lowercase hex digits.</returns>
    public static string KeyOf(string repoRoot)
    {
        ArgumentNullException.ThrowIfNull(repoRoot);
        var full = Path.TrimEndingDirectorySeparator(Path.GetFullPath(repoRoot));
        var hash = System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(full));
        return Convert.ToHexStringLower(hash)[..16];
    }

    /// <summary>The canonical <c>maquettiste.json</c> with its hash as ETag (E3).</summary>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the settings document.</returns>
    /// <param name="snapshots">The snapshots: <c>?snapshot=&lt;id&gt;</c> reads one, read-only, instead of the working model.</param>
    [HttpGet("/api/project/settings")]
    public static Task<IResult> GetSettings(HttpContext context, ModelStore store, SnapshotLibrary snapshots, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        var asOf = await SnapshotEndpoints.AsOfAsync(context, snapshots, ct).ConfigureAwait(false);
        if (asOf.Problem is { } missing)
            return missing;
        store = asOf.Store ?? store;
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        var document = await store.GetSettingsAsync(ct).ConfigureAwait(false);
        Api.SetETag(context, document.Hash);
        context.Response.Headers.CacheControl = "no-store";
        return Api.Json(document);
    });

    /// <summary>
    /// Saves <c>maquettiste.json</c> with <c>If-Match</c> (E3); a save publishes <c>project.changed</c> and revalidates. Editors save the
    /// settings (tags, locales, conventions and the rest are model content); only an admin changes <c>branding</c> (403
    /// <c>branding-admin-only</c> when an editor's save would).
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="store">The model store.</param>
    /// <param name="events">The publisher.</param>
    /// <param name="settings">The editor settings (the model root).</param>
    /// <param name="auth">The sign-in state (the mode in force).</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200, 409, 422, 428 or 400; 403 for a non-admin while a hosted server has no model yet.</returns>
    [HttpPut("/api/project/settings")]
    public static Task<IResult> SaveSettings(HttpContext context, ModelStore store, EditorEvents events, EditorSettings settings, EditorAuth auth,
        CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(events);
        if (Api.Require(context, "editor") is { } forbidden)
            return forbidden;
        if (await RequireAdminWhileEmptyAsync(context, store, settings, auth, ct).ConfigureAwait(false) is { } setUp)
            return setUp;
        if (!Api.TryGetIfMatch(context.Request, out var expected))
            return Api.PreconditionRequired();
        var (body, error) = await Api.ReadBodyAsync(context.Request, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        if (Api.Require(context, "admin") is not null && await ChangesBrandingAsync(store, body!, ct).ConfigureAwait(false))
            return Api.Problem("branding-admin-only", BrandingTitle, StatusCodes.Status403Forbidden);
        var result = await store.SaveSettingsAsync(body, expected, ChangeSource.Editor, ct).ConfigureAwait(false);
        if (result.Outcome == SaveOutcome.Saved)
        {
            Api.SetETag(context, result.Hash);
            await events.OnSettingsChangedAsync(result.Hash!, ct).ConfigureAwait(false);
        }

        return Api.Json(result, Api.StatusOf(result.Outcome));
    });

    /// <summary>
    /// Hosted mode: the working model and its packs as one snapshot archive (the zip <c>snapshot export --current --packs</c> writes), for
    /// <c>maquettiste pull</c>. Its <c>snapshot-index.json</c> lists every document with the hash the pack file requests take as
    /// <c>If-Match</c>, so <c>maquettiste push --packs</c> knows which version each pack file was. Viewers may call it: they read all of it
    /// in the editor already. The archive is written to a temporary file under the cache folder (deleted once sent), then streamed.
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="snapshots">The snapshot library (the archive writer).</param>
    /// <param name="settings">The editor settings (the cache folder).</param>
    /// <param name="auth">The sign-in state (the mode in force).</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 <c>application/zip</c>, 404 <c>not-hosted</c> in local mode, or 422 when a document is not valid JSON.</returns>
    [HttpGet("/api/project/export")]
    public static Task<IResult> Export(HttpContext context, SnapshotLibrary snapshots, EditorSettings settings, EditorAuth auth, CancellationToken ct) =>
        Api.GuardAsync(context, async () =>
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(snapshots);
        ArgumentNullException.ThrowIfNull(settings);
        ArgumentNullException.ThrowIfNull(auth);
        if (!auth.IsHosted(context))
            return Api.NotHosted();
        var folder = Path.Combine(settings.Engine.CacheDirectory, "exports");
        Directory.CreateDirectory(folder);
        var temp = new FileStream(Path.Combine(folder, Guid.NewGuid().ToString("N") + ".zip"), FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None,
            256 * 1024, FileOptions.DeleteOnClose | FileOptions.Asynchronous);
        try
        {
            var name = context.User.Identity?.Name is { Length: > 0 } who ? who : null;
            await snapshots.ExportWorkingAsync(new SnapshotCreateRequest("Pulled model", "The working model and its packs, as pulled", true, name), temp, ct)
                .ConfigureAwait(false);
            temp.Position = 0;
        }
        catch (InvalidDataException ex)
        {
            await temp.DisposeAsync().ConfigureAwait(false);
            return Api.Problem("invalid-model", ex.Message, StatusCodes.Status422UnprocessableEntity);
        }
        catch
        {
            await temp.DisposeAsync().ConfigureAwait(false);
            throw;
        }

        context.Response.Headers.CacheControl = "no-store";
        return Results.File(temp, "application/zip", "model.zip");
    });

    /// <summary>Whether a settings body's <c>branding</c> differs from the saved one (a body that is not a JSON object changes nothing here).</summary>
    /// <param name="store">The model store.</param>
    /// <param name="body">The settings document sent.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns><see langword="true"/> when the save would change branding.</returns>
    public static async Task<bool> ChangesBrandingAsync(ModelStore store, byte[] body, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(store);
        System.Text.Json.Nodes.JsonNode? sent;
        try
        {
            sent = System.Text.Json.Nodes.JsonNode.Parse(body);
        }
        catch (System.Text.Json.JsonException)
        {
            return false;
        }

        if (sent is not System.Text.Json.Nodes.JsonObject sentObject)
            return false;
        var saved = await store.GetSettingsAsync(ct).ConfigureAwait(false);
        var savedBranding = saved.Json.ValueKind == System.Text.Json.JsonValueKind.Object && saved.Json.TryGetProperty("branding", out var b)
            ? System.Text.Json.Nodes.JsonNode.Parse(b.GetRawText())
            : null;
        return !System.Text.Json.Nodes.JsonNode.DeepEquals(sentObject["branding"], savedBranding);
    }
}
