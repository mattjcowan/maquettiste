using System.Text.Json.Nodes;
using Maquettiste.Functions.Tests.Support;
using Maquettiste.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace Maquettiste.Functions.Tests;

/// <summary>Hosted mode's Settings › Backups: Back up now, keep the last N, the schedule, the bucket copy and restore, and the first-run restore.</summary>
public sealed class BackupTests
{
    private const string AdminPassword = "admin-password-for-tests";

    [Fact]
    public async Task Back_up_now_makes_a_backup_with_packs_that_shows_as_a_backup()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);

        var made = await host.SendAsync(As(admin, "POST", "/api/backups").WithJson(new { }));
        Assert.Equal(201, made.Status);
        Contract.AssertResponse(made, "/api/backups");
        var id = made.Json["backup"]!["id"]!.GetValue<string>();
        Assert.True(made.Json["run"]!["ok"]!.GetValue<bool>());
        Assert.Equal("server", made.Json["backup"]!["where"]!.GetValue<string>());

        var snapshot = (await host.SendAsync(As(admin, "GET", "/api/snapshots"))).Json.AsArray().Single(s => s!["id"]!.GetValue<string>() == id)!;
        Assert.Equal("backup", snapshot["origin"]!.GetValue<string>());
        Assert.True(snapshot["includesPacks"]!.GetValue<bool>());

        var list = await host.SendAsync(As(admin, "GET", "/api/backups"));
        Contract.AssertResponse(list, "/api/backups");
        Assert.Equal(id, list.Json["backups"]![0]!["id"]!.GetValue<string>());
        Assert.Equal("manual", list.Json["lastRun"]!["trigger"]!.GetValue<string>());
    }

    [Fact]
    public async Task Keeping_the_last_n_deletes_only_older_backups_never_other_snapshots()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        Assert.Equal(200, (await host.SendAsync(As(admin, "PUT", "/api/backups/settings").WithJson(new { schedule = "off", time = "03:00", keep = 2 }))).Status);
        var mine = (await host.SendAsync(As(admin, "POST", "/api/snapshots").WithJson(new { name = "Before the review" }))).Json["id"]!.GetValue<string>();

        var made = new List<string>();
        for (var i = 0; i < 3; i++)
            made.Add((await host.SendAsync(As(admin, "POST", "/api/backups").WithJson(new { }))).Json["backup"]!["id"]!.GetValue<string>());

        var snapshots = (await host.SendAsync(As(admin, "GET", "/api/snapshots"))).Json.AsArray().Select(s => s!["id"]!.GetValue<string>()).ToList();
        Assert.Contains(mine, snapshots);
        Assert.DoesNotContain(made[0], snapshots);
        Assert.Contains(made[1], snapshots);
        Assert.Contains(made[2], snapshots);
    }

    [Fact]
    public async Task The_secret_key_is_never_sent_back_and_is_stored_encrypted()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);

        var saved = await host.SendAsync(As(admin, "PUT", "/api/backups/settings").WithJson(Settings(keep: 30)));
        Assert.Equal(200, saved.Status);
        Contract.AssertResponse(saved, "/api/backups/settings");
        Assert.True(saved.Json["bucket"]!["secretSet"]!.GetValue<bool>());
        var read = await host.SendAsync(As(admin, "GET", "/api/backups/settings"));
        foreach (var answer in new[] { saved, read })
            Assert.DoesNotContain(FakeBucket.SecretKey, answer.Text, StringComparison.Ordinal);
        var file = await File.ReadAllTextAsync(Path.Combine(host.ServerRoot, "backups.json"), EditorHost.Ct);
        Assert.DoesNotContain(FakeBucket.SecretKey, file, StringComparison.Ordinal);
        Assert.Contains("protectedSecret", file, StringComparison.Ordinal);

        // Saved again without a secret: the one kept still works.
        var again = await host.SendAsync(As(admin, "PUT", "/api/backups/settings").WithJson(Settings(keep: 10, secret: "")));
        Assert.True(again.Json["bucket"]!["secretSet"]!.GetValue<bool>());
        var test = await host.SendAsync(As(admin, "POST", "/api/backups/test").WithJson(new { }));
        Contract.AssertResponse(test, "/api/backups/test");
        Assert.True(test.Json["ok"]!.GetValue<bool>(), test.Text);

        var wrong = await host.SendAsync(As(admin, "POST", "/api/backups/test").WithJson(new { bucket = Bucket("not-the-secret") }));
        Assert.False(wrong.Json["ok"]!.GetValue<bool>());
        Assert.Contains("secret key", wrong.Json["reason"]!.GetValue<string>(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Only_administrators_reach_backups_and_local_mode_has_none()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var viewer = await AddUserAsync(host, admin, "vic", "viewer");
        var editor = await AddUserAsync(host, admin, "eve", "editor");
        foreach (var cookie in new[] { viewer, editor })
        {
            foreach (var (method, path) in new[] { ("GET", "/api/backups"), ("POST", "/api/backups"), ("GET", "/api/backups/settings"), ("PUT", "/api/backups/settings") })
            {
                var refused = await host.SendAsync(As(cookie, method, path).WithJson(new { }));
                Assert.Equal(403, refused.Status);
                Assert.Equal("forbidden", refused.ProblemCode);
            }
        }

        await using var local = EditorHost.Create(packs: false);
        var none = await local.GetAsync("/api/backups");
        Assert.Equal(404, none.Status);
        Assert.Equal("not-hosted", none.ProblemCode);
    }

    [Fact]
    public async Task A_due_daily_backup_runs_once_and_a_failed_run_does_not_stop_the_next()
    {
        await using var host = Hosted();
        var backups = host.Services.GetRequiredService<BackupService>();
        backups.TimeZone = TimeZoneInfo.Utc;
        var admin = await AdminAsync(host);
        // Set at 12:00 on the 28th, with a bucket whose secret is wrong: the copy fails, the backup on the server is still made.
        var saved = await host.SendAsync(As(admin, "PUT", "/api/backups/settings").WithJson(new { schedule = "daily", time = "03:00", keep = 30, bucket = Bucket("not-the-secret") }));
        Assert.Equal("2026-09-29T03:00:00+00:00", saved.Json["nextRunUtc"]!.GetValue<string>());

        var day = new DateTimeOffset(2026, 9, 29, 0, 0, 0, TimeSpan.Zero);
        await backups.RunIfDueAsync(day.AddHours(2).AddMinutes(59), EditorHost.Ct);
        Assert.Empty(await BackupIdsAsync(host, admin));
        await backups.RunIfDueAsync(day.AddHours(3), EditorHost.Ct);
        await backups.RunIfDueAsync(day.AddHours(3).AddMinutes(1), EditorHost.Ct);
        await backups.RunIfDueAsync(day.AddHours(9), EditorHost.Ct);
        Assert.Single(await BackupIdsAsync(host, admin));
        var list = await host.SendAsync(As(admin, "GET", "/api/backups"));
        Assert.False(list.Json["lastRun"]!["ok"]!.GetValue<bool>());
        Assert.Equal("schedule", list.Json["lastRun"]!["trigger"]!.GetValue<string>());
        Assert.Contains("copy to the bucket failed", list.Json["lastRun"]!["reason"]!.GetValue<string>(), StringComparison.Ordinal);

        await backups.RunIfDueAsync(day.AddDays(1).AddHours(3).AddMinutes(1), EditorHost.Ct);
        Assert.Equal(2, (await BackupIdsAsync(host, admin)).Count);
    }

    [Fact]
    public async Task A_daily_time_the_clocks_skip_runs_when_the_gap_ends_and_a_repeated_time_runs_once()
    {
        if (!TimeZoneInfo.TryFindSystemTimeZoneById("Australia/Sydney", out var sydney))
            Assert.Skip("The Australia/Sydney time zone is not installed here (no tzdata), so a day the clocks change cannot be tested.");
        await using var host = Hosted();
        var backups = host.Services.GetRequiredService<BackupService>();
        backups.TimeZone = sydney;
        var admin = await AdminAsync(host);

        // Sydney, 4 October 2026: 02:00 jumps to 03:00, so 02:30 does not exist that day. It runs at 03:00, when the gap ends (16:00 UTC).
        host.Clock.Advance(new DateTimeOffset(2026, 10, 3, 12, 0, 0, TimeSpan.Zero) - host.Clock.GetUtcNow());
        var saved = await host.SendAsync(As(admin, "PUT", "/api/backups/settings").WithJson(new { schedule = "daily", time = "02:30", keep = 30 }));
        Assert.Equal("2026-10-03T16:00:00+00:00", saved.Json["nextRunUtc"]!.GetValue<string>());
        var gapEnds = new DateTimeOffset(2026, 10, 3, 16, 0, 0, TimeSpan.Zero);
        await backups.RunIfDueAsync(gapEnds.AddMinutes(-1), EditorHost.Ct);
        Assert.Empty(await BackupIdsAsync(host, admin));
        await backups.RunIfDueAsync(gapEnds, EditorHost.Ct);
        Assert.Single(await BackupIdsAsync(host, admin));

        // Sydney, 4 April 2027: 03:00 goes back to 02:00, so 02:30 comes twice. It runs once, the first time (15:30 UTC, not 16:30).
        host.Clock.Advance(new DateTimeOffset(2027, 4, 3, 12, 0, 0, TimeSpan.Zero) - host.Clock.GetUtcNow());
        admin = await AdminAsync(host); // the session from October has expired
        var read = await host.SendAsync(As(admin, "GET", "/api/backups/settings"));
        Assert.Equal("2027-04-03T15:30:00+00:00", read.Json["nextRunUtc"]!.GetValue<string>());
        var first = new DateTimeOffset(2027, 4, 3, 15, 30, 0, TimeSpan.Zero);
        await backups.RunIfDueAsync(first, EditorHost.Ct);
        await backups.RunIfDueAsync(first.AddHours(1), EditorHost.Ct);
        Assert.Equal(2, (await BackupIdsAsync(host, admin)).Count);
    }

    [Fact]
    public async Task Backups_are_copied_to_the_bucket_listed_from_it_and_restored_from_it()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        await host.SendAsync(As(admin, "PUT", "/api/backups/settings").WithJson(Settings(keep: 30)));

        var made = await host.SendAsync(As(admin, "POST", "/api/backups").WithJson(new { }));
        Assert.True(made.Json["run"]!["ok"]!.GetValue<bool>(), made.Text);
        Assert.Equal("both", made.Json["backup"]!["where"]!.GetValue<string>());
        var id = made.Json["backup"]!["id"]!.GetValue<string>();
        var copy = host.Bucket.Objects["maquettiste/" + id + ".zip"];

        // The server's copy goes: the bucket's is still listed, downloaded and restored (with its packs).
        Assert.Equal(204, (await host.SendAsync(As(admin, "DELETE", "/api/snapshots/" + id))).Status);
        var list = await host.SendAsync(As(admin, "GET", "/api/backups"));
        Assert.Equal("bucket", list.Json["backups"]!.AsArray().Single(b => b!["id"]!.GetValue<string>() == id)!["where"]!.GetValue<string>());
        Assert.Equal(copy, (await host.SendAsync(As(admin, "GET", $"/api/backups/{id}/download"))).Body);

        var invoice = Directory.EnumerateFiles(Path.Combine(host.ModelRoot, "model"), "invoice.json", SearchOption.AllDirectories).First();
        File.Delete(invoice);
        var restored = await host.SendAsync(As(admin, "POST", $"/api/backups/{id}/restore").WithJson(new { }));
        Assert.Equal(200, restored.Status);
        Contract.AssertResponse(restored, "/api/backups/{id}/restore");
        Assert.True(restored.Json["packsRestored"]!.GetValue<bool>());
        Assert.True(File.Exists(invoice));
        list = await host.SendAsync(As(admin, "GET", "/api/backups"));
        Assert.Equal("both", list.Json["backups"]!.AsArray().Single(b => b!["id"]!.GetValue<string>() == id)!["where"]!.GetValue<string>());
    }

    [Fact]
    public async Task An_empty_server_restores_a_bucket_backup_given_on_the_first_run_screen()
    {
        string id;
        Dictionary<string, byte[]> objects;
        await using (var before = Hosted())
        {
            var first = await AdminAsync(before);
            await before.SendAsync(As(first, "PUT", "/api/backups/settings").WithJson(Settings(keep: 30)));
            id = (await before.SendAsync(As(first, "POST", "/api/backups").WithJson(new { }))).Json["backup"]!["id"]!.GetValue<string>();
            objects = before.Bucket.Objects.ToDictionary(o => o.Key, o => o.Value, StringComparer.Ordinal);
        }

        // A new server that lost its disk: no model, no backup settings; the bucket still holds the backup.
        await using var host = Hosted();
        Directory.Delete(host.ModelRoot, recursive: true);
        Directory.CreateDirectory(host.ModelRoot);
        foreach (var (key, bytes) in objects)
            host.Bucket.Objects[key] = bytes;
        var admin = await AdminAsync(host);
        Assert.True((await host.SendAsync(As(admin, "GET", "/api/project"))).Json["empty"]!.GetValue<bool>());
        Assert.Equal("no-bucket", (await host.SendAsync(As(admin, "POST", "/api/backups/bucket").WithJson(new { }))).ProblemCode);

        var browse = await host.SendAsync(As(admin, "POST", "/api/backups/bucket").WithJson(new { bucket = Bucket(FakeBucket.SecretKey) }));
        Assert.Equal(200, browse.Status);
        Contract.AssertResponse(browse, "/api/backups/bucket");
        Assert.Equal(id, browse.Json["backups"]![0]!["id"]!.GetValue<string>());

        var restored = await host.SendAsync(As(admin, "POST", $"/api/backups/{id}/restore").WithJson(new { bucket = Bucket(FakeBucket.SecretKey) }));
        Assert.Equal("restored", restored.Json["outcome"]!.GetValue<string>());
        var project = await host.SendAsync(As(admin, "GET", "/api/project"));
        Assert.False(project.Json["empty"]!.GetValue<bool>());
        Assert.Equal(["csharp-dapper", "sql-ddl"], project.Json["packs"]!.AsArray().Select(p => p!["name"]!.GetValue<string>()).Order(StringComparer.Ordinal));
        Assert.True((await host.SendAsync(As(admin, "GET", "/api/backups/settings"))).Json["bucket"]!["secretSet"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Only_the_server_makes_backups_and_only_an_admin_deletes_one()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var editor = await AddUserAsync(host, admin, "eve", "editor");
        var first = (await host.SendAsync(As(admin, "POST", "/api/backups").WithJson(new { }))).Json["backup"]!["id"]!.GetValue<string>();

        // An uploaded archive that says it is a backup is an ordinary snapshot, so keeping one backup never deletes it.
        var zip = (await host.SendAsync(As(admin, "GET", $"/api/snapshots/{first}/export"))).Body;
        Assert.Equal(204, (await host.SendAsync(As(admin, "DELETE", "/api/snapshots/" + first))).Status);
        var imported = await host.SendAsync(As(editor, "POST", "/api/snapshots/import").With(r => { r.Body = zip; r.ContentType = "application/zip"; }));
        Assert.Equal(201, imported.Status);
        Assert.Equal("user", imported.Json["snapshot"]!["origin"]!.GetValue<string>());
        var upload = imported.Json["snapshot"]!["id"]!.GetValue<string>();
        await host.SendAsync(As(admin, "PUT", "/api/backups/settings").WithJson(new { schedule = "off", time = "03:00", keep = 1 }));
        await host.SendAsync(As(admin, "POST", "/api/backups").WithJson(new { }));
        var second = (await host.SendAsync(As(admin, "POST", "/api/backups").WithJson(new { }))).Json["backup"]!["id"]!.GetValue<string>();
        var snapshots = (await host.SendAsync(As(admin, "GET", "/api/snapshots"))).Json.AsArray().Select(s => s!["id"]!.GetValue<string>()).ToList();
        Assert.Contains(upload, snapshots);
        Assert.Equal([second], await BackupIdsAsync(host, admin));

        var refused = await host.SendAsync(As(editor, "DELETE", "/api/snapshots/" + second));
        Assert.Equal(403, refused.Status);
        Assert.Equal("forbidden", refused.ProblemCode);
        Assert.Equal(204, (await host.SendAsync(As(editor, "DELETE", "/api/snapshots/" + upload))).Status);
    }

    [Fact]
    public async Task A_secret_the_server_can_no_longer_read_fails_the_copy_but_not_the_backup()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        await host.SendAsync(As(admin, "PUT", "/api/backups/settings").WithJson(Settings(keep: 30)));
        // The host's key protection changed (a new volume for its keys, say): the stored secret no longer decrypts.
        var path = Path.Combine(host.ServerRoot, "backups.json");
        var file = JsonNode.Parse(await File.ReadAllTextAsync(path, EditorHost.Ct))!;
        file["protectedSecret"] = "CfDJ8-not-what-this-server-wrote";
        await File.WriteAllTextAsync(path, file.ToJsonString(), EditorHost.Ct);

        var made = await host.SendAsync(As(admin, "POST", "/api/backups").WithJson(new { }));
        Assert.Equal(201, made.Status);
        Assert.False(made.Json["run"]!["ok"]!.GetValue<bool>());
        Assert.Contains(BackupService.SecretUnreadable, made.Json["run"]!["reason"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Single(await BackupIdsAsync(host, admin));
        Assert.Empty(host.Bucket.Objects);
        var settings = await host.SendAsync(As(admin, "GET", "/api/backups/settings"));
        Contract.AssertResponse(settings, "/api/backups/settings");
        Assert.True(settings.Json["bucket"]!["secretUnreadable"]!.GetValue<bool>());
        Assert.False(settings.Json["bucket"]!["secretSet"]!.GetValue<bool>());
    }

    [Fact]
    public async Task A_failed_bucket_copy_still_deletes_older_backups_on_the_server()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        await host.SendAsync(As(admin, "PUT", "/api/backups/settings").WithJson(new { schedule = "off", time = "03:00", keep = 1, bucket = Bucket("not-the-secret") }));

        await host.SendAsync(As(admin, "POST", "/api/backups").WithJson(new { }));
        var last = await host.SendAsync(As(admin, "POST", "/api/backups").WithJson(new { }));

        Assert.Equal([last.Json["backup"]!["id"]!.GetValue<string>()], await BackupIdsAsync(host, admin));
        Assert.Contains("copy to the bucket failed", last.Json["run"]!["reason"]!.GetValue<string>(), StringComparison.Ordinal);
    }

    [Fact]
    public void Signing_matches_the_published_signature_version_4_examples()
    {
        // The two GET examples of "Signature Calculations for the Authorization Header: Transferring Payload in a Single Chunk"
        // (Amazon S3 API reference): GET Object with a Range header, and List Objects with max-keys and prefix.
        var when = new DateTimeOffset(2013, 5, 24, 0, 0, 0, TimeSpan.Zero);
        const string Access = "AKIAIOSFODNN7EXAMPLE";
        const string Secret = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";
        var getObject = BucketClient.Authorization("GET", "/test.txt", [],
            [new("Host", "examplebucket.s3.amazonaws.com"), new("Range", "bytes=0-9"), new("x-amz-content-sha256", BucketClient.EmptyHash), new("x-amz-date", "20130524T000000Z")],
            BucketClient.EmptyHash, when, "us-east-1", Access, Secret);
        Assert.Equal("AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,"
            + "Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41", getObject);

        var listObjects = BucketClient.Authorization("GET", "/", [new("max-keys", "2"), new("prefix", "J")],
            [new("Host", "examplebucket.s3.amazonaws.com"), new("x-amz-content-sha256", BucketClient.EmptyHash), new("x-amz-date", "20130524T000000Z")],
            BucketClient.EmptyHash, when, "us-east-1", Access, Secret);
        Assert.EndsWith("Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7", listObjects, StringComparison.Ordinal);
    }

    // ---------------------------------------------------------------- helpers

    /// <summary>A hosted server whose model carries the two example packs.</summary>
    private static EditorHost Hosted()
    {
        var host = EditorHost.CreateHosted(v => v.Set(EditorSettings.AdminPasswordVariable, AdminPassword, isPublic: false));
        foreach (var name in new[] { "sql-ddl", "csharp-dapper" })
            EditorHost.CopyTree(Path.Combine(Fixtures.RepoRoot, "packs", name), Path.Combine(host.ModelRoot, "templates", name));
        return host;
    }

    private static object Bucket(string secret) => new
    {
        endpoint = FakeBucket.Endpoint, region = "", bucket = FakeBucket.Name, prefix = "maquettiste", accessKey = FakeBucket.AccessKey, secretKey = secret, pathStyle = true,
    };

    private static object Settings(int keep, string secret = FakeBucket.SecretKey) => new { schedule = "off", time = "03:00", keep, bucket = Bucket(secret) };

    private static async Task<List<string>> BackupIdsAsync(EditorHost host, string admin) =>
        [.. (await host.SendAsync(As(admin, "GET", "/api/snapshots"))).Json.AsArray().Where(s => s!["origin"]!.GetValue<string>() == "backup").Select(s => s!["id"]!.GetValue<string>())];

    private static TestRequest As(string cookie, string method, string path) =>
        TestRequest.FromElsewhere(method, path).Header("Cookie", "mq_session=" + cookie);

    private static async Task<string> AdminAsync(EditorHost host)
    {
        var response = await host.SendAsync(TestRequest.FromElsewhere("POST", "/api/session").WithJson(new { username = "admin", password = AdminPassword }));
        Assert.Equal(200, response.Status);
        return CookieOf(response);
    }

    private static async Task<string> AddUserAsync(EditorHost host, string admin, string username, string role)
    {
        var created = await host.SendAsync(As(admin, "POST", "/api/users").WithJson(new { username, displayName = username, role, credential = "password" }));
        var temporary = created.Json["password"]!.GetValue<string>();
        var signIn = await host.SendAsync(TestRequest.FromElsewhere("POST", "/api/session").WithJson(new { username, password = temporary }));
        var changed = await host.SendAsync(As(CookieOf(signIn), "POST", "/api/account/password").WithJson(new { current = temporary, next = username + "-password-123" }));
        return CookieOf(changed);
    }

    private static string CookieOf(TestResponse response)
    {
        var header = response.Headers.SetCookie.ToString();
        var start = header.IndexOf("mq_session=", StringComparison.Ordinal);
        if (start < 0)
            return "";
        start += "mq_session=".Length;
        var end = header.IndexOf(';', start);
        return header[start..(end < 0 ? header.Length : end)];
    }
}
