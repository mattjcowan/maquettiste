using System.Text;
using System.Text.Json.Nodes;
using Maquettiste.Functions.Tests.Support;

namespace Maquettiste.Functions.Tests;

/// <summary>Hosted mode's <c>/mcp</c>: the model's MCP tools for Claude Desktop, limited by the caller's role.</summary>
public sealed class McpEndpointTests
{
    private const string AdminPassword = "admin-password-for-tests";

    [Fact]
    public async Task A_viewer_s_key_lists_only_read_tools_and_cannot_call_a_write_tool()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var key = await KeyAsync(host, admin, "vic", "viewer");

        var initialize = await host.SendAsync(Mcp(key, 1, "initialize", new
        {
            protocolVersion = "2025-06-18",
            capabilities = new { },
            clientInfo = new { name = "test", version = "1" },
        }));
        Assert.Equal(200, initialize.Status);
        Assert.Equal("maquettiste", Message(initialize)["result"]!["serverInfo"]!["name"]!.GetValue<string>());

        var tools = Names(await host.SendAsync(Mcp(key, 2, "tools/list", new { })));
        Assert.Contains("get_element", tools);
        Assert.Contains("validate", tools);
        Assert.Contains("explain_unit", tools);
        Assert.DoesNotContain("save_element", tools);
        Assert.DoesNotContain("apply_batch", tools);
        Assert.DoesNotContain("generate", tools);

        var save = Message(await host.SendAsync(Mcp(key, 3, "tools/call", new { name = "save_element", arguments = new { id = EditorHost.InvoiceId } })));
        Assert.True(save["error"] is not null || save["result"]?["isError"]?.GetValue<bool>() == true, save.ToJsonString());

        var anonymous = await host.SendAsync(TestRequest.FromElsewhere("POST", "/mcp").WithJson(new { jsonrpc = "2.0", id = 4, method = "tools/list" }));
        Assert.Equal(401, anonymous.Status);
    }

    [Fact]
    public async Task An_editor_s_key_saves_an_element_that_open_editors_see_by_the_key_s_owner()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var key = await KeyAsync(host, admin, "dana", "editor", "Dana Reyes");
        host.StartBackground();
        await EditorHost.WaitForAsync(() => host.Store.Current is not null && host.Events.Watcher == "watching", "the model watcher");

        var tools = Names(await host.SendAsync(Mcp(key, 1, "tools/list", new { })));
        Assert.Contains("save_element", tools);
        Assert.DoesNotContain("generate", tools); // writing generated files is off on this server
        Assert.DoesNotContain("apply_plan", tools);

        var read = Result(await host.SendAsync(Mcp(key, 2, "tools/call", new { name = "get_element", arguments = new { id = EditorHost.InvoiceId } })));
        var json = read["json"]!.AsObject();
        json["description"] = "Changed through Claude Desktop.";
        var saved = Result(await host.SendAsync(Mcp(key, 3, "tools/call", new
        {
            name = "save_element",
            arguments = new { id = EditorHost.InvoiceId, element = json, expectedHash = read["hash"]!.GetValue<string>() },
        })));
        Assert.Equal("saved", saved["outcome"]!.GetValue<string>());
        await EditorHost.WaitForAsync(() => host.Published("model.changed").Any(e => e.Payload["by"]?.GetValue<string>() == "Dana Reyes"), "model.changed by Dana");

        await host.SendAsync(As(admin, "PUT", "/api/server/settings").WithJson(new { signUpRequests = false, assistantForViewers = true, generationWrites = true }));
        Assert.Contains("generate", Names(await host.SendAsync(Mcp(key, 4, "tools/list", new { }))));
    }

    [Fact]
    public async Task A_viewer_previews_saved_templates_but_not_unsaved_text()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var key = await KeyAsync(host, admin, "vic", "viewer");

        Assert.Contains("preview_unit", Names(await host.SendAsync(Mcp(key, 1, "tools/list", new { }))));
        var overlay = Problem(await host.SendAsync(Mcp(key, 2, "tools/call", new
        {
            name = "preview_unit",
            arguments = new { pack = "sql-ddl", unit = "tables", overlay = new Dictionary<string, string> { ["templates/table.sql.scriban"] = "{{ 1 }}" } },
        })));
        Assert.Equal("forbidden", overlay["code"]!.GetValue<string>());
        Assert.Equal("This needs the editor role.", overlay["title"]!.GetValue<string>());
    }

    [Fact]
    public async Task An_editor_can_neither_name_a_server_folder_as_a_baseline_nor_change_branding()
    {
        await using var host = Hosted();
        var admin = await AdminAsync(host);
        var key = await KeyAsync(host, admin, "dana", "editor");

        var fold = Problem(await host.SendAsync(Mcp(key, 1, "tools/call", new { name = "fold_migrations", arguments = new { against = "/", dryRun = true } })));
        Assert.Equal("bad-request", fold["code"]!.GetValue<string>());
        Assert.Contains("model snapshots only", fold["detail"]!.GetValue<string>(), StringComparison.Ordinal);

        var settings = Result(await host.SendAsync(Mcp(key, 2, "tools/call", new { name = "get_settings", arguments = new { } })));
        var json = settings["json"]!.AsObject();
        json["branding"] = new JsonObject { ["colors"] = new JsonObject { ["light"] = "#7a1fa2" } };
        var save = Problem(await host.SendAsync(Mcp(key, 3, "tools/call", new
        {
            name = "save_settings",
            arguments = new { settings = json, expectedHash = settings["hash"]!.GetValue<string>() },
        })));
        Assert.Equal("branding-admin-only", save["code"]!.GetValue<string>());
    }

    // ---------------------------------------------------------------- helpers

    private static EditorHost Hosted() => EditorHost.CreateHosted(v => v.Set(EditorSettings.AdminPasswordVariable, AdminPassword, isPublic: false));

    private static TestRequest Mcp(string key, int id, string method, object parameters) =>
        TestRequest.FromElsewhere("POST", "/mcp").Bearer(key).Header("Accept", "application/json, text/event-stream")
            .WithJson(new { jsonrpc = "2.0", id, method, @params = parameters });

    /// <summary>The JSON-RPC message of a server-sent event answer (its <c>data:</c> line).</summary>
    private static JsonNode Message(TestResponse response)
    {
        var data = Encoding.UTF8.GetString(response.Body).Split('\n').Single(l => l.StartsWith("data: ", StringComparison.Ordinal));
        return JsonNode.Parse(data["data: ".Length..])!;
    }

    /// <summary>The JSON body a successful tool call answered (its one text block).</summary>
    private static JsonNode Result(TestResponse response)
    {
        var result = Message(response)["result"]!;
        Assert.NotEqual(true, result["isError"]?.GetValue<bool>());
        return JsonNode.Parse(result["content"]![0]!["text"]!.GetValue<string>())!;
    }

    /// <summary>The problem a refused tool call answered (its one text block, a tool error).</summary>
    private static JsonNode Problem(TestResponse response)
    {
        var result = Message(response)["result"]!;
        Assert.True(result["isError"]?.GetValue<bool>(), result.ToJsonString());
        return JsonNode.Parse(result["content"]![0]!["text"]!.GetValue<string>())!;
    }

    private static List<string> Names(TestResponse response) =>
        [.. Message(response)["result"]!["tools"]!.AsArray().Select(t => t!["name"]!.GetValue<string>())];

    private static TestRequest As(string cookie, string method, string path) =>
        TestRequest.FromElsewhere(method, path).Header("Cookie", "mq_session=" + cookie);

    private static async Task<string> SignInAsync(EditorHost host, string username, string password)
    {
        var response = await host.SendAsync(TestRequest.FromElsewhere("POST", "/api/session").WithJson(new { username, password }));
        Assert.Equal(200, response.Status);
        return CookieOf(response);
    }

    private static Task<string> AdminAsync(EditorHost host) => SignInAsync(host, "admin", AdminPassword);

    /// <summary>Adds an account, sets its password and makes it an API key.</summary>
    private static async Task<string> KeyAsync(EditorHost host, string admin, string username, string role, string? displayName = null)
    {
        var created = await host.SendAsync(As(admin, "POST", "/api/users").WithJson(new { username, displayName = displayName ?? username, role, credential = "password" }));
        Assert.Equal(201, created.Status);
        var temporary = created.Json["password"]!.GetValue<string>();
        var cookie = await SignInAsync(host, username, temporary);
        var changed = await host.SendAsync(As(cookie, "POST", "/api/account/password").WithJson(new { current = temporary, next = username + "-password-123" }));
        Assert.Equal(200, changed.Status);
        var key = await host.SendAsync(As(CookieOf(changed), "POST", "/api/account/keys").WithJson(new { name = "Claude Desktop" }));
        Assert.Equal(201, key.Status);
        return key.Json["secret"]!.GetValue<string>();
    }

    private static string CookieOf(TestResponse response)
    {
        var header = response.Headers.SetCookie.ToString();
        var start = header.IndexOf("mq_session=", StringComparison.Ordinal) + "mq_session=".Length;
        var end = header.IndexOf(';', start);
        return header[start..(end < 0 ? header.Length : end)];
    }
}
