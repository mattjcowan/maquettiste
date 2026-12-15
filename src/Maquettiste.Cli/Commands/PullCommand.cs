using System.Globalization;
using System.IO.Compression;
using System.Net;
using Maquettiste.Engine;
using Maquettiste.Engine.Hashing;

namespace Maquettiste.Cli.Commands;

/// <summary>
/// <c>maquettiste pull [--url &lt;server&gt;] [--key &lt;key&gt;] [--force]</c>: replaces the repository's model and packs with a hosted
/// server's (<c>GET /api/project/export</c>). What the model folder holds besides the model and the packs stays: the generation
/// manifests, the schema snapshots, the stored snapshots and the run journal, so <c>maquettiste generate</c> runs as before. It works on a
/// folder with no model yet, and refreshes the schema copies in <c>.maquettiste/.schema/v1/</c> as <c>init</c> writes them. It records
/// the server and every pack file's hash in <c>.maquettiste/.cache/pull.json</c> for <c>push --packs</c>, and refuses (without
/// <c>--force</c>) to overwrite pack files changed here since the last pull. Maquettiste never runs git: whether the pulled copy is
/// committed is the team's choice.
/// </summary>
internal static class PullCommand
{
    /// <summary>Runs the command.</summary>
    /// <param name="context">The global context.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>0 when pulled; 1 when the server, the key or the archive is refused, or local pack changes would be lost.</returns>
    public static async Task<int> RunAsync(GlobalContext context, CancellationToken ct)
    {
        context.Line.Expect("pull", 1, "--url", "--key", "--force");
        var repo = context.RepoRoot();
        var record = PullRecord.Read(repo);
        var (root, key) = HostedRemote.Resolve(context, "pull", record);

        var force = context.Line.Has("--force");
        if (record is not null && !force && PushCommand.LocalChanges(repo, record) is { Count: > 0 } unpushed)
        {
            await context.Error.WriteLineAsync("maquettiste: these pack files changed here since the last pull, and pulling would replace them: "
                + List(unpushed.Select(c => c.Path).ToList()) + ". Send them first (maquettiste push --packs), or pull with --force to drop them "
                + "(a safety snapshot keeps them).").ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }

        using var http = HostedRemote.Client(context, key);
        try
        {
            return await PullAsync(context, http, repo, root, key, record, force, ct).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException && !ct.IsCancellationRequested)
        {
            await context.Error.WriteLineAsync($"maquettiste: the pull stopped: {ex.Message}").ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }
    }

    /// <summary>The most a pull downloads: what a snapshot's documents may hold together (4 GB).</summary>
    internal static long MaxDownloadBytes { get; set; } = SnapshotLimits.Default.MaxTotalBytes;

    private static async Task<int> PullAsync(GlobalContext context, HttpClient http, string repo, Uri root, string key, PullRecord? record, bool force,
        CancellationToken ct)
    {
        if (!await HostedRemote.CheckAsync(context, http, root, key, ct).ConfigureAwait(false))
            return Program.ExitCodes.Invalid;
        var user = await HostedRemote.UserAsync(http, root, ct).ConfigureAwait(false);

        var options = context.EngineOptions(repo);
        var downloads = Path.Combine(options.CacheDirectory, "pulls");
        Directory.CreateDirectory(downloads);
        var archive = new FileStream(Path.Combine(downloads, Guid.NewGuid().ToString("N") + ".zip"), FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None,
            256 * 1024, FileOptions.DeleteOnClose | FileOptions.Asynchronous);
        await using (archive.ConfigureAwait(false))
        {
            if (await DownloadAsync(context, http, root, archive, ct).ConfigureAwait(false) is { } failed)
                return failed;
            if (!HasSettings(archive))
            {
                await context.Error.WriteLineAsync($"maquettiste: {root} has no model yet; nothing was pulled. An administrator sets it up in the editor first.").ConfigureAwait(false);
                return Program.ExitCodes.Invalid;
            }

            archive.Position = 0;
            var store = new ModelStore(options);
            await using (store.ConfigureAwait(false))
            {
                // Without a pull record, a local document is a local change when the server's copy differs or the server lacks it: a
                // clone whose committed copy matches the server pulls; a model or packs the server does not have are refused.
                var guard = force ? PullGuard.SnapshotFirst : record is null ? PullGuard.Refuse : PullGuard.Replace;
                var result = await new SnapshotLibrary(store).ReplaceWorkingAsync(archive, guard, user, ChangeSource.Cli, ct).ConfigureAwait(false);
                if (result.Outcome == SnapshotPullOutcome.LocalDifferences)
                {
                    await context.Error.WriteLineAsync($"maquettiste: nothing was pulled: these files here differ from {root} or it does not have them, and "
                        + "pulling would replace them: " + List(result.LocalDifferences ?? []) + ". Pull with --force to replace them (a safety snapshot keeps "
                        + "them), or pull into another folder.").ConfigureAwait(false);
                    return Program.ExitCodes.Invalid;
                }

                if (result.Outcome != SnapshotPullOutcome.Pulled)
                {
                    var why = result.Outcome == SnapshotPullOutcome.Locked
                        ? "a generation run is in progress here; try again when it ends."
                        : "the server's model was refused: " + string.Join("; ", result.Diagnostics.Select(d => (d.FilePath is { } f ? f + ": " : "") + d.Message));
                    await context.Error.WriteLineAsync("maquettiste: nothing was pulled: " + why).ConfigureAwait(false);
                    return Program.ExitCodes.Invalid;
                }

                // The model is replaced: record it at once, whatever happens next (no cancellation).
                var stamp = TimeProvider.System.GetUtcNow().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
                await new PullRecord(root.ToString(), stamp, user, new SortedDictionary<string, string>(result.PackFiles.ToDictionary(), StringComparer.Ordinal))
                    .WriteAsync(repo, CancellationToken.None).ConfigureAwait(false);
                context.Info(Describe(root, result));
                if (result.Safety is { } safety)
                    context.Info($"Your local changes are kept in snapshot {safety.Id} (maquettiste snapshot restore {safety.Id} --packs --apply brings them back).");
                await McpCommand.RefreshSchemasAsync(context, options, ct).ConfigureAwait(false);
            }
        }

        return Program.ExitCodes.Success;
    }

    /// <summary>Downloads the archive into <paramref name="archive"/>; the exit code and a message when the server refuses.</summary>
    private static async Task<int?> DownloadAsync(GlobalContext context, HttpClient http, Uri root, Stream archive, CancellationToken ct)
    {
        HttpResponseMessage response;
        try
        {
            response = await http.GetAsync(new Uri(root, "api/project/export"), HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
        }
        catch (HttpRequestException ex)
        {
            await context.Error.WriteLineAsync($"maquettiste: cannot reach {root} ({ex.Message}).").ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }

        using (response)
        {
            if (response.StatusCode != HttpStatusCode.OK)
            {
                var why = response.StatusCode == HttpStatusCode.NotFound
                    ? "it does not offer the model for download (an older Maquettiste, or not a hosted server)"
                    : await HostedRemote.ProblemAsync(response, ct).ConfigureAwait(false);
                await context.Error.WriteLineAsync($"maquettiste: nothing was pulled: {root} refused: {why}.").ConfigureAwait(false);
                return Program.ExitCodes.Invalid;
            }

            if (response.Content.Headers.ContentLength > MaxDownloadBytes)
                return await TooLargeAsync(context, root).ConfigureAwait(false);
            await using var body = await response.Content.ReadAsStreamAsync(ct).ConfigureAwait(false);
            var buffer = new byte[256 * 1024];
            long total = 0;
            int read;
            while ((read = await body.ReadAsync(buffer, ct).ConfigureAwait(false)) > 0)
            {
                total += read;
                if (total > MaxDownloadBytes)
                    return await TooLargeAsync(context, root).ConfigureAwait(false);
                await archive.WriteAsync(buffer.AsMemory(0, read), ct).ConfigureAwait(false);
            }
        }

        return null;
    }

    private static async Task<int?> TooLargeAsync(GlobalContext context, Uri root)
    {
        await context.Error.WriteLineAsync(string.Create(CultureInfo.InvariantCulture,
            $"maquettiste: nothing was pulled: {root} sent more than {MaxDownloadBytes / (1024 * 1024)} MB, the most a pull downloads.")).ConfigureAwait(false);
        return Program.ExitCodes.Invalid;
    }

    /// <summary>The first 20 paths, and how many more.</summary>
    /// <param name="paths">The paths.</param>
    /// <returns>A list for a message.</returns>
    internal static string List(IReadOnlyList<string> paths) =>
        string.Join(", ", paths.Take(20)) + (paths.Count > 20 ? string.Create(CultureInfo.InvariantCulture, $" and {paths.Count - 20} more") : "");

    /// <summary>Whether the archive holds <c>maquettiste.json</c> (a server with no model yet sends an empty one).</summary>
    private static bool HasSettings(Stream archive)
    {
        archive.Position = 0;
        try
        {
            using var zip = new ZipArchive(archive, ZipArchiveMode.Read, leaveOpen: true);
            return zip.GetEntry("maquettiste.json") is not null;
        }
        catch (InvalidDataException)
        {
            return true; // not a zip: the engine's check says so
        }
    }

    /// <summary>What changed, in plain words.</summary>
    private static string Describe(Uri root, SnapshotPullResult result)
    {
        var packs = result.PackFilesAdded.Count + result.PackFilesChanged.Count + result.PackFilesRemoved.Count;
        if (result.ElementsAdded + result.ElementsChanged + result.ElementsRemoved + result.OtherChanged + packs == 0)
            return $"Pulled the model from {root}: nothing changed.";
        var parts = new List<string>
        {
            string.Create(CultureInfo.InvariantCulture, $"elements {result.ElementsAdded} added, {result.ElementsChanged} changed, {result.ElementsRemoved} removed"),
        };
        if (result.OtherChanged > 0)
            parts.Add(Count(result.OtherChanged, "other model file") + " changed");
        parts.Add(string.Create(CultureInfo.InvariantCulture,
            $"pack files {result.PackFilesAdded.Count} added, {result.PackFilesChanged.Count} changed, {result.PackFilesRemoved.Count} removed"));
        return $"Pulled the model from {root}: " + string.Join("; ", parts) + ".";
    }

    private static string Count(int n, string noun) => n.ToString(CultureInfo.InvariantCulture) + " " + noun + (n == 1 ? "" : "s");

    /// <summary>The hash of a file's bytes, as the pack file requests compute it.</summary>
    /// <param name="full">The file.</param>
    /// <returns>The hash.</returns>
    internal static string HashOf(string full) => ContentHash.Of(File.ReadAllBytes(full));
}
