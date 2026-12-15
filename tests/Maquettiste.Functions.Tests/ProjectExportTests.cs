using System.IO.Compression;
using System.Text.Json.Nodes;
using Maquettiste.Functions.Tests.Support;

namespace Maquettiste.Functions.Tests;

/// <summary><c>GET /api/project/export</c>: the hosted model and its packs as one archive, which <c>maquettiste pull</c> downloads.</summary>
public sealed class ProjectExportTests
{
    private const string AdminPassword = "admin-password-for-tests";

    [Fact]
    public async Task A_viewer_downloads_the_model_and_its_packs_with_each_pack_file_s_hash()
    {
        await using var host = EditorHost.CreateHosted(v => v.Set(EditorSettings.AdminPasswordVariable, AdminPassword, isPublic: false));
        var admin = await SignInAsync(host, "admin", AdminPassword);
        Assert.Equal(201, (await host.SendAsync(As(admin, "POST", "/api/packs").WithJson(new { name = "notes" }))).Status);
        var viewer = await ViewerAsync(host, admin);

        var response = await host.SendAsync(As(viewer, "GET", "/api/project/export"));

        Assert.Equal(200, response.Status);
        Assert.Equal("application/zip", response.Headers.ContentType.ToString());
        using var zip = new ZipArchive(new MemoryStream(response.Body), ZipArchiveMode.Read);
        var names = zip.Entries.Select(e => e.FullName).ToList();
        Assert.Contains("maquettiste.json", names);
        Assert.Contains(names, n => n.StartsWith("model/", StringComparison.Ordinal));
        Assert.Contains("templates/notes/pack.json", names);
        var index = JsonNode.Parse(zip.GetEntry("snapshot-index.json")!.Open())!;
        var rows = index["files"]!.AsArray();
        var template = rows.Select(r => r!["path"]!.GetValue<string>()).First(p => p.StartsWith("templates/notes/", StringComparison.Ordinal) && !p.EndsWith("pack.json", StringComparison.Ordinal));
        var hash = rows.Single(r => r!["path"]!.GetValue<string>() == template)!["hash"]!.GetValue<string>();
        var file = await host.SendAsync(As(viewer, "GET", "/api/packs/notes/file?path=" + Uri.EscapeDataString(template["templates/notes/".Length..])));
        Assert.Equal("\"" + hash + "\"", file.Headers.ETag.ToString());
    }

    [Fact]
    public async Task A_local_editor_has_no_download_and_a_stranger_is_refused()
    {
        await using (var local = EditorHost.Create())
            Assert.Equal(404, (await local.SendAsync(TestRequest.Local("GET", "/api/project/export"))).Status);

        await using var host = EditorHost.CreateHosted(v => v.Set(EditorSettings.AdminPasswordVariable, AdminPassword, isPublic: false));
        Assert.Equal(401, (await host.SendAsync(TestRequest.FromElsewhere("GET", "/api/project/export").Header("Accept", "application/json"))).Status);
    }

    private static TestRequest As(string cookie, string method, string path) =>
        TestRequest.FromElsewhere(method, path).Header("Cookie", "mq_session=" + cookie);

    private static async Task<string> SignInAsync(EditorHost host, string username, string password)
    {
        var response = await host.SendAsync(TestRequest.FromElsewhere("POST", "/api/session").WithJson(new { username, password }));
        Assert.Equal(200, response.Status);
        var header = response.Headers.SetCookie.ToString();
        var start = header.IndexOf("mq_session=", StringComparison.Ordinal) + "mq_session=".Length;
        var end = header.IndexOf(';', start);
        return header[start..(end < 0 ? header.Length : end)];
    }

    private static async Task<string> ViewerAsync(EditorHost host, string admin)
    {
        var created = await host.SendAsync(As(admin, "POST", "/api/users").WithJson(new { username = "vic", displayName = "Vic", role = "viewer", credential = "password" }));
        Assert.Equal(201, created.Status);
        var temporary = created.Json["password"]!.GetValue<string>();
        var cookie = await SignInAsync(host, "vic", temporary);
        var changed = await host.SendAsync(As(cookie, "POST", "/api/account/password").WithJson(new { current = temporary, next = "vic-password-123" }));
        Assert.Equal(200, changed.Status);
        return await SignInAsync(host, "vic", "vic-password-123");
    }
}
