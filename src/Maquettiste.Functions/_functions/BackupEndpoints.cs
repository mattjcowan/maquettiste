using System.Security.Claims;
using Maquettiste.Engine;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Maquettiste.Functions;

/// <summary>A bucket in the backup settings as the API shows it: never the secret, only whether one is kept.</summary>
/// <param name="Endpoint">The store's address.</param>
/// <param name="Region">The region.</param>
/// <param name="Bucket">The bucket's name.</param>
/// <param name="Prefix">The folder inside the bucket, empty or ending in <c>/</c>.</param>
/// <param name="AccessKey">The access key id.</param>
/// <param name="SecretSet">Whether a secret key is kept (encrypted) that this server can read.</param>
/// <param name="PathStyle">Address the bucket as <c>endpoint/bucket</c>.</param>
/// <param name="SecretUnreadable">A secret key is kept but this server can no longer read it (its key protection changed); it must be
/// entered again.</param>
public sealed record BucketView(string Endpoint, string Region, string Bucket, string Prefix, string AccessKey, bool SecretSet, bool PathStyle,
    bool SecretUnreadable);

/// <summary>The backup settings as the API shows them.</summary>
/// <param name="Schedule"><c>off</c> or <c>daily</c>.</param>
/// <param name="Time">The time of the daily backup, <c>HH:mm</c>, in the server's time zone.</param>
/// <param name="Keep">How many backups are kept; older ones are deleted, on the server and in the bucket.</param>
/// <param name="TimeZone">The server's time zone and its offset now, for example <c>Etc/UTC (UTC+00:00)</c>.</param>
/// <param name="NextRunUtc">When the next scheduled backup runs, or <see langword="null"/> when the schedule is off.</param>
/// <param name="Bucket">The bucket the backups are copied to, or <see langword="null"/>.</param>
public sealed record BackupSettingsView(string Schedule, string Time, int Keep, string TimeZone, DateTimeOffset? NextRunUtc, BucketView? Bucket);

/// <summary>A bucket as a request gives it; an empty <c>secretKey</c> keeps the one already saved.</summary>
/// <param name="Endpoint">The store's address.</param>
/// <param name="Region">The region; empty means <c>us-east-1</c>.</param>
/// <param name="Bucket">The bucket's name.</param>
/// <param name="Prefix">The folder inside the bucket.</param>
/// <param name="AccessKey">The access key id.</param>
/// <param name="SecretKey">The secret key, or empty to keep the saved one.</param>
/// <param name="PathStyle">Address the bucket as <c>endpoint/bucket</c>.</param>
public sealed record BucketInput(string? Endpoint, string? Region, string? Bucket, string? Prefix, string? AccessKey, string? SecretKey, bool? PathStyle);

/// <summary>The body of <c>PUT /api/backups/settings</c>.</summary>
/// <param name="Schedule"><c>off</c> or <c>daily</c>.</param>
/// <param name="Time">The daily time, <c>HH:mm</c>.</param>
/// <param name="Keep">How many backups to keep, 1 to 1000.</param>
/// <param name="Bucket">The bucket, or <see langword="null"/> for none.</param>
public sealed record BackupSettingsInput(string? Schedule, string? Time, int? Keep, BucketInput? Bucket);

/// <summary>The body of the bucket operations: a bucket to use instead of the saved one (the first-run screen), or none.</summary>
/// <param name="Bucket">The bucket, or <see langword="null"/> for the saved one.</param>
public sealed record BucketRequest(BucketInput? Bucket);

/// <summary>One backup run.</summary>
/// <param name="StartedUtc">When it started.</param>
/// <param name="FinishedUtc">When it ended.</param>
/// <param name="Trigger"><c>schedule</c> or <c>manual</c>.</param>
/// <param name="Ok">Whether everything worked, the bucket copy included.</param>
/// <param name="BackupId">The backup it made, or <see langword="null"/> when none was made.</param>
/// <param name="Reason">Why it failed, in plain words, or <see langword="null"/>.</param>
public sealed record BackupRun(DateTimeOffset StartedUtc, DateTimeOffset FinishedUtc, string Trigger, bool Ok, string? BackupId, string? Reason);

/// <summary>A backup in the list.</summary>
/// <param name="Id">The snapshot id.</param>
/// <param name="CreatedUtc">When it was taken.</param>
/// <param name="Size">The archive's size in bytes.</param>
/// <param name="Where"><c>server</c>, <c>bucket</c> or <c>both</c>.</param>
public sealed record BackupInfo(string Id, DateTimeOffset CreatedUtc, long Size, string Where);

/// <summary>The backups, newest first, and the last run.</summary>
/// <param name="Backups">The backups on the server and in the bucket.</param>
/// <param name="LastRun">The last run, or <see langword="null"/>.</param>
/// <param name="Running">Whether a backup runs now.</param>
/// <param name="BucketProblem">Why the bucket could not be listed, or <see langword="null"/>.</param>
public sealed record BackupList(IReadOnlyList<BackupInfo> Backups, BackupRun? LastRun, bool Running, string? BucketProblem);

/// <summary>What <c>POST /api/backups</c> did.</summary>
/// <param name="Run">The run.</param>
/// <param name="Backup">The backup it made, or <see langword="null"/>.</param>
public sealed record BackupRunResult(BackupRun Run, BackupInfo? Backup);

/// <summary>Why a bucket operation could not be done.</summary>
/// <param name="Code"><c>bad-request</c> (the bucket given is not valid), <c>no-bucket</c> (none is saved) or <c>bucket-failed</c>.</param>
/// <param name="Message">Why, in plain words.</param>
public sealed record BucketFailure(string Code, string Message);

/// <summary>The result of a connection test.</summary>
/// <param name="Ok">Whether the bucket took a small object, listed it and deleted it.</param>
/// <param name="Reason">Why not, in plain words.</param>
public sealed record BucketTestResult(bool Ok, string? Reason);

/// <summary>The bucket's backups, for the first-run screen.</summary>
/// <param name="Backups">The backups in the bucket, newest first.</param>
public sealed record BucketBackups(IReadOnlyList<BackupInfo> Backups);

/// <summary>
/// Settings › Backups of a hosted server (<see cref="BackupService"/>): the list, Back up now, the settings, the bucket's connection
/// test and listing, download and restore. Administrators only; every operation answers 404 <c>not-hosted</c> in local mode.
/// </summary>
public static class BackupEndpoints
{
    /// <summary>The backups on the server and in the bucket, newest first, and the last run.</summary>
    /// <param name="context">The request.</param>
    /// <param name="backups">The backups.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the list.</returns>
    [HttpGet("/api/backups")]
    public static Task<IResult> List(HttpContext context, BackupService backups, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        if (Refuse(context, backups, auth) is { } refused)
            return refused;
        context.Response.Headers.CacheControl = "no-store";
        return Api.Json(await backups.ListAsync(ct).ConfigureAwait(false));
    });

    /// <summary>Takes a backup now: a snapshot with packs, its bucket copy, then the oldest past the number kept are deleted.</summary>
    /// <param name="context">The request.</param>
    /// <param name="backups">The backups.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>201 with the run and the backup, 200 with a failed run, or 409 <c>backup-running</c>.</returns>
    [HttpPost("/api/backups")]
    public static Task<IResult> Create(HttpContext context, BackupService backups, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        if (Refuse(context, backups, auth) is { } refused)
            return refused;
        // Not the request's token: a dropped request does not stop a backup half way; its result is recorded either way.
        if (await backups.RunAsync("manual", Author(context), null, CancellationToken.None).ConfigureAwait(false) is not { } result)
            return Running();
        return Api.Json(result, result.Backup is null ? StatusCodes.Status200OK : StatusCodes.Status201Created);
    });

    /// <summary>The backup settings; the bucket's secret key is never sent, only whether one is kept.</summary>
    /// <param name="context">The request.</param>
    /// <param name="backups">The backups.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <returns>200 with the settings.</returns>
    [HttpGet("/api/backups/settings")]
    public static IResult GetSettings(HttpContext context, BackupService backups, EditorAuth auth) => Api.Guard(context, () =>
        Refuse(context, backups, auth) ?? Api.Json(backups.Settings()));

    /// <summary>Saves the backup settings; an empty secret key keeps the saved one.</summary>
    /// <param name="context">The request.</param>
    /// <param name="backups">The backups.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the settings, or 400.</returns>
    [HttpPut("/api/backups/settings")]
    public static Task<IResult> SaveSettings(HttpContext context, BackupService backups, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        if (Refuse(context, backups, auth) is { } refused)
            return refused;
        var (body, error) = await Api.ReadJsonAsync<BackupSettingsInput>(context.Request, null, ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        var (saved, problem) = backups.Save(body!);
        return problem is not null ? Api.BadRequest(problem) : Api.Json(saved);
    });

    /// <summary>
    /// Tests a bucket (the given one, also before it is saved; or the saved one): puts, lists and deletes a small object. An empty secret
    /// key is the saved one's only for the same address, bucket and access key.
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="backups">The backups.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the result.</returns>
    [HttpPost("/api/backups/test")]
    public static Task<IResult> Test(HttpContext context, BackupService backups, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        if (Refuse(context, backups, auth) is { } refused)
            return refused;
        var (body, error) = await Api.ReadJsonAsync(context.Request, new BucketRequest(null), ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        return Api.Json(await backups.TestAsync(body!.Bucket, ct).ConfigureAwait(false));
    });

    /// <summary>
    /// The backups in a bucket: the saved one, or one given in the body while the server has no model yet (the first-run screen of a
    /// server that lost its disk).
    /// </summary>
    /// <param name="context">The request.</param>
    /// <param name="backups">The backups.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="store">The model store (whether the server has a model yet).</param>
    /// <param name="settings">The editor settings (the model root).</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with the backups, 400, 409 <c>no-bucket</c> or 502 <c>bucket-failed</c>.</returns>
    [HttpPost("/api/backups/bucket")]
    public static Task<IResult> Browse(HttpContext context, BackupService backups, EditorAuth auth, ModelStore store, EditorSettings settings, CancellationToken ct) =>
        Api.GuardAsync(context, async () =>
    {
        if (Refuse(context, backups, auth) is { } refused)
            return refused;
        var (body, error) = await Api.ReadJsonAsync(context.Request, new BucketRequest(null), ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        if (await TypedOutsideFirstRunAsync(body!, store, settings, ct).ConfigureAwait(false) is { } typed)
            return typed;
        var (found, failure) = await backups.BrowseAsync(body!.Bucket, ct).ConfigureAwait(false);
        return found is not null ? Api.Json(new BucketBackups(found)) : Failed(failure!);
    });

    /// <summary>A backup's archive, from the server or else from the bucket.</summary>
    /// <param name="id">The backup's id.</param>
    /// <param name="context">The request.</param>
    /// <param name="backups">The backups.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 <c>application/zip</c>, 404 or 502.</returns>
    [HttpGet("/api/backups/{id}/download")]
    public static Task<IResult> Download(string id, HttpContext context, BackupService backups, EditorAuth auth, CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        if (Refuse(context, backups, auth) is { } refused)
            return refused;
        var (archive, failure) = await backups.OpenAsync(id, ct).ConfigureAwait(false);
        if (archive is not null)
            return Results.File(archive, "application/zip", id + ".zip");
        return failure is null ? Api.NotFound("backup", id) : Failed(failure);
    });

    /// <summary>
    /// Restores a backup with its packs, after the usual safety snapshot. A backup only in the bucket is fetched and imported first; while
    /// the server has no model yet the body may name the bucket (the first-run screen), which is then saved as the server's when none was.
    /// </summary>
    /// <param name="id">The backup's id.</param>
    /// <param name="context">The request.</param>
    /// <param name="backups">The backups.</param>
    /// <param name="auth">The sign-in state.</param>
    /// <param name="store">The model store (whether the server has a model yet).</param>
    /// <param name="settings">The editor settings (the model root).</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>200 with what was done, 400, 404, 409, 422 or 502.</returns>
    [HttpPost("/api/backups/{id}/restore")]
    public static Task<IResult> Restore(string id, HttpContext context, BackupService backups, EditorAuth auth, ModelStore store, EditorSettings settings,
        CancellationToken ct) => Api.GuardAsync(context, async () =>
    {
        if (Refuse(context, backups, auth) is { } refused)
            return refused;
        var (body, error) = await Api.ReadJsonAsync(context.Request, new BucketRequest(null), ct).ConfigureAwait(false);
        if (error is not null)
            return error;
        if (await TypedOutsideFirstRunAsync(body!, store, settings, ct).ConfigureAwait(false) is { } typed)
            return typed;
        var (restored, rejected, failure) = await backups.RestoreAsync(id, body!.Bucket, Author(context), ct).ConfigureAwait(false);
        if (rejected is not null)
            return Api.Json(rejected, StatusCodes.Status422UnprocessableEntity);
        if (restored is null)
            return failure is null ? Api.NotFound("backup", id) : Failed(failure);
        return restored.Outcome switch
        {
            SnapshotRestoreOutcome.Restored => Api.Json(restored),
            SnapshotRestoreOutcome.NotFound => Api.NotFound("backup", id),
            SnapshotRestoreOutcome.Locked => Api.Problem("run-locked", "A generation run is writing; restore the backup when it ends.", StatusCodes.Status409Conflict),
            _ => Api.Json(restored, StatusCodes.Status422UnprocessableEntity),
        };
    });

    /// <summary>404 in local mode; 403 below admin.</summary>
    private static IResult? Refuse(HttpContext context, BackupService backups, EditorAuth auth)
    {
        ArgumentNullException.ThrowIfNull(backups);
        ArgumentNullException.ThrowIfNull(auth);
        if (!backups.Available || !auth.IsHosted(context))
            return Api.NotHosted();
        return Api.Require(context, "admin");
    }

    /// <summary>Bucket details typed into a request are taken only while the server has no model yet (the first-run screen).</summary>
    private static async Task<IResult?> TypedOutsideFirstRunAsync(BucketRequest body, ModelStore store, EditorSettings settings, CancellationToken ct) =>
        body.Bucket is not null && !await ProjectEndpoints.IsEmptyAsync(store, settings, ct).ConfigureAwait(false)
            ? Api.BadRequest("A bucket can be typed in only while the server has no model yet; otherwise the bucket in Settings › Backups is used.")
            : null;

    private static IResult Running() =>
        Api.Problem("backup-running", "A backup is running now. Try again when it ends.", StatusCodes.Status409Conflict);

    private static IResult Failed(BucketFailure failure) => failure.Code switch
    {
        "bad-request" => Api.BadRequest(failure.Message),
        "no-bucket" => Api.Problem("no-bucket", failure.Message, StatusCodes.Status409Conflict),
        _ => Api.Problem("bucket-failed", "The bucket could not be used.", StatusCodes.Status502BadGateway, failure.Message),
    };

    private static string Author(HttpContext context) => context.User.FindFirst(ClaimTypes.Name)?.Value ?? "";
}
