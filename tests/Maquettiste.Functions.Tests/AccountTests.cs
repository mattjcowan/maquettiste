using System.Text.Json.Nodes;
using Maquettiste.Functions.Tests.Support;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Maquettiste.Functions.Tests;

/// <summary>Hosted mode: named accounts, roles, sign-up requests, one-time links, API keys and the server settings.</summary>
public sealed class AccountTests
{
    private const string AdminPassword = "admin-password-for-tests";
    private const string Index = "/api/model/index";

    [Fact]
    public async Task A_new_server_makes_an_admin_whose_generated_password_must_be_changed_first()
    {
        await using var host = EditorHost.CreateHosted();
        var file = Path.Combine(host.ServerRoot, "bootstrap-password.txt");

        await AccountStore.Bootstrap(EditorHost.Ct, host.Services.GetRequiredService<AccountStore>(), host.Services.GetRequiredService<EditorSettings>());
        var password = (await File.ReadAllTextAsync(file, EditorHost.Ct)).Trim();
        Assert.Contains(host.Logs.Entries, e => e.Level == LogLevel.Warning && e.Message.Contains(password, StringComparison.Ordinal));

        var (signIn, cookie) = await SignInAsync(host, "Admin", password);
        Assert.Equal(200, signIn.Status);
        Contract.AssertResponse(signIn, "/api/session");
        Assert.True(signIn.Json["user"]!["mustChangePassword"]!.GetValue<bool>());
        Assert.Equal("hosted", signIn.Json["mode"]!.GetValue<string>());

        var index = await host.SendAsync(As(cookie, "GET", Index));
        Assert.Equal(403, index.Status);
        Assert.Equal("password-change-required", index.ProblemCode);
        var page = await host.SendAsync(As(cookie, "GET", "/"));
        Assert.Contains("Change your password", page.Text, StringComparison.Ordinal);

        var change = await host.SendAsync(As(cookie, "POST", "/api/account/password").WithJson(new { current = password, next = "a-much-better-password" }));
        Assert.Equal(200, change.Status);
        Contract.AssertResponse(change, "/api/account/password");
        Assert.False(File.Exists(file));
        Assert.Equal(401, (await host.SendAsync(As(cookie, "GET", Index))).Status); // the old session ended
        Assert.Equal(200, (await host.SendAsync(As(CookieOf(change), "GET", Index))).Status);
    }

    [Fact]
    public async Task Sign_in_checks_the_password_and_says_when_an_account_waits_or_is_blocked()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var (id, _) = await AddUserAsync(host, admin, "dana", "editor");

        var wrong = (await SignInAsync(host, "admin", "not-the-password")).Response;
        Assert.Equal(401, wrong.Status);
        Assert.Equal("bad-credentials", wrong.ProblemCode);

        var (_, dana) = await SignInAsync(host, "dana", "dana-password-123");
        var block = await host.SendAsync(As(admin, "PATCH", "/api/users/" + id).WithJson(new { blocked = true }));
        Assert.Equal(200, block.Status);
        Contract.AssertResponse(block, "/api/users/{id}");
        Assert.Contains(host.Published("session.changed"), e => e.Payload["reason"]!.GetValue<string>() == "blocked");
        Assert.Equal(401, (await host.SendAsync(As(dana, "GET", Index))).Status);
        var blocked = (await SignInAsync(host, "dana", "dana-password-123")).Response;
        Assert.Equal(403, blocked.Status);
        Assert.Equal("account-blocked", blocked.ProblemCode);
        Contract.AssertResponse(blocked, "/api/session");
    }

    [Fact]
    public async Task A_failed_form_post_returns_to_its_page_with_a_fixed_message()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);

        // The sign-in form: back to the page asked for, never left at /api/session, and nothing typed is shown again.
        var wrong = await host.SendAsync(Form("/api/session", ("username", "<b>admin</b>"), ("password", "not-the-password"), ("returnUrl", "/entities?sel=1")));
        Assert.Equal(303, wrong.Status);
        Assert.Equal("/entities?sel=1&error=bad-credentials", wrong.Headers.Location.ToString());
        var page = await host.SendAsync(TestRequest.FromElsewhere("GET", wrong.Headers.Location.ToString()));
        Assert.Equal(200, page.Status);
        Assert.StartsWith("text/html", page.ContentType, StringComparison.Ordinal);
        Assert.Contains("The user name or password is not right.", page.Text, StringComparison.Ordinal);
        Assert.Contains("value=\"/entities?sel=1\"", page.Text, StringComparison.Ordinal);
        Assert.DoesNotContain("<b>admin</b>", page.Text, StringComparison.Ordinal);
        var madeUp = await host.SendAsync(TestRequest.FromElsewhere("GET", "/?error=%3Cscript%3E"));
        Assert.DoesNotContain("<script>", madeUp.Text, StringComparison.Ordinal);
        Assert.DoesNotContain("role=\"alert\"", madeUp.Text, StringComparison.Ordinal);

        // The change-password form: back to /account/password with its reason.
        var change = await host.SendAsync(Form("/api/account/password", ("current", "not-it"), ("next", "a-new-password-123"), ("confirm", "a-new-password-123"))
            .Header("Cookie", "mq_session=" + admin));
        Assert.Equal(303, change.Status);
        Assert.Equal("/account/password?error=wrong-password", change.Headers.Location.ToString());
        var again = await host.SendAsync(As(admin, "GET", change.Headers.Location.ToString()));
        Assert.Contains("The current password is not right.", again.Text, StringComparison.Ordinal);

        // The same form after the session expired: back to the page, which asks to sign in again, not a JSON 401 at an API address.
        var expired = await host.SendAsync(Form("/api/account/password", ("current", "x"), ("next", "a-new-password-123"), ("confirm", "a-new-password-123")));
        Assert.Equal(303, expired.Status);
        Assert.Equal("/account/password?error=signed-out", expired.Headers.Location.ToString());
        var signIn = await host.SendAsync(TestRequest.FromElsewhere("GET", expired.Headers.Location.ToString()));
        Assert.Contains("Your session ended. Sign in again.", signIn.Text, StringComparison.Ordinal);

        static TestRequest Form(string path, params (string Name, string Value)[] fields) => TestRequest.FromElsewhere("POST", path).With(r =>
        {
            r.Body = System.Text.Encoding.UTF8.GetBytes(string.Join("&", fields.Select(f => f.Name + "=" + Uri.EscapeDataString(f.Value))));
            r.ContentType = "application/x-www-form-urlencoded";
        });
    }

    [Fact]
    public async Task Each_role_reaches_what_it_may()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var (_, viewer) = await AddUserAsync(host, admin, "vic", "viewer");
        var (_, editor) = await AddUserAsync(host, admin, "eve", "editor");
        var invoice = await host.SendAsync(As(admin, "GET", "/api/model/elements/" + EditorHost.InvoiceId));
        var json = invoice.Json["json"]!.ToJsonString();

        Assert.Equal(200, (await host.SendAsync(As(viewer, "GET", Index))).Status);
        var viewerSave = await host.SendAsync(As(viewer, "PUT", "/api/model/elements/" + EditorHost.InvoiceId).WithJson(JsonNode.Parse(json)).IfMatch(invoice.ETag!.Trim('"')));
        Assert.Equal(403, viewerSave.Status);
        Assert.Equal("forbidden", viewerSave.ProblemCode);
        var editorSave = await host.SendAsync(As(editor, "PUT", "/api/model/elements/" + EditorHost.InvoiceId).WithJson(JsonNode.Parse(json)).IfMatch(invoice.ETag!.Trim('"')));
        Assert.Equal(200, editorSave.Status);

        var editorUsers = await host.SendAsync(As(editor, "GET", "/api/users"));
        Assert.Equal(403, editorUsers.Status);
        Assert.Equal("forbidden", editorUsers.ProblemCode);
        var users = await host.SendAsync(As(admin, "GET", "/api/users"));
        Assert.Equal(200, users.Status);
        Contract.AssertResponse(users, "/api/users");
        Assert.Equal(["admin", "eve", "vic"], users.Json.AsArray().Select(u => u!["username"]!.GetValue<string>()));
        var session = await host.SendAsync(As(viewer, "GET", "/api/session"));
        Contract.AssertResponse(session, "/api/session");
        Assert.Equal("viewer", session.Json["user"]!["role"]!.GetValue<string>());
        Assert.False(session.Json["server"]!["generationWrites"]!.GetValue<bool>());

        // The assistant: viewers may chat until an admin turns it off for them.
        var settings = await host.SendAsync(As(admin, "PUT", "/api/server/settings").WithJson(new { signUpRequests = false, assistantForViewers = false, generationWrites = false }));
        Contract.AssertResponse(settings, "/api/server/settings");
        var chat = await host.SendAsync(As(viewer, "POST", "/api/assist/chat").WithJson(new { message = "What is an invoice?" }));
        Assert.Equal(403, chat.Status);
        Assert.Equal("assistant-off", chat.ProblemCode);
    }

    [Fact]
    public async Task A_conflicting_save_names_who_saved_and_model_changed_says_by_whom()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var (_, editor) = await AddUserAsync(host, admin, "dana", "editor", "Dana Reyes");
        host.StartBackground();
        await EditorHost.WaitForAsync(() => host.Store.Current is not null && host.Events.Watcher == "watching", "the model watcher");
        var invoice = await host.SendAsync(As(admin, "GET", "/api/model/elements/" + EditorHost.InvoiceId));
        var hash = invoice.ETag!.Trim('"');
        var json = invoice.Json["json"]!.AsObject();
        json["description"] = "Changed by Dana.";

        var first = await host.SendAsync(As(editor, "PUT", "/api/model/elements/" + EditorHost.InvoiceId).WithJson(json).IfMatch(hash));
        json["description"] = "Changed by the admin.";
        var second = await host.SendAsync(As(admin, "PUT", "/api/model/elements/" + EditorHost.InvoiceId).WithJson(json).IfMatch(hash));

        Assert.Equal(200, first.Status);
        Assert.Equal(409, second.Status);
        Assert.Equal("Dana Reyes", second.Json["savedBy"]!.GetValue<string>());
        Contract.AssertResponse(second, "/api/model/elements/{id}");
        Assert.Contains(host.Published("model.changed"), e => e.Payload["by"]?.GetValue<string>() == "Dana Reyes");
    }

    [Fact]
    public async Task An_api_key_acts_with_its_owner_s_current_role_and_dies_with_a_blocked_owner()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var (id, editor) = await AddUserAsync(host, admin, "ci-bot", "editor");
        var created = await host.SendAsync(As(editor, "POST", "/api/account/keys").WithJson(new { name = "CI pull" }));
        Assert.Equal(201, created.Status);
        Contract.AssertResponse(created, "/api/account/keys");
        var secret = created.Json["secret"]!.GetValue<string>();
        TestRequest Key(string method, string path) => TestRequest.FromElsewhere(method, path).Bearer(secret);

        var session = await host.SendAsync(Key("GET", "/api/session"));
        Assert.Equal("key", session.Json["via"]!.GetValue<string>());
        Assert.Equal("editor", session.Json["user"]!["role"]!.GetValue<string>());
        var keys = await host.SendAsync(As(editor, "GET", "/api/account/keys"));
        Contract.AssertResponse(keys, "/api/account/keys");
        Assert.Equal(secret[..8], keys.Json[0]!["prefix"]!.GetValue<string>());

        await host.SendAsync(As(admin, "PATCH", "/api/users/" + id).WithJson(new { role = "viewer" }));
        var format = await host.SendAsync(Key("POST", "/api/model/format").WithJson(new { }));
        Assert.Equal(403, format.Status);

        await host.SendAsync(As(admin, "PATCH", "/api/users/" + id).WithJson(new { blocked = true }));
        var refused = await host.SendAsync(Key("GET", Index));
        Assert.Equal(401, refused.Status);
        Assert.Equal("bad-token", refused.ProblemCode);
    }

    [Fact]
    public async Task Sign_up_requests_are_refused_until_allowed_then_wait_for_approval()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var request = new { displayName = "Sam Lee", username = "sam", email = "sam@example.com", password = "sam-password-123" };

        var off = await host.SendAsync(TestRequest.FromElsewhere("POST", "/api/signup").WithJson(request));
        Assert.Equal(404, off.Status);
        Assert.Equal("sign-up-off", off.ProblemCode);
        Assert.Equal(404, (await host.SendAsync(TestRequest.FromElsewhere("GET", "/signup"))).Status);

        await host.SendAsync(As(admin, "PUT", "/api/server/settings").WithJson(new { signUpRequests = true, assistantForViewers = true, generationWrites = false }));
        Assert.Contains("Request an account", (await host.SendAsync(TestRequest.FromElsewhere("GET", "/"))).Text, StringComparison.Ordinal);
        var sent = await host.SendAsync(TestRequest.FromElsewhere("POST", "/api/signup").WithJson(request));
        Assert.Equal(202, sent.Status);
        var waiting = (await SignInAsync(host, "sam", "sam-password-123")).Response;
        Assert.Equal(403, waiting.Status);
        Assert.Equal("account-pending", waiting.ProblemCode);

        var users = await host.SendAsync(As(admin, "GET", "/api/users"));
        var sam = users.Json.AsArray().Single(u => u!["username"]!.GetValue<string>() == "sam")!;
        Assert.Equal("pending", sam["status"]!.GetValue<string>());
        var approved = await host.SendAsync(As(admin, "POST", $"/api/users/{sam["id"]}/approve").WithJson(new { role = "editor" }));
        Assert.Equal(200, approved.Status);
        Contract.AssertResponse(approved, "/api/users/{id}/approve");
        var (signIn, _) = await SignInAsync(host, "sam", "sam-password-123");
        Assert.Equal(200, signIn.Status);
        Assert.Equal("editor", signIn.Json["user"]!["role"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_one_time_link_sets_the_password_once()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var created = await host.SendAsync(As(admin, "POST", "/api/users").WithJson(new { username = "lee", displayName = "Lee", role = "viewer", credential = "link" }));
        Assert.Equal(201, created.Status);
        Contract.AssertResponse(created, "/api/users");
        var link = created.Json["link"]!.GetValue<string>();
        var token = link[(link.LastIndexOf('/') + 1)..];
        Assert.StartsWith("http://editor.example.com/invite/", link, StringComparison.Ordinal);

        Assert.Equal(200, (await host.SendAsync(TestRequest.FromElsewhere("GET", "/invite/" + token))).Status);
        var used = await host.SendAsync(TestRequest.FromElsewhere("POST", "/api/invite").WithJson(new { token, password = "lee-password-123" }));
        Assert.Equal(200, used.Status);
        Contract.AssertResponse(used, "/api/invite");
        Assert.Equal(200, (await host.SendAsync(As(CookieOf(used), "GET", Index))).Status);

        var again = await host.SendAsync(TestRequest.FromElsewhere("POST", "/api/invite").WithJson(new { token, password = "another-password-123" }));
        Assert.Equal(410, again.Status);
        Assert.Equal("invalid-link", again.ProblemCode);
        Assert.Equal(410, (await host.SendAsync(TestRequest.FromElsewhere("GET", "/invite/" + token))).Status);
        Assert.Equal(200, (await SignInAsync(host, "lee", "lee-password-123")).Response.Status);
    }

    [Fact]
    public async Task An_account_without_a_password_never_signs_in()
    {
        // The store checks a missing password against a hash of this text so the answer time gives nothing away; it must never sign in.
        const string dummy = "not a password of anyone";
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        await host.SendAsync(As(admin, "POST", "/api/users").WithJson(new { username = "lee", displayName = "Lee", role = "admin", credential = "link" }));
        var (id, _) = await AddUserAsync(host, admin, "dana", "editor");
        Assert.Equal(200, (await host.SendAsync(As(admin, "POST", $"/api/users/{id}/link").WithJson(new { }))).Status);

        foreach (var username in new[] { "lee", "dana" })
        {
            var (response, cookie) = await SignInAsync(host, username, dummy);
            Assert.Equal(401, response.Status);
            Assert.Equal("bad-credentials", response.ProblemCode);
            Assert.Equal("", cookie);
        }
    }

    [Fact]
    public async Task An_account_that_must_change_its_password_cannot_connect_to_realtime()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var created = await host.SendAsync(As(admin, "POST", "/api/users").WithJson(new { username = "sam", displayName = "Sam", role = "editor", credential = "password" }));
        var (_, sam) = await SignInAsync(host, "sam", created.Json["password"]!.GetValue<string>());
        var auth = host.Services.GetRequiredService<EditorAuth>();
        string? Connect(string cookie) =>
            RealtimeHooks.Connect(TestRequest.FromElsewhere("GET", "/_host/realtime").Header("Cookie", "mq_session=" + cookie).ToContext(host.Site, host.Services), auth);

        Assert.Null(Connect(sam));
        Assert.Equal("admin", Connect(admin));
    }

    [Fact]
    public async Task A_server_started_hosted_stays_hosted_when_the_mode_variable_changes()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        host.Variables.Set(EditorSettings.ModeVariable, "local");

        var anonymous = await host.SendAsync(TestRequest.Local("GET", Index));
        Assert.Equal(401, anonymous.Status);
        var session = await host.SendAsync(As(admin, "GET", "/api/session"));
        Assert.Equal("hosted", session.Json["mode"]!.GetValue<string>());
        Assert.Equal(200, (await host.SendAsync(As(admin, "GET", Index))).Status);
    }

    [Fact]
    public async Task The_last_active_admin_cannot_be_demoted_blocked_or_deleted()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var id = (await host.SendAsync(As(admin, "GET", "/api/session"))).Json["user"]!["id"]!.GetValue<string>();

        var demote = await host.SendAsync(As(admin, "PATCH", "/api/users/" + id).WithJson(new { role = "editor" }));
        var block = await host.SendAsync(As(admin, "PATCH", "/api/users/" + id).WithJson(new { blocked = true }));
        var delete = await host.SendAsync(As(admin, "DELETE", "/api/users/" + id));

        Assert.All([demote, block, delete], r =>
        {
            Assert.Equal(409, r.Status);
            Assert.Equal("last-admin", r.ProblemCode);
        });

        // An admin still waiting on a one-time link has no password, so it does not count; nor may a link reset take the last password.
        await host.SendAsync(As(admin, "POST", "/api/users").WithJson(new { username = "linked", displayName = "Linked", role = "admin", credential = "link" }));
        var stillDemote = await host.SendAsync(As(admin, "PATCH", "/api/users/" + id).WithJson(new { role = "editor" }));
        var stillDelete = await host.SendAsync(As(admin, "DELETE", "/api/users/" + id));
        var reset = await host.SendAsync(As(admin, "POST", $"/api/users/{id}/link").WithJson(new { }));
        Assert.All([stillDemote, stillDelete, reset], r =>
        {
            Assert.Equal(409, r.Status);
            Assert.Equal("last-admin", r.ProblemCode);
        });
        Assert.Equal(200, (await host.SendAsync(As(admin, "GET", Index))).Status);

        await AddUserAsync(host, admin, "second", "admin");
        Assert.Equal(200, (await host.SendAsync(As(admin, "PATCH", "/api/users/" + id).WithJson(new { role = "editor" }))).Status);
    }

    [Fact]
    public async Task Writing_generated_files_waits_for_the_server_setting()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var apply = new { planId = "01M3MNY0HY08AVTKW927JJPSEF" };

        var off = await host.SendAsync(As(admin, "POST", "/api/generate/apply").WithJson(apply));
        Assert.Equal(409, off.Status);
        Assert.Equal("generation-writes-off", off.ProblemCode);
        Contract.AssertResponse(off, "/api/generate/apply");

        await host.SendAsync(As(admin, "PUT", "/api/server/settings").WithJson(new { signUpRequests = false, assistantForViewers = true, generationWrites = true }));
        Assert.Contains(host.Published("session.changed"), e => e.Payload["reason"]!.GetValue<string>() == "settings");
        Assert.Equal(202, (await host.SendAsync(As(admin, "POST", "/api/generate/apply").WithJson(apply))).Status);
    }

    [Fact]
    public async Task Local_mode_has_no_accounts()
    {
        await using var host = EditorHost.Create();

        foreach (var (method, path) in new[] { ("GET", "/api/users"), ("GET", "/api/account/keys"), ("GET", "/api/server/settings") })
        {
            var response = await host.SendAsync(TestRequest.Local(method, path));
            Assert.Equal(404, response.Status);
            Assert.Equal("not-hosted", response.ProblemCode);
        }

        var session = await host.GetAsync("/api/session");
        Contract.AssertResponse(session, "/api/session");
        Assert.Null(session.Json["server"]);
        Assert.Null(session.Json["user"]!["id"]);
    }

    [Fact]
    public async Task An_empty_server_says_so_until_an_uploaded_model_is_restored_with_its_packs()
    {
        // The upload: the billing model with two packs, in the archive format `snapshot export --current --packs` writes.
        byte[] zip;
        await using (var local = EditorHost.Create())
        {
            var id = (await local.SendJsonAsync("POST", "/api/snapshots", new { name = "Billing", includePacks = true })).Json["id"]!.GetValue<string>();
            zip = (await local.GetAsync($"/api/snapshots/{id}/export")).Body;
        }

        await using var host = Hosted();
        Directory.Delete(host.ModelRoot, recursive: true);
        Directory.CreateDirectory(host.ModelRoot);
        var admin = await AdminAsync(host);
        var (_, editor) = await AddUserAsync(host, admin, "eve", "editor");
        var project = await host.SendAsync(As(admin, "GET", "/api/project"));
        Contract.AssertResponse(project, "/api/project");
        Assert.True(project.Json["empty"]!.GetValue<bool>());

        // Setting up an empty server is an administrator's.
        var editorImport = await host.SendAsync(As(editor, "POST", "/api/snapshots/import").With(r => { r.Body = zip; r.ContentType = "application/zip"; }));
        Assert.Equal(403, editorImport.Status);
        Assert.Equal("forbidden", editorImport.ProblemCode);
        var settings = await host.SendAsync(As(editor, "GET", "/api/project/settings"));
        var editorStart = await host.SendAsync(As(editor, "PUT", "/api/project/settings").WithJson(new { formatVersion = 1, name = "Acme" }).IfMatch(settings.ETag!.Trim('"')));
        Assert.Equal(403, editorStart.Status);
        Assert.Equal("forbidden", editorStart.ProblemCode);

        var imported = await host.SendAsync(As(admin, "POST", "/api/snapshots/import").With(r => { r.Body = zip; r.ContentType = "application/zip"; }));
        Assert.Equal(201, imported.Status);
        var snapshot = imported.Json["snapshot"]!["id"]!.GetValue<string>();
        var editorRestore = await host.SendAsync(As(editor, "POST", $"/api/snapshots/{snapshot}/restore").WithJson(new { includePacks = true }));
        Assert.Equal(403, editorRestore.Status);
        Assert.Equal("forbidden", editorRestore.ProblemCode);
        var restored = await host.SendAsync(As(admin, "POST", $"/api/snapshots/{snapshot}/restore").WithJson(new { includePacks = true }));
        Assert.Equal("restored", restored.Json["outcome"]!.GetValue<string>());
        Assert.True(restored.Json["packsRestored"]!.GetValue<bool>());

        project = await host.SendAsync(As(admin, "GET", "/api/project"));
        Assert.False(project.Json["empty"]!.GetValue<bool>());
        Assert.Equal(["csharp-dapper", "sql-ddl"], project.Json["packs"]!.AsArray().Select(p => p!["name"]!.GetValue<string>()).Order(StringComparer.Ordinal));
        Assert.Equal(200, (await host.SendAsync(As(admin, "GET", "/api/model/elements/" + EditorHost.InvoiceId))).Status);
        var snapshots = await host.SendAsync(As(admin, "GET", "/api/snapshots"));
        Assert.Contains(snapshots.Json.AsArray(), s => s!["id"]!.GetValue<string>() == snapshot);
        // With a model, today's roles apply again.
        Assert.Equal(201, (await host.SendAsync(As(editor, "POST", "/api/snapshots/import").With(r => { r.Body = zip; r.ContentType = "application/zip"; }))).Status);
    }

    // ---------------------------------------------------------------- helpers

    private static EditorHost Hosted() => EditorHost.CreateHosted(v => v.Set(EditorSettings.AdminPasswordVariable, AdminPassword, isPublic: false));

    private static TestRequest As(string cookie, string method, string path) =>
        TestRequest.FromElsewhere(method, path).Header("Cookie", "mq_session=" + cookie);

    private static async Task<(TestResponse Response, string Cookie)> SignInAsync(EditorHost host, string username, string password)
    {
        var response = await host.SendAsync(TestRequest.FromElsewhere("POST", "/api/session").WithJson(new { username, password }));
        return (response, CookieOf(response));
    }

    private static async Task<string> AdminAsync(EditorHost host)
    {
        var (response, cookie) = await SignInAsync(host, "admin", AdminPassword);
        Assert.Equal(200, response.Status);
        return cookie;
    }

    /// <summary>Adds an account with a temporary password, signs it in and changes the password to <c>&lt;name&gt;-password-123</c>.</summary>
    private static async Task<(string Id, string Cookie)> AddUserAsync(EditorHost host, string admin, string username, string role, string? displayName = null)
    {
        var created = await host.SendAsync(As(admin, "POST", "/api/users").WithJson(new { username, displayName = displayName ?? username, role, credential = "password" }));
        Assert.Equal(201, created.Status);
        var temporary = created.Json["password"]!.GetValue<string>();
        var (_, cookie) = await SignInAsync(host, username, temporary);
        var changed = await host.SendAsync(As(cookie, "POST", "/api/account/password").WithJson(new { current = temporary, next = username + "-password-123" }));
        Assert.Equal(200, changed.Status);
        return (created.Json["user"]!["id"]!.GetValue<string>(), CookieOf(changed));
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
