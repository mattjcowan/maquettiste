using System.IO.Compression;
using Maquettiste.Engine.Diagnostics;
using Maquettiste.Engine.Loading;
using Maquettiste.Engine.Pipeline;
using Maquettiste.Engine.Snapshots;
using Maquettiste.Engine.Writing;

namespace Maquettiste.Engine;

/// <summary>The outcome of <see cref="SnapshotLibrary.ReplaceWorkingAsync"/>.</summary>
internal enum SnapshotPullOutcome
{
    /// <summary>The working model and packs are now the archive's.</summary>
    Pulled,

    /// <summary>The archive was refused by the import checks; nothing changed.</summary>
    Invalid,

    /// <summary>A generation run holds the run lock; nothing changed.</summary>
    Locked,

    /// <summary>The write was refused by the path policy; nothing changed.</summary>
    Refused,

    /// <summary>Local documents differ from the archive's and the caller asked to keep them (<see cref="SnapshotPullResult.LocalDifferences"/>); nothing changed.</summary>
    LocalDifferences,
}

/// <summary>How a pull treats local documents that differ from the archive's (documents it would change or delete).</summary>
internal enum PullGuard
{
    /// <summary>Replace them (the repository was pulled before and its pack edits were checked against the pull record).</summary>
    Replace,

    /// <summary>Refuse the pull and list them (a first pull over a model the server does not have).</summary>
    Refuse,

    /// <summary>Replace them after a safety snapshot of the working model with its packs (<c>--force</c>).</summary>
    SnapshotFirst,
}

/// <summary>What replacing the working model with an archive did (<c>maquettiste pull</c>).</summary>
/// <param name="Outcome">The outcome.</param>
/// <param name="ElementsAdded">Elements the archive has and the working model did not (by id).</param>
/// <param name="ElementsChanged">Elements whose document changed.</param>
/// <param name="ElementsRemoved">Elements the working model had and the archive does not.</param>
/// <param name="OtherChanged">Other documents (settings, locale shards, extensions, branding) written or deleted.</param>
/// <param name="PackFilesAdded">Pack files (<c>templates/&lt;pack&gt;/…</c>) written that were not there.</param>
/// <param name="PackFilesChanged">Pack files whose bytes changed.</param>
/// <param name="PackFilesRemoved">Pack files deleted.</param>
/// <param name="PackFiles">Every pack file of the archive with its hash (the ETag the pack file requests use), ordinal.</param>
/// <param name="Diagnostics">Why it was refused.</param>
/// <param name="LocalDifferences">With <see cref="PullGuard.Refuse"/>: the local documents (model-relative) that differ from the archive's or that it lacks.</param>
/// <param name="Safety">The safety snapshot taken first, if any.</param>
internal sealed record SnapshotPullResult(SnapshotPullOutcome Outcome, int ElementsAdded, int ElementsChanged, int ElementsRemoved, int OtherChanged,
    IReadOnlyList<string> PackFilesAdded, IReadOnlyList<string> PackFilesChanged, IReadOnlyList<string> PackFilesRemoved,
    IReadOnlyDictionary<string, string> PackFiles, IReadOnlyList<Diagnostic> Diagnostics, IReadOnlyList<string>? LocalDifferences = null,
    SnapshotInfo? Safety = null)
{
    /// <summary>A refusal.</summary>
    public static SnapshotPullResult Refusal(SnapshotPullOutcome outcome, IReadOnlyList<Diagnostic> diagnostics, IReadOnlyList<string>? local = null) =>
        new(outcome, 0, 0, 0, 0, [], [], [], new Dictionary<string, string>(), diagnostics, local);
}

public sealed partial class SnapshotLibrary
{
    /// <summary>
    /// Replaces the working model and its packs with an archive's documents (<c>maquettiste pull</c>): the archive is checked as an import
    /// is (paths, sizes, metadata, every document parses, is canonical and has a supported format) without being stored as a snapshot,
    /// then every document under <c>maquettiste.json</c>, <c>model/</c>, <c>extensions/</c>, <c>branding/</c> and <c>templates/</c> that
    /// differs is written and every one the archive does not have is deleted, all or nothing, under the run lock. Nothing else of the
    /// model folder is touched: the generation manifests, the schema snapshots, the stored snapshots and the run journal stay. Staged
    /// files an earlier write left behind when its process was killed (<c>.&lt;name&gt;.mq-*.tmp</c> and <c>.bak</c>) are removed from
    /// the replaced folders first. <paramref name="guard"/> says what happens to local documents that differ from the archive's.
    /// </summary>
    /// <param name="archive">The archive's bytes, read to the end.</param>
    /// <param name="guard">Replace, refuse, or replace after a safety snapshot the local documents that differ.</param>
    /// <param name="author">The author of a safety snapshot.</param>
    /// <param name="source">What the change is recorded as.</param>
    /// <param name="ct">Cancellation, observed until the first document is replaced.</param>
    /// <returns>What changed, or why nothing did.</returns>
    internal async Task<SnapshotPullResult> ReplaceWorkingAsync(Stream archive, PullGuard guard, string? author, ChangeSource source, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(archive);
        if (_store.Documents is not FileDocumentStore live)
            throw new InvalidOperationException("A pull replaces the model folder.");
        var checkedFile = Path.Combine(_options.CacheDirectory, "snapshot-imports", Guid.NewGuid().ToString("N") + ".pull.zip");
        var check = _policy.CheckEngineWrite(WriteTarget.Cache, checkedFile);
        if (!check.Allowed)
            throw new UnauthorizedAccessException($"{check.RuleId}: the pull's copy at {checkedFile} was refused: {check.Reason}");
        try
        {
            var imported = await ImportArchiveAsync(archive, backup: true, ct, checkedFile).ConfigureAwait(false);
            if (imported.Snapshot is null)
                return SnapshotPullResult.Refusal(SnapshotPullOutcome.Invalid, imported.Diagnostics);

            await _writes.WaitAsync(ct).ConfigureAwait(false);
            try
            {
                var runLock = await _store.Services.RunLock.AcquireAsync(false, ct).ConfigureAwait(false);
                if (runLock is null)
                    return SnapshotPullResult.Refusal(SnapshotPullOutcome.Locked, []);
                await using (runLock.ConfigureAwait(false))
                {
                    RemoveLeftovers();
                    return await ReplaceCoreAsync(live, checkedFile, guard, author, source, ct).ConfigureAwait(false);
                }
            }
            finally
            {
                _writes.Release();
            }
        }
        finally
        {
            AtomicFile.TryDelete(checkedFile);
        }
    }

    /// <summary>Deletes the staged files (<see cref="AtomicFileSet.IsStagedName"/>) a killed write left in the folders a pull replaces.</summary>
    private void RemoveLeftovers()
    {
        var folders = SnapshotLayout.ContentFolders.Append(SnapshotLayout.TemplatesFolder).Select(f => _paths.FullPath(f)).Where(Directory.Exists);
        var files = Directory.EnumerateFiles(_paths.ModelRoot, ".*", SearchOption.TopDirectoryOnly)
            .Concat(folders.SelectMany(f => Directory.EnumerateFiles(f, ".*", SearchOption.AllDirectories)));
        foreach (var leftover in files.Where(f => AtomicFileSet.IsStagedName(Path.GetFileName(f))).ToList())
        {
            if (_policy.CheckEngineWrite(WriteTarget.Model, leftover).Allowed)
                AtomicFile.TryDelete(leftover);
        }
    }

    private async Task<SnapshotPullResult> ReplaceCoreAsync(FileDocumentStore live, string file, PullGuard guard, string? author, ChangeSource source, CancellationToken ct)
    {
        var current = new List<SnapshotIndexRow>();
        await ReadChunksAsync(ScopePaths(live, includePacks: true), live.ReadAsync, (row, _) => current.Add(row), ct).ConfigureAwait(false);
        List<SnapshotIndexRow> target;
        using (var zip = ZipFile.OpenRead(file))
        {
            var index = zip.GetEntry(SnapshotLayout.IndexEntry) ?? throw new InvalidDataException($"{file} has no {SnapshotLayout.IndexEntry}.");
            await using var read = index.Open();
            target = SnapshotIndexRow.Read(ReadBounded(read, Limits.MaxEntryBytes));
        }

        var now = current.ToDictionary(r => r.Path, r => r.Hash, StringComparer.Ordinal);
        var changed = target.Where(r => !now.TryGetValue(r.Path, out var hash) || hash != r.Hash).Select(r => r.Path).ToList();
        var kept = target.Select(r => r.Path).ToHashSet(StringComparer.Ordinal);
        var deletes = current.Select(r => r.Path).Where(p => !kept.Contains(p)).ToList();
        var differing = changed.Where(now.ContainsKey).Concat(deletes).Order(StringComparer.Ordinal).ToList();
        if (guard == PullGuard.Refuse && differing.Count > 0)
            return SnapshotPullResult.Refusal(SnapshotPullOutcome.LocalDifferences, [], differing);
        SnapshotInfo? safety = null;
        if (guard == PullGuard.SnapshotFirst && differing.Count > 0)
        {
            var stamp = _options.EffectiveTimeProvider.GetUtcNow().ToUniversalTime().ToString("yyyyMMdd-HHmmss", System.Globalization.CultureInfo.InvariantCulture);
            (safety, _) = await CreateCoreAsync(new SnapshotCreateRequest("before-pull-" + stamp,
                "Taken automatically before a pull replaced local changes; restore this snapshot to get them back.", true, author), "before-restore", ct).ConfigureAwait(false);
        }

        var writes = new List<(string Path, byte[] Bytes)>(changed.Count);
        using (var documents = new ZipDocumentStore(file, includeTemplates: true))
        {
            foreach (var path in changed)
                writes.Add((path, await documents.ReadAsync(path, ct).ConfigureAwait(false) ?? throw new InvalidDataException($"{path} is missing from {file}.")));
        }

        var (_, refused) = await _store.ReplaceDocumentsAsync(writes, deletes, source, ct).ConfigureAwait(false);
        if (refused is not null)
        {
            return SnapshotPullResult.Refusal(SnapshotPullOutcome.Refused,
                [RuleCatalog.Create("MQ6004", $"The model write to {refused.Path} was refused: {refused.Reason}", null, null, null)]) with { Safety = safety };
        }

        // Elements are counted by id (a renamed file is a change); everything else that is not a pack file is "other".
        var before = current.Where(r => r.Id is not null).GroupBy(r => r.Id!, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
        var after = target.Where(r => r.Id is not null).GroupBy(r => r.Id!, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
        var added = after.Keys.Count(id => !before.ContainsKey(id));
        var removed = before.Keys.Count(id => !after.ContainsKey(id));
        var modified = after.Count(a => before.TryGetValue(a.Key, out var b) && (b.Hash != a.Value.Hash || b.Path != a.Value.Path));
        var elementPaths = before.Values.Concat(after.Values).Select(r => r.Path).ToHashSet(StringComparer.Ordinal);
        var other = changed.Concat(deletes).Count(p => !SnapshotLayout.IsTemplatePath(p) && !elementPaths.Contains(p));
        return new SnapshotPullResult(SnapshotPullOutcome.Pulled, added, modified, removed, other,
            [.. changed.Where(p => SnapshotLayout.IsTemplatePath(p) && !now.ContainsKey(p))],
            [.. changed.Where(p => SnapshotLayout.IsTemplatePath(p) && now.ContainsKey(p))],
            [.. deletes.Where(SnapshotLayout.IsTemplatePath)],
            target.Where(r => SnapshotLayout.IsTemplatePath(r.Path)).ToDictionary(r => r.Path, r => r.Hash, StringComparer.Ordinal), [], null, safety);
    }
}
