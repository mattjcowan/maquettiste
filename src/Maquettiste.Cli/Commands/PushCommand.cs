using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Maquettiste.Engine.Writing;

namespace Maquettiste.Cli.Commands;

/// <summary>
/// <c>maquettiste push --packs [--url &lt;server&gt;] [--key &lt;key&gt;]</c>: sends the pack files added, changed or deleted here since the
/// last pull to the server it came from, through the editor's pack file requests, each with the hash it was pulled at as
/// <c>If-Match</c>. Before writing anything it asks the server for each file's current hash: a file changed on the server since the
/// pull refuses the whole push, naming it. Model changes are never pushed (they are made in the browser or through Claude); without
/// <c>--packs</c> the command says so and sends nothing. The server's role checks decide who may write (editor).
/// </summary>
internal static class PushCommand
{
    private static readonly UTF8Encoding StrictUtf8 = new(false, true);

    /// <summary>One pack file that differs from the pull record.</summary>
    /// <param name="Path">The model-relative path (<c>templates/&lt;pack&gt;/…</c>).</param>
    /// <param name="Change"><c>added</c>, <c>changed</c> or <c>deleted</c>.</param>
    /// <param name="Base">The hash recorded at the pull, or <see langword="null"/> for an added file.</param>
    internal sealed record LocalChange(string Path, string Change, string? Base)
    {
        /// <summary>The pack's name.</summary>
        public string Pack => Path.Split('/')[1];

        /// <summary>The path inside the pack.</summary>
        public string File => Path[("templates/" + Pack + "/").Length..];
    }

    /// <summary>Runs the command.</summary>
    /// <param name="context">The global context.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>0 when pushed (or nothing to push); 1 when refused.</returns>
    public static async Task<int> RunAsync(GlobalContext context, CancellationToken ct)
    {
        context.Line.Expect("push", 1, "--packs", "--url", "--key");
        if (!context.Line.Has("--packs"))
        {
            await context.Error.WriteLineAsync("maquettiste: push sends pack files only: run maquettiste push --packs. Model changes are not pushed from a "
                + "repository; make them in the browser or through Claude, then pull. Nothing was sent.").ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }

        var repo = context.RepoRoot();
        if (PullRecord.Read(repo) is not { } record)
        {
            await context.Error.WriteLineAsync($"maquettiste: nothing was pulled here ({PullRecord.PathOf(repo)} does not exist); run maquettiste pull first.").ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }

        var (root, key) = HostedRemote.Resolve(context, "push", record);
        if (!string.Equals(root.ToString(), record.Server, StringComparison.OrdinalIgnoreCase))
        {
            await context.Error.WriteLineAsync($"maquettiste: this model was pulled from {record.Server}, not {root}; push goes back to the server it came from.").ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }

        var changes = LocalChanges(repo, record);
        if (changes.Count == 0)
        {
            context.Info("No pack file changed since the pull; nothing was sent.");
            return Program.ExitCodes.Success;
        }

        if (Unsendable(repo, record, changes) is { } refusal)
        {
            await context.Error.WriteLineAsync("maquettiste: " + refusal + " Nothing was sent.").ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }

        using var http = HostedRemote.Client(context, key);
        if (!await HostedRemote.CheckAsync(context, http, root, key, ct).ConfigureAwait(false))
            return Program.ExitCodes.Invalid;

        var sent = new List<string>();
        try
        {
            // Ask first, write after: a file someone changed on the server since the pull stops the push before anything is written. A
            // file whose server hash is already this repository's (sent by a push that stopped part-way) is recorded and not sent again.
            var servers = new Dictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal);
            var stale = new List<string>();
            var pending = new List<LocalChange>();
            foreach (var change in changes)
            {
                if (!servers.TryGetValue(change.Pack, out var hashes))
                    servers[change.Pack] = hashes = await ServerHashesAsync(http, root, change, ct).ConfigureAwait(false);
                var now = hashes.GetValueOrDefault(change.File);
                var mine = change.Change == "deleted" ? null : PullCommand.HashOf(Path.Combine(repo, GlobalContext.ModelFolder, change.Path));
                if (string.Equals(now, change.Base, StringComparison.Ordinal))
                    pending.Add(change);
                else if (string.Equals(now, mine, StringComparison.Ordinal))
                    Record(record, change.Path, now);
                else
                    stale.Add(change.Path);
            }

            if (stale.Count > 0)
            {
                await context.Error.WriteLineAsync("maquettiste: these pack files changed on the server since your pull: " + PullCommand.List(stale)
                    + ". Nothing was sent. Copy your changes aside, pull --force to get the server's files, then make your changes again and push.").ConfigureAwait(false);
                return Program.ExitCodes.Invalid;
            }

            // Files first, then pack.json (it may name a new template), then deletions (a unit may have stopped naming them).
            foreach (var change in pending.OrderBy(c => c.Change == "deleted" ? 2 : c.File == "pack.json" ? 1 : 0).ThenBy(c => c.Path, StringComparer.Ordinal))
            {
                Record(record, change.Path, await SendAsync(http, root, repo, change, ct).ConfigureAwait(false));
                sent.Add(change.Path);
            }

            context.Info(sent.Count == 0
                ? $"The server already had these pack files; nothing was sent: {PullCommand.List([.. changes.Select(c => c.Path)])}."
                : string.Create(CultureInfo.InvariantCulture, $"Pushed {sent.Count} pack file{(sent.Count == 1 ? "" : "s")} to {root}: ")
                    + PullCommand.List([.. pending.Select(c => c.Path + " (" + c.Change + ")")]) + ".");
            return Program.ExitCodes.Success;
        }
        catch (Exception ex) when (ex is PushRefusedException or HttpRequestException or IOException && !ct.IsCancellationRequested)
        {
            var why = ex is PushRefusedException ? ex.Message : "the push stopped: " + ex.Message;
            await context.Error.WriteLineAsync("maquettiste: " + why + (sent.Count > 0 ? " Sent before that: " + PullCommand.List(sent) + "." : " Nothing was sent.")).ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }
        finally
        {
            // What reached the server is recorded even when the push stopped, so the next push neither resends nor refuses it.
            await record.WriteAsync(repo, CancellationToken.None).ConfigureAwait(false);
        }
    }

    private static void Record(PullRecord record, string path, string? hash)
    {
        if (hash is null)
            record.PackFiles.Remove(path);
        else
            record.PackFiles[path] = hash;
    }

    /// <summary>
    /// The hash of every file of a pack on the server (<c>GET /api/packs/{pack}</c>, which lists text and binary files alike, and
    /// <c>pack.json</c> by its ETag); empty when the server has no such pack.
    /// </summary>
    private static async Task<IReadOnlyDictionary<string, string>> ServerHashesAsync(HttpClient http, Uri root, LocalChange change, CancellationToken ct)
    {
        using var response = await http.GetAsync(new Uri(root, "api/packs/" + Uri.EscapeDataString(change.Pack)), ct).ConfigureAwait(false);
        if (response.StatusCode == HttpStatusCode.NotFound)
            return new Dictionary<string, string>();
        if (!response.IsSuccessStatusCode)
            throw await Failure(response, change, ct).ConfigureAwait(false);
        var document = await response.Content.ReadFromJsonAsync<PackHashes>(ct).ConfigureAwait(false);
        var hashes = (document?.Files ?? []).Where(f => f.Path is not null && f.Hash is not null).ToDictionary(f => f.Path!, f => f.Hash!, StringComparer.Ordinal);
        if (document?.Hash is { } manifest)
            hashes["pack.json"] = manifest;
        return hashes;
    }

    private sealed record PackHashes(string? Hash, IReadOnlyList<PackFileHash>? Files);

    private sealed record PackFileHash(string? Path, string? Hash);

    /// <summary>The pack files that differ from the pull record: added, changed (by hash) or deleted, ordinal.</summary>
    /// <param name="repo">The repo root.</param>
    /// <param name="record">The pull record.</param>
    /// <returns>The changes.</returns>
    internal static List<LocalChange> LocalChanges(string repo, PullRecord record)
    {
        var model = Path.Combine(repo, GlobalContext.ModelFolder);
        var templates = Path.Combine(model, "templates");
        var local = new SortedDictionary<string, string>(StringComparer.Ordinal);
        if (Directory.Exists(templates))
        {
            foreach (var full in Directory.EnumerateFiles(templates, "*", SearchOption.AllDirectories))
            {
                var path = Path.GetRelativePath(model, full).Replace(Path.DirectorySeparatorChar, '/');
                if (path.Split('/').Length >= 3 && path.Split('/').All(s => s.Length > 0 && s[0] != '.'))
                    local[path] = PullCommand.HashOf(full);
            }
        }

        var changes = new List<LocalChange>();
        foreach (var (path, hash) in local)
        {
            if (!record.PackFiles.TryGetValue(path, out var pulled))
                changes.Add(new LocalChange(path, "added", null));
            else if (!string.Equals(pulled, hash, StringComparison.Ordinal))
                changes.Add(new LocalChange(path, "changed", pulled));
        }

        changes.AddRange(record.PackFiles.Where(p => p.Key.Split('/').Length >= 3 && !local.ContainsKey(p.Key)).Select(p => new LocalChange(p.Key, "deleted", p.Value)));
        changes.Sort((a, b) => string.CompareOrdinal(a.Path, b.Path));
        return changes;
    }

    /// <summary>Why the changes cannot be sent through the pack file requests, or <see langword="null"/>.</summary>
    private static string? Unsendable(string repo, PullRecord record, List<LocalChange> changes)
    {
        var pulledPacks = record.PackFiles.Keys.Where(p => p.EndsWith("/pack.json", StringComparison.Ordinal) && p.Split('/').Length == 3)
            .Select(p => p.Split('/')[1]).ToHashSet(StringComparer.Ordinal);
        var newPacks = changes.Select(c => c.Pack).Where(p => !pulledPacks.Contains(p)).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        if (newPacks.Count > 0)
            return $"push sends files of packs the server has; {string.Join(", ", newPacks)} {(newPacks.Count == 1 ? "is a new pack" : "are new packs")}: create {(newPacks.Count == 1 ? "it" : "them")} in the editor (Packs, New pack), pull, then copy the files in and push.";
        var removed = changes.Where(c => c.Change == "deleted" && c.File == "pack.json").Select(c => c.Pack).ToList();
        if (removed.Count > 0)
            return $"push does not remove packs; {string.Join(", ", removed)} lost its pack.json here. Remove a pack in the editor.";
        foreach (var change in changes.Where(c => c.Change != "deleted"))
        {
            try
            {
                StrictUtf8.GetString(File.ReadAllBytes(Path.Combine(repo, GlobalContext.ModelFolder, change.Path)));
            }
            catch (DecoderFallbackException)
            {
                return $"{change.Path} is not UTF-8 text; push sends text files only.";
            }
        }

        return null;
    }

    /// <summary>Sends one change; the new hash, or <see langword="null"/> for a deletion.</summary>
    private static async Task<string?> SendAsync(HttpClient http, Uri root, string repo, LocalChange change, CancellationToken ct)
    {
        var full = Path.Combine(repo, GlobalContext.ModelFolder, change.Path);
        HttpRequestMessage request;
        if (change.Change == "deleted")
        {
            request = new HttpRequestMessage(HttpMethod.Delete, FileUri(root, change));
        }
        else if (change.File == "pack.json")
        {
            request = new HttpRequestMessage(HttpMethod.Put, new Uri(root, "api/packs/" + Uri.EscapeDataString(change.Pack)))
            {
                Content = new ByteArrayContent(await File.ReadAllBytesAsync(full, ct).ConfigureAwait(false)) { Headers = { ContentType = new MediaTypeHeaderValue("application/json") } },
            };
        }
        else
        {
            request = new HttpRequestMessage(HttpMethod.Put, FileUri(root, change))
            {
                Content = JsonContent.Create(new { text = StrictUtf8.GetString(await File.ReadAllBytesAsync(full, ct).ConfigureAwait(false)) }),
            };
        }

        using (request)
        {
            if (change.Base is null)
                request.Headers.IfNoneMatch.Add(EntityTagHeaderValue.Any);
            else
                request.Headers.IfMatch.Add(new EntityTagHeaderValue("\"" + change.Base + "\""));
            using var response = await http.SendAsync(request, ct).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode)
                throw await Failure(response, change, ct).ConfigureAwait(false);
            if (change.Change == "deleted")
                return null;
            var hash = Tag(response) ?? throw new PushRefusedException($"the server saved {change.Path} but answered no hash.");
            if (hash != PullCommand.HashOf(full))
            {
                // The server keeps pack.json in canonical form: take its bytes, so the next push compares against what it holds.
                using var read = await http.GetAsync(FileUri(root, change), ct).ConfigureAwait(false);
                if (read.IsSuccessStatusCode && await read.Content.ReadFromJsonAsync<FileText>(ct).ConfigureAwait(false) is { Text: { } text })
                    await AtomicFile.WriteAsync(full, Encoding.UTF8.GetBytes(text), "push", ct).ConfigureAwait(false);
            }

            return hash;
        }
    }

    private sealed record FileText(string? Text);

    private static Uri FileUri(Uri root, LocalChange change) =>
        new(root, "api/packs/" + Uri.EscapeDataString(change.Pack) + "/file?path=" + Uri.EscapeDataString(change.File));

    private static string? Tag(HttpResponseMessage response) => response.Headers.ETag?.Tag is { } tag ? tag.Trim('"') : null;

    /// <summary>A refusal for people: the conflict, the role, or the server's own words.</summary>
    private static async Task<PushRefusedException> Failure(HttpResponseMessage response, LocalChange change, CancellationToken ct)
    {
        if (response.StatusCode == HttpStatusCode.Unauthorized)
            return new PushRefusedException("the server refused the API key.");
        var why = await HostedRemote.ProblemAsync(response, ct).ConfigureAwait(false);
        if (response.StatusCode == HttpStatusCode.Forbidden)
            return new PushRefusedException($"the server refused {change.Path}: {why}. Sending pack files needs the editor role.");
        if (response.StatusCode == HttpStatusCode.Conflict && !why.Contains("used by", StringComparison.Ordinal))
            return new PushRefusedException($"{change.Path} changed on the server since your pull; it was not sent.");
        return new PushRefusedException($"the server refused {change.Path}: {why}.");
    }

    /// <summary>The server refused a push request.</summary>
    private sealed class PushRefusedException(string message) : Exception(message);
}
