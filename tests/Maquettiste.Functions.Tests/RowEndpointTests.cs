using System.Text.Json.Nodes;
using Maquettiste.Engine;
using Maquettiste.Functions.Tests.Support;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;

namespace Maquettiste.Functions.Tests;

/// <summary>Row sets over HTTP (docs/engineering/rows-design.md section 6): <c>GET</c> and <c>POST /api/model/rows</c>, against the contract.</summary>
public sealed class RowEndpointTests
{
    private const string Customer = EditorHost.CustomerId;

    [Fact]
    public async Task Rows_export_as_csv_or_json_and_import_back_unchanged()
    {
        await using var host = EditorHost.Create();

        var csv = await host.GetAsync("/api/model/rows?kind=entity&list=attributes&fields=name,type,length&ids=" + Customer);
        Assert.Equal(200, csv.Status);
        Contract.AssertResponse(csv, "/api/model/rows");
        var lines = csv.Text.Split('\n');
        Assert.Equal("@id,@parent,@hash,name,type,length", lines[0]);
        Assert.Equal(6, lines.Length);
        Assert.EndsWith(",name,string,120", lines[2], StringComparison.Ordinal);

        var json = await host.GetAsync("/api/model/rows?kind=enum&list=members&format=json");
        Assert.Equal(200, json.Status);
        Contract.AssertResponse(json, "/api/model/rows");
        Assert.Equal("Draft", json.Json["rows"]![0]!["name"]!.GetValue<string>());

        var same = await host.SendJsonAsync("POST", "/api/model/rows?kind=entity&list=attributes&dryRun=false", new JsonObject { ["content"] = csv.Text });
        Assert.Equal(200, same.Status);
        Contract.AssertResponse(same, "/api/model/rows");
        Assert.Equal((0, 0, 4), (same.Json["added"]!.GetValue<int>(), same.Json["changed"]!.GetValue<int>(), same.Json["unchanged"]!.GetValue<int>()));
        Assert.Null(same.Json["result"]);

        var sameJson = await host.SendJsonAsync("POST", "/api/model/rows?kind=enum&list=members", JsonNode.Parse(json.Text));
        Assert.Equal(200, sameJson.Status);
        Assert.Equal(4, sameJson.Json["unchanged"]!.GetValue<int>());

        Assert.Equal(400, (await host.GetAsync("/api/model/rows?kind=entity&list=nope")).Status);
        Assert.Equal(400, (await host.GetAsync("/api/model/rows")).Status);
        Assert.Equal(400, (await host.GetAsync("/api/model/rows?kind=entity&format=xml")).Status);
    }

    [Fact]
    public async Task An_import_previews_then_applies_one_batch_and_refuses_stale_rows()
    {
        await using var host = EditorHost.Create();
        var hash = (await host.Store.GetSnapshotAsync(EditorHost.Ct)).GetDocument(Customer)!.Hash;
        var body = new JsonObject { ["content"] = $"@id,@hash,description\n{Customer},{hash},Someone we invoice.\n" };

        var preview = await host.SendJsonAsync("POST", "/api/model/rows?kind=entity", body);
        Assert.Equal(200, preview.Status);
        Contract.AssertResponse(preview, "/api/model/rows");
        Assert.Equal(1, preview.Json["changed"]!.GetValue<int>());
        var file = preview.Json["preview"]!["files"]!.AsArray().Single()!;
        Assert.Contains("+  \"description\": \"Someone we invoice.\",", file["diff"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Equal(hash, (await host.Store.GetSnapshotAsync(EditorHost.Ct)).GetDocument(Customer)!.Hash);

        var applied = await host.SendJsonAsync("POST", "/api/model/rows?kind=entity&dryRun=false", body);
        Assert.Equal(200, applied.Status);
        Contract.AssertResponse(applied, "/api/model/rows");
        Assert.Equal("saved", applied.Json["result"]!["outcome"]!.GetValue<string>());
        Assert.Equal("Someone we invoice.", (await host.Store.GetSnapshotAsync(EditorHost.Ct)).GetDocument(Customer)!.Json.GetProperty("description").GetString());

        var stale = await host.SendJsonAsync("POST", "/api/model/rows?kind=entity&dryRun=false", body);
        Assert.Equal(409, stale.Status);
        Contract.AssertResponse(stale, "/api/model/rows");
        Assert.Equal("conflict", stale.Json["rows"]![0]!["code"]!.GetValue<string>());

        var invalid = await host.SendJsonAsync("POST", "/api/model/rows?kind=entity", new JsonObject { ["content"] = $"@id,description\n{EditorHost.InvoiceId},x\n{EditorHost.InvoiceId},y\n" });
        Assert.Equal(422, invalid.Status);
        Contract.AssertResponse(invalid, "/api/model/rows");

        var badHeader = await host.SendJsonAsync("POST", "/api/model/rows?kind=entity", new JsonObject { ["content"] = "name\nx\n" });
        Assert.Equal(400, badHeader.Status);
        Contract.AssertResponse(badHeader, "/api/model/rows");
        Assert.Equal(400, (await host.SendJsonAsync("POST", "/api/model/rows?kind=entity", new JsonObject { ["text"] = "x" })).Status);
    }

    [Fact]
    public async Task A_viewer_exports_but_may_not_import()
    {
        await using var host = EditorHost.Create();
        var generation = host.Services.GetRequiredService<GenerationService>();

        async Task<int> AsViewer(string method, string path, Func<HttpContext, Task<IResult>> call)
        {
            var context = TestRequest.Local(method, path).WithJson("{\"content\":\"@id\\n\"}").ToContext(host.Site, host.Services);
            context.User = new EditorUser("viewer-1", "Viewer", "viewer", "cookie").ToPrincipal();
            context.Response.Body = new MemoryStream();
            await (await call(context)).ExecuteAsync(context);
            return context.Response.StatusCode;
        }

        Assert.Equal(200, await AsViewer("GET", "/api/model/rows?kind=entity",
            c => ModelEndpoints.ExportRows("entity", null, null, null, null, null, null, null, null, null, c, generation, EditorHost.Ct)));
        Assert.Equal(403, await AsViewer("POST", "/api/model/rows?kind=entity", c => ModelEndpoints.ImportRows("entity", null, null, c, generation, EditorHost.Ct)));
    }
}
