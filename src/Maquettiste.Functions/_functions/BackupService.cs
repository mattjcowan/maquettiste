using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Maquettiste.Engine;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Logging;
using StaticSiteHost.Functions;

namespace Maquettiste.Functions;

/// <summary>A bucket as the backup file keeps it; its secret key is kept apart, encrypted.</summary>
/// <param name="Endpoint">The store's address.</param>
/// <param name="Region">The region.</param>
/// <param name="Bucket">The bucket's name.</param>
/// <param name="Prefix">The folder inside the bucket, empty or ending in <c>/</c>.</param>
/// <param name="AccessKey">The access key id.</param>
/// <param name="PathStyle">Address the bucket as <c>endpoint/bucket</c>.</param>
public sealed record StoredBucket(string Endpoint, string Region, string Bucket, string Prefix, string AccessKey, bool PathStyle);

/// <summary>The backup file a hosted server keeps in <c>&lt;data&gt;/server/backups.json</c>; the secret is encrypted.</summary>
public sealed class BackupFile
{
    /// <summary><c>off</c> or <c>daily</c>.</summary>
    public string Schedule { get; set; } = "off";

    /// <summary>The daily time, <c>HH:mm</c>.</summary>
    public string Time { get; set; } = "03:00";

    /// <summary>How many backups are kept.</summary>
    public int Keep { get; set; } = BackupService.DefaultKeep;

    /// <summary>The bucket, or <see langword="null"/>.</summary>
    public StoredBucket? Bucket { get; set; }

    /// <summary>The bucket's secret key, encrypted with the host's data protection.</summary>
    public string? ProtectedSecret { get; set; }

    /// <summary>The last run.</summary>
    public BackupRun? LastRun { get; set; }

    /// <summary>The last scheduled time a run finished for (worked or failed; a run stopped by a restart does not count).</summary>
    public DateTimeOffset? LastSlotUtc { get; set; }

    /// <summary>When the schedule was last changed: a scheduled time before it is not made up.</summary>
    public DateTimeOffset? ScheduleSinceUtc { get; set; }
}

/// <summary>
/// Backups of a hosted server (Settings › Backups): a backup is a snapshot with its packs whose origin is <c>backup</c>
/// (<see cref="SnapshotLibrary.CreateBackupAsync"/>), so it also shows in the Snapshots list. Runs on request or daily at a time in the
/// server's time zone (<see cref="Tick"/>, a check every minute); never two at once (a lock in memory and a lock file, for the seconds
/// two builds overlap during a deploy). Keeps the last N backups, on the server and in the bucket, and never touches another snapshot.
/// Optionally copies each backup to an S3-compatible bucket. The settings live in <c>&lt;data&gt;/server/backups.json</c>, never in the
/// model, read from disk each time (another build may have written it), with the secret key encrypted by the host's data protection.
/// Local mode has no backups (<see cref="Available"/> is false).
/// </summary>
public sealed partial class BackupService
{
    /// <summary>How many backups are kept by default.</summary>
    public const int DefaultKeep = 30;

    /// <summary>The name of every backup; its id is <c>backup-&lt;yyyymmdd-hhmmss&gt;</c>.</summary>
    public const string BackupName = "backup";

    /// <summary>What a run and the settings say when the saved secret key cannot be decrypted any more.</summary>
    public const string SecretUnreadable = "The bucket secret can no longer be read on this server; enter the secret key again in Settings › Backups.";

    private static readonly JsonSerializerOptions JsonFile = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly string? _directory;
    private readonly string _cache;
    private readonly SnapshotLibrary _snapshots;
    private readonly IDataProtector _protector;
    private readonly IHttpClientFactory _http;
    private readonly TimeProvider _time;
    private readonly ILogger _logger;
    private readonly Lock _gate = new();
    private readonly SemaphoreSlim _running = new(1, 1);
    private int _cacheCleared;

    /// <summary>Creates the service; reads nothing until first used.</summary>
    /// <param name="settings">The editor settings (<see cref="EditorSettings.ServerRoot"/>).</param>
    /// <param name="snapshots">The snapshot library.</param>
    /// <param name="protection">The host's data protection (the secret key).</param>
    /// <param name="http">The host's HTTP clients (the bucket).</param>
    /// <param name="time">The clock.</param>
    /// <param name="loggers">The loggers.</param>
    public BackupService(EditorSettings settings, SnapshotLibrary snapshots, IDataProtectionProvider protection, IHttpClientFactory http, TimeProvider time,
        ILoggerFactory loggers)
    {
        ArgumentNullException.ThrowIfNull(settings);
        ArgumentNullException.ThrowIfNull(protection);
        ArgumentNullException.ThrowIfNull(loggers);
        _directory = settings.ServerRoot;
        _cache = Path.Combine(settings.Engine.CacheDirectory, "backups");
        _snapshots = snapshots ?? throw new ArgumentNullException(nameof(snapshots));
        _protector = protection.CreateProtector("Maquettiste.Backups.BucketSecret.v1");
        _http = http ?? throw new ArgumentNullException(nameof(http));
        _time = time ?? throw new ArgumentNullException(nameof(time));
        _logger = loggers.CreateLogger("Maquettiste.Functions.Backups");
    }

    /// <summary>Whether the server runs in hosted mode and so keeps backups.</summary>
    public bool Available => _directory is not null;

    /// <summary>The time zone the daily time is read in (the server's; tests set another).</summary>
    public TimeZoneInfo TimeZone { get; set; } = TimeZoneInfo.Local;

    /// <summary>Whether a backup runs now.</summary>
    public bool Running => _running.CurrentCount == 0;

    /// <summary>Checks once a minute whether a scheduled backup is due and runs it (hosted mode only).</summary>
    /// <param name="backups">The backups.</param>
    /// <param name="time">The clock.</param>
    /// <param name="stoppingToken">Stops the run.</param>
    /// <returns>A task.</returns>
    [Every("1m")]
    public static Task Tick(BackupService backups, TimeProvider time, CancellationToken stoppingToken)
    {
        ArgumentNullException.ThrowIfNull(backups);
        ArgumentNullException.ThrowIfNull(time);
        return backups.Available ? backups.RunIfDueAsync(time.GetUtcNow(), stoppingToken) : Task.CompletedTask;
    }

    // ---------------------------------------------------------------- settings

    /// <summary>The settings as the API shows them.</summary>
    /// <returns>The settings.</returns>
    public BackupSettingsView Settings()
    {
        BackupFile file;
        lock (_gate)
            file = File();
        var offset = TimeZone.GetUtcOffset(_time.GetUtcNow());
        var zone = $"{TimeZone.Id} (UTC{(offset < TimeSpan.Zero ? "-" : "+")}{offset.Duration():hh\\:mm})";
        var next = file.Schedule == "daily" ? Slot(file.Time, _time.GetUtcNow(), next: true) : (DateTimeOffset?)null;
        BucketView? bucket = null;
        if (file.Bucket is { } b)
        {
            var readable = Unprotect(file) is not null;
            bucket = new BucketView(b.Endpoint, b.Region, b.Bucket, b.Prefix, b.AccessKey, readable, b.PathStyle, file.ProtectedSecret is not null && !readable);
        }

        return new BackupSettingsView(file.Schedule, file.Time, file.Keep, zone, next, bucket);
    }

    /// <summary>
    /// Saves the settings. An empty secret key keeps the saved one, but only for the same address, bucket and access key; a bucket
    /// needs one otherwise.
    /// </summary>
    /// <param name="input">The settings.</param>
    /// <returns>The saved settings, or why they were refused (a sentence).</returns>
    public (BackupSettingsView? Saved, string? Problem) Save(BackupSettingsInput input)
    {
        ArgumentNullException.ThrowIfNull(input);
        var schedule = input.Schedule?.Trim().ToLowerInvariant() ?? "off";
        if (schedule is not ("off" or "daily"))
            return (null, "schedule is off or daily.");
        var time = (input.Time ?? "03:00").Trim();
        if (!TimeOnly.TryParseExact(time, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            return (null, "time is a time of day as HH:mm, for example 03:00.");
        var keep = input.Keep ?? DefaultKeep;
        if (keep is < 1 or > 1000)
            return (null, "keep is from 1 to 1000.");
        lock (_gate)
        {
            var draft = File();
            BucketTarget? target = null;
            if (input.Bucket is { } given)
            {
                var (checkedTarget, problem) = Target(given, draft);
                if (problem is not null)
                    return (null, problem);
                target = checkedTarget;
            }

            if (draft.Schedule != schedule || draft.Time != time)
                draft.ScheduleSinceUtc = _time.GetUtcNow();
            draft.Schedule = schedule;
            draft.Time = time;
            draft.Keep = keep;
            draft.Bucket = target is null ? null : Stored(target);
            draft.ProtectedSecret = target is null ? null : _protector.Protect(target.SecretKey);
            Commit(draft);
        }

        return (Settings(), null);
    }

    // ---------------------------------------------------------------- runs

    /// <summary>Runs a scheduled backup when the daily time has come since the last one (and since the schedule was set).</summary>
    /// <param name="now">The time now.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>A task.</returns>
    public Task RunIfDueAsync(DateTimeOffset now, CancellationToken ct) => RunAsync("schedule", "", now, ct);

    /// <summary>
    /// Takes a backup: a snapshot with packs (origin <c>backup</c>), its copy to the bucket when one is set, then the oldest backups
    /// past the number kept are deleted on the server (always, once a backup was made) and in the bucket (when the copy worked). The
    /// run is recorded, whatever happened, with every problem in plain words; a run stopped by a restart says so.
    /// </summary>
    /// <param name="trigger"><c>manual</c> or <c>schedule</c>.</param>
    /// <param name="author">Who asked.</param>
    /// <param name="dueAt">For <c>schedule</c>: the time now; the run happens only when the daily time has come.</param>
    /// <param name="ct">Cancellation (a manual run is given none, so a dropped request does not stop it).</param>
    /// <returns>What it did, or <see langword="null"/> when a backup is already running or none is due.</returns>
    public async Task<BackupRunResult?> RunAsync(string trigger, string author, DateTimeOffset? dueAt, CancellationToken ct)
    {
        if (!await _running.WaitAsync(0, CancellationToken.None).ConfigureAwait(false))
            return null;
        try
        {
            FileStream held;
            try
            {
                System.IO.Directory.CreateDirectory(_directory!);
                held = new FileStream(Path.Combine(_directory!, "backup.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            }
            catch (IOException)
            {
                return null; // another build of the functions is running one (a deploy overlaps the old and new for a few seconds)
            }

            await using (held.ConfigureAwait(false))
            {
                // Decided while holding the lock file, on the file as it is on disk now (the other build may have run this slot).
                DateTimeOffset? slot = null;
                if (dueAt is { } now)
                {
                    lock (_gate)
                    {
                        var file = File();
                        if (file.Schedule != "daily")
                            return null;
                        var due = Slot(file.Time, now, next: false);
                        if (file.LastSlotUtc is { } last && due <= last || file.ScheduleSinceUtc is { } since && due < since)
                            return null;
                        slot = due;
                    }
                }

                return await RunCoreAsync(trigger, author, slot, ct).ConfigureAwait(false);
            }
        }
        finally
        {
            _running.Release();
        }
    }

    private async Task<BackupRunResult> RunCoreAsync(string trigger, string author, DateTimeOffset? slot, CancellationToken ct)
    {
        var started = _time.GetUtcNow();
        BackupFile file;
        lock (_gate)
            file = File();
        var (target, unreadable) = TargetOf(file);
        var problems = new List<string>();
        SnapshotInfo? backup = null;
        var copied = false;
        var stopped = false;
        try
        {
            backup = await _snapshots.CreateBackupAsync(new SnapshotCreateRequest(BackupName,
                trigger == "schedule" ? "Taken on this server's daily schedule." : "Taken on this server with Back up now.", true, author), ct).ConfigureAwait(false);
            if (unreadable is not null)
            {
                problems.Add("The backup was made on the server, but not copied to the bucket. " + unreadable);
            }
            else if (target is not null)
            {
                try
                {
                    await Client(target).PutFileAsync(target.Prefix + backup.Id + ".zip", Path.Combine(_snapshots.Folder, backup.Id + ".zip"), ct).ConfigureAwait(false);
                    copied = true;
                }
                catch (BucketException ex)
                {
                    problems.Add("The backup was made on the server, but the copy to the bucket failed: " + ex.Message);
                }
            }

            await PruneServerAsync(file.Keep, ct).ConfigureAwait(false);
            if (copied)
            {
                try
                {
                    var client = Client(target!);
                    var copies = (await ListBucketAsync(client, target!, ct).ConfigureAwait(false))
                        .OrderByDescending(b => b.CreatedUtc).ThenByDescending(b => b.Id, StringComparer.Ordinal);
                    foreach (var old in copies.Skip(file.Keep))
                        await client.DeleteAsync(target!.Prefix + old.Id + ".zip", ct).ConfigureAwait(false);
                }
                catch (BucketException ex)
                {
                    problems.Add("Older copies in the bucket could not be deleted: " + ex.Message);
                }
            }
        }
        catch (OperationCanceledException)
        {
            stopped = true;
            problems.Add("The backup was stopped before it finished, because the server restarted or stopped.");
        }
        catch (Exception ex)
        {
            problems.Add("The backup could not be made: " + ex.Message);
            _logger.LogError(ex, "maquettiste: the backup failed");
        }

        var run = new BackupRun(started, _time.GetUtcNow(), trigger, problems.Count == 0, backup?.Id, problems.Count == 0 ? null : string.Join(" ", problems));
        lock (_gate)
        {
            var draft = File(); // as it is on disk now: settings saved meanwhile are kept
            draft.LastRun = run;
            if (slot is { } done && !stopped)
                draft.LastSlotUtc = done; // a stopped run is tried again at the next check
            Commit(draft);
        }

        if (run.Reason is not null)
            _logger.LogWarning("maquettiste: {Trigger} backup: {Reason}", trigger, run.Reason);
        return new BackupRunResult(run, backup is null ? null : new BackupInfo(backup.Id, Created(backup.CreatedUtc), backup.Size, copied ? "both" : "server"));
    }

    /// <summary>Deletes the oldest backups on the server past <paramref name="keep"/>: snapshots of origin <c>backup</c> only.</summary>
    private async Task PruneServerAsync(int keep, CancellationToken ct)
    {
        var local = (await _snapshots.ListAsync(ct).ConfigureAwait(false)).Where(s => s.Origin == SnapshotLibrary.BackupOrigin)
            .OrderByDescending(s => s.CreatedUtc, StringComparer.Ordinal).ThenByDescending(s => s.Id, StringComparer.Ordinal).ToList();
        foreach (var old in local.Skip(keep))
            await _snapshots.DeleteAsync(old.Id, ct).ConfigureAwait(false);
    }

    // ---------------------------------------------------------------- list, download, restore

    /// <summary>The backups on the server and in the bucket, newest first, and the last run.</summary>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The list.</returns>
    public async Task<BackupList> ListAsync(CancellationToken ct)
    {
        BackupFile file;
        lock (_gate)
            file = File();
        var rows = new Dictionary<string, BackupInfo>(StringComparer.Ordinal);
        foreach (var s in (await _snapshots.ListAsync(ct).ConfigureAwait(false)).Where(s => s.Origin == SnapshotLibrary.BackupOrigin))
            rows[s.Id] = new BackupInfo(s.Id, Created(s.CreatedUtc), s.Size, "server");
        var (target, problem) = TargetOf(file);
        if (target is not null)
        {
            try
            {
                foreach (var b in await ListBucketAsync(Client(target), target, ct).ConfigureAwait(false))
                    rows[b.Id] = rows.TryGetValue(b.Id, out var here) ? here with { Where = "both" } : b;
            }
            catch (BucketException ex)
            {
                problem = ex.Message;
            }
        }

        return new BackupList([.. rows.Values.OrderByDescending(r => r.CreatedUtc).ThenByDescending(r => r.Id, StringComparer.Ordinal)], file.LastRun, Running,
            problem);
    }

    /// <summary>The backups in a bucket: the given one (first-run screen) or the saved one.</summary>
    /// <param name="input">The bucket, or <see langword="null"/> for the saved one.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The backups (each <c>bucket</c>), or why not.</returns>
    public async Task<(IReadOnlyList<BackupInfo>? Backups, BucketFailure? Failure)> BrowseAsync(BucketInput? input, CancellationToken ct)
    {
        var (target, failure) = Resolve(input);
        if (target is null)
            return (null, failure);
        try
        {
            return ([.. (await ListBucketAsync(Client(target), target, ct).ConfigureAwait(false)).OrderByDescending(b => b.CreatedUtc)], null);
        }
        catch (BucketException ex)
        {
            return (null, Failed(ex));
        }
    }

    /// <summary>Tests a bucket: the given one or the saved one.</summary>
    /// <param name="input">The bucket.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The result.</returns>
    public async Task<BucketTestResult> TestAsync(BucketInput? input, CancellationToken ct)
    {
        var (target, failure) = Resolve(input);
        if (target is null)
            return new BucketTestResult(false, failure!.Message);
        try
        {
            await Client(target).TestAsync(ct).ConfigureAwait(false);
            return new BucketTestResult(true, null);
        }
        catch (BucketException ex)
        {
            return new BucketTestResult(false, ex.Message);
        }
    }

    /// <summary>Opens a backup's archive: the server's copy, else the bucket's, fetched into the cache first.</summary>
    /// <param name="id">The backup's id.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The stream, or <see langword="null"/> when there is no such backup; or the bucket's failure.</returns>
    public async Task<(Stream? Archive, BucketFailure? Failure)> OpenAsync(string id, CancellationToken ct)
    {
        if (!SnapshotLibrary.IsValidId(id))
            return (null, null);
        if (await _snapshots.GetAsync(id, ct).ConfigureAwait(false) is { Origin: SnapshotLibrary.BackupOrigin })
            return (_snapshots.OpenRead(id), null);
        var (file, failure) = await FetchAsync(id, null, ct).ConfigureAwait(false);
        return file is null ? (null, failure)
            : (new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete, 256 * 1024, FileOptions.DeleteOnClose), null);
    }

    /// <summary>
    /// Restores a backup with its packs (the library takes the usual safety snapshot first). A backup only in the bucket is fetched and
    /// imported first as a backup (same id, no upload size limit); given a bucket (the first-run screen) and none saved, that bucket is
    /// saved as the server's once the restore worked.
    /// </summary>
    /// <param name="id">The backup's id.</param>
    /// <param name="input">The bucket to use, or <see langword="null"/> for the saved one.</param>
    /// <param name="author">Who asked.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The restore's result, or the import's refusal, or why the bucket failed; all <see langword="null"/> for an unknown id.</returns>
    public async Task<(SnapshotRestoreResult? Restored, SnapshotImportResult? Refused, BucketFailure? Failure)> RestoreAsync(string id, BucketInput? input,
        string author, CancellationToken ct)
    {
        if (!SnapshotLibrary.IsValidId(id))
            return (null, null, null);
        var restoreId = id;
        if (await _snapshots.GetAsync(id, ct).ConfigureAwait(false) is not { Origin: SnapshotLibrary.BackupOrigin })
        {
            var (file, failure) = await FetchAsync(id, input, ct).ConfigureAwait(false);
            if (file is null)
                return (null, null, failure);
            try
            {
                SnapshotImportResult imported;
                await using (var read = System.IO.File.OpenRead(file))
                    imported = await _snapshots.ImportBackupAsync(read, ct).ConfigureAwait(false);
                if (imported.Snapshot is null)
                    return (null, imported, null);
                restoreId = imported.Snapshot.Id;
            }
            finally
            {
                TryDelete(file);
            }
        }

        var result = await _snapshots.RestoreAsync(restoreId, new SnapshotRestoreRequest(true, author, ChangeSource.Editor), ct).ConfigureAwait(false);
        if (result.Outcome == SnapshotRestoreOutcome.Restored && input is not null)
        {
            lock (_gate)
            {
                var draft = File();
                if (draft.Bucket is null && Target(input, draft) is ({ } target, null))
                {
                    draft.Bucket = Stored(target);
                    draft.ProtectedSecret = _protector.Protect(target.SecretKey);
                    Commit(draft);
                }
            }
        }

        return (result, null, null);
    }

    // ---------------------------------------------------------------- helpers

    /// <summary>Fetches a bucket backup into the cache folder; the caller deletes the file. A failed fetch leaves no file behind.</summary>
    private async Task<(string? File, BucketFailure? Failure)> FetchAsync(string id, BucketInput? input, CancellationToken ct)
    {
        var (target, failure) = Resolve(input);
        if (target is null)
            return (null, failure!.Code == "no-bucket" && failure.Message != SecretUnreadable ? null : failure); // no bucket: no such backup
        ClearStaleFetches();
        System.IO.Directory.CreateDirectory(_cache);
        var file = Path.Combine(_cache, Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(8)) + ".zip");
        var kept = false;
        try
        {
            var client = Client(target);
            if (!(await ListBucketAsync(client, target, ct).ConfigureAwait(false)).Any(b => b.Id == id))
                return (null, null);
            await client.GetFileAsync(target.Prefix + id + ".zip", file, ct).ConfigureAwait(false);
            kept = true;
            return (file, null);
        }
        catch (BucketException ex)
        {
            return (null, Failed(ex));
        }
        catch (IOException ex)
        {
            return (null, new BucketFailure("bucket-failed", "The backup could not be saved on the server while it was fetched: " + ex.Message));
        }
        finally
        {
            if (!kept)
                TryDelete(file);
        }
    }

    /// <summary>Once per start: deletes fetched archives older than an hour that an earlier run left in the cache folder.</summary>
    private void ClearStaleFetches()
    {
        if (Interlocked.Exchange(ref _cacheCleared, 1) == 1 || !System.IO.Directory.Exists(_cache))
            return;
        foreach (var stale in System.IO.Directory.EnumerateFiles(_cache, "*.zip"))
        {
            if (System.IO.File.GetLastWriteTimeUtc(stale) < DateTime.UtcNow.AddHours(-1))
                TryDelete(stale);
        }
    }

    /// <summary>The backups in a bucket: the objects <c>&lt;prefix&gt;backup-&lt;stamp&gt;.zip</c> whose stamp is a real time.</summary>
    private static async Task<List<BackupInfo>> ListBucketAsync(BucketClient client, BucketTarget target, CancellationToken ct)
    {
        var found = new List<BackupInfo>();
        foreach (var o in await client.ListAsync(target.Prefix, ct).ConfigureAwait(false))
        {
            var name = o.Key[target.Prefix.Length..];
            if (name.EndsWith(".zip", StringComparison.Ordinal) && BackupId().Match(name[..^4]) is { Success: true } m
                && DateTimeOffset.TryParseExact(m.Groups["stamp"].Value, "yyyyMMdd-HHmmss", CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var created))
                found.Add(new BackupInfo(name[..^4], created, o.Size, "bucket"));
        }

        return found;
    }

    /// <summary>The bucket a request means: the given one (its empty secret filled from the saved one), else the saved one.</summary>
    private (BucketTarget? Target, BucketFailure? Failure) Resolve(BucketInput? input)
    {
        BackupFile file;
        lock (_gate)
            file = File();
        if (input is not null)
        {
            var (target, problem) = Target(input, file);
            return (target, problem is null ? null : new BucketFailure("bad-request", problem));
        }

        var (saved, unreadable) = TargetOf(file);
        return saved is not null ? (saved, null) : (null, new BucketFailure("no-bucket", unreadable ?? "This server has no bucket in its backup settings."));
    }

    /// <summary>The saved bucket with its decrypted secret; or, when a bucket is saved but its secret cannot be read, why.</summary>
    private (BucketTarget? Target, string? Unreadable) TargetOf(BackupFile file)
    {
        if (file.Bucket is not { } b)
            return (null, null);
        return Unprotect(file) is { } secret
            ? (new BucketTarget(b.Endpoint, b.Region, b.Bucket, b.Prefix, b.AccessKey, secret, b.PathStyle), null)
            : (null, SecretUnreadable);
    }

    private string? Unprotect(BackupFile file)
    {
        if (file.ProtectedSecret is null)
            return null;
        try
        {
            return _protector.Unprotect(file.ProtectedSecret);
        }
        catch (CryptographicException)
        {
            return null; // the host's keys changed; the secret must be entered again
        }
    }

    /// <summary>
    /// Checks a bucket from a request. An empty secret key is the saved one's, only for the same address, bucket and access key.
    /// </summary>
    private (BucketTarget? Target, string? Problem) Target(BucketInput input, BackupFile file)
    {
        var endpoint = (input.Endpoint ?? "").Trim().TrimEnd('/');
        if (!Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http") || uri.Query.Length > 0)
            return (null, "The bucket address is a web address such as https://s3.example.com.");
        var bucket = (input.Bucket ?? "").Trim();
        if (!BucketName().IsMatch(bucket))
            return (null, "The bucket name has 3 to 63 lowercase letters, digits, dots and hyphens.");
        var prefix = (input.Prefix ?? "").Trim().Trim('/');
        if (prefix.Length > 0 && !PrefixPattern().IsMatch(prefix))
            return (null, "The folder in the bucket has letters, digits, dots, hyphens, underscores and slashes only.");
        if (prefix.Length > 0 && prefix.Split('/').Any(s => s is "" or "." or ".."))
            return (null, "The folder in the bucket cannot have empty, . or .. parts.");
        var access = (input.AccessKey ?? "").Trim();
        if (access.Length == 0)
            return (null, "The access key is required.");
        string? secret = input.SecretKey is { Length: > 0 } given ? given : null;
        if (secret is null && file.Bucket is { } saved && saved.Endpoint == endpoint && saved.Bucket == bucket && saved.AccessKey == access)
        {
            secret = Unprotect(file);
            if (secret is null && file.ProtectedSecret is not null)
                return (null, SecretUnreadable);
        }

        if (secret is null)
            return (null, "The secret key is required.");
        var region = (input.Region ?? "").Trim();
        return (new BucketTarget(endpoint, region.Length == 0 ? "us-east-1" : region, bucket, prefix.Length == 0 ? "" : prefix + "/", access, secret,
            input.PathStyle ?? false), null);
    }

    private static StoredBucket Stored(BucketTarget t) => new(t.Endpoint, t.Region, t.Bucket, t.Prefix, t.AccessKey, t.PathStyle);

    private static BucketFailure Failed(BucketException ex) => new("bucket-failed", ex.Message);

    /// <summary>A client with no timeout of its own: object bodies take as long as they take; other calls carry their own limit.</summary>
    private BucketClient Client(BucketTarget target)
    {
        var http = _http.CreateClient("maquettiste-backups");
        http.Timeout = Timeout.InfiniteTimeSpan;
        return new BucketClient(http, target, _time);
    }

    /// <summary>
    /// The scheduled time at or before <paramref name="now"/> (or the next one after it), as UTC. On a day the clocks go forward over
    /// the time, it is the instant the gap ends (02:30 when 02:00 jumps to 03:00 runs at 03:00); on a day they go back over it, the
    /// time's first occurrence, so it runs once.
    /// </summary>
    private DateTimeOffset Slot(string time, DateTimeOffset now, bool next)
    {
        var at = TimeOnly.ParseExact(time, "HH:mm", CultureInfo.InvariantCulture);
        var local = TimeZoneInfo.ConvertTime(now, TimeZone);
        var day = DateOnly.FromDateTime(local.DateTime);
        DateTimeOffset On(DateOnly d)
        {
            var wall = d.ToDateTime(at, DateTimeKind.Unspecified);
            // The first wall time after the gap is where the gap ends; gaps start and end on whole minutes.
            for (var guard = 0; TimeZone.IsInvalidTime(wall) && guard < 24 * 60; guard++)
                wall = wall.AddMinutes(1);
            if (TimeZone.IsAmbiguousTime(wall))
            {
                // The larger offset is the earlier instant: the time as it first occurs, before the clocks go back.
                var offset = TimeZone.GetAmbiguousTimeOffsets(wall).Max();
                return new DateTimeOffset(wall - offset, TimeSpan.Zero);
            }

            return new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(wall, TimeZone), TimeSpan.Zero);
        }

        var today = On(day);
        return next ? (today > now ? today : On(day.AddDays(1))) : (today <= now ? today : On(day.AddDays(-1)));
    }

    private static DateTimeOffset Created(string createdUtc) =>
        DateTimeOffset.ParseExact(createdUtc, "yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal);

    /// <summary>The backup file as it is on disk now (a fresh copy each time: another build may have written it). Called under the lock.</summary>
    private BackupFile File()
    {
        if (_directory is null)
            throw new InvalidOperationException("Local mode has no backups.");
        var path = Path.Combine(_directory, "backups.json");
        return System.IO.File.Exists(path) ? JsonSerializer.Deserialize<BackupFile>(System.IO.File.ReadAllBytes(path), JsonFile) ?? new BackupFile() : new BackupFile();
    }

    /// <summary>Writes the file: a temporary file only its owner reads, then a move. Called under the lock.</summary>
    private void Commit(BackupFile draft)
    {
        System.IO.Directory.CreateDirectory(_directory!);
        var path = Path.Combine(_directory!, "backups.json");
        var temp = path + ".tmp";
        System.IO.File.Delete(temp);
        var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write, Share = FileShare.None };
        if (!OperatingSystem.IsWindows())
            options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        using (var stream = new FileStream(temp, options))
        {
            stream.Write(JsonSerializer.SerializeToUtf8Bytes(draft, JsonFile));
            stream.Flush(flushToDisk: true);
        }

        System.IO.File.Move(temp, path, overwrite: true);
    }

    private static void TryDelete(string file)
    {
        try
        {
            System.IO.File.Delete(file);
        }
        catch (IOException)
        {
        }
        catch (UnauthorizedAccessException)
        {
        }
    }

    [GeneratedRegex(@"^backup-(?<stamp>\d{8}-\d{6})(?:-\d+)?$", RegexOptions.CultureInvariant)]
    private static partial Regex BackupId();

    [GeneratedRegex("^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$", RegexOptions.CultureInvariant)]
    private static partial Regex BucketName();

    [GeneratedRegex("^[A-Za-z0-9._/-]{1,512}$", RegexOptions.CultureInvariant)]
    private static partial Regex PrefixPattern();
}
