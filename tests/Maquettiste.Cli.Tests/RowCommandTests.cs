using System.Text.Json.Nodes;
using Maquettiste.Testing;

namespace Maquettiste.Cli.Tests;

/// <summary>Row sets from the CLI (<c>model export-rows</c>, <c>model import-rows</c>) and the MCP tools <c>export_rows</c> and <c>import_rows</c>.</summary>
public sealed class RowCommandTests
{
    private const string Customer = "01J92P0V0ETQKXXP951CMMNHH3";

    [Fact]
    public async Task Export_rows_then_import_rows_previews_and_applies_one_change()
    {
        using var repo = CliRepo.Billing();

        var export = await repo.RunAsync("model", "export-rows", "--kind", "entity", "--list", "attributes", "--fields", "name,length", "--ids", Customer, "--out", "attributes.csv");
        Assert.True(export.ExitCode == 0, export.ToString());
        var csv = File.ReadAllText(Path.Combine(repo.RepoRoot, "attributes.csv"));
        Assert.StartsWith("@id,@parent,@hash,name,length\n", csv, StringComparison.Ordinal);
        Assert.Contains("Exported 4 rows with 5 columns.", export.Error + export.Out, StringComparison.Ordinal);

        var same = await repo.RunAsync("model", "import-rows", "--kind", "entity", "--list", "attributes", "attributes.csv");
        Assert.True(same.ExitCode == 0, same.ToString());
        Assert.Contains("0 added, 0 changed, 4 unchanged, 0 refused", same.Error + same.Out, StringComparison.Ordinal);

        File.WriteAllText(Path.Combine(repo.RepoRoot, "attributes.csv"), csv.Replace(",name,120\n", ",fullName,200\n", StringComparison.Ordinal));
        var preview = await repo.RunAsync("model", "import-rows", "--kind", "entity", "--list", "attributes", "attributes.csv");
        Assert.True(preview.ExitCode == 0, preview.ToString());
        Assert.Contains("row 2  changed  fullName  name, length", preview.Out, StringComparison.Ordinal);
        Assert.Contains("+      \"name\": \"fullName\",", preview.Out, StringComparison.Ordinal);
        Assert.Contains("\"name\": \"name\"", repo.Read(".maquettiste/model/entities/customer.json"), StringComparison.Ordinal);

        var applied = await repo.RunAsync("model", "import-rows", "--kind", "entity", "--list", "attributes", "attributes.csv", "--apply");
        Assert.True(applied.ExitCode == 0, applied.ToString());
        Assert.Contains("written .maquettiste/model/entities/customer.json", applied.Out, StringComparison.Ordinal);
        Assert.Contains("\"name\": \"fullName\"", repo.Read(".maquettiste/model/entities/customer.json"), StringComparison.Ordinal);

        var stale = await repo.RunAsync("model", "import-rows", "--kind", "entity", "--list", "attributes", "attributes.csv", "--apply");
        Assert.Equal(3, stale.ExitCode);
        Assert.Contains("conflict", stale.Out, StringComparison.Ordinal);

        Assert.Equal(4, (await repo.RunAsync("model", "export-rows")).ExitCode);
        Assert.Equal(4, (await repo.RunAsync("model", "export-rows", "--kind", "entity", "--list", "nope")).ExitCode);
        repo.Write("bad.csv", "name\nx\n");
        Assert.Equal(1, (await repo.RunAsync("model", "import-rows", "--kind", "entity", "bad.csv")).ExitCode);
    }

    [Fact]
    public async Task The_mcp_tools_export_and_import_rows()
    {
        await using var session = await McpSession.StartAsync(ct: TestContext.Current.CancellationToken);

        var csv = await session.CallAsync("export_rows", new { kind = "entity", fields = new[] { "description" }, ids = new[] { Customer } });
        Assert.False(csv.IsError, csv.ToString());
        Assert.StartsWith("@id,@hash,description\n" + Customer + ",", csv.Text, StringComparison.Ordinal);

        var json = await session.OkAsync("export_rows", new { kind = "enum", list = "members", format = "json" });
        Assert.Equal(4, json["rows"]!.AsArray().Count);
        var same = await session.OkAsync("import_rows", new { kind = "enum", list = "members", rows = json });
        Assert.Equal(4, (int)same["unchanged"]!);

        var edited = csv.Text.Replace("Someone we bill.", "Someone we invoice.", StringComparison.Ordinal);
        var preview = await session.OkAsync("import_rows", new { kind = "entity", csv = edited });
        Assert.Equal(1, (int)preview["changed"]!);
        Assert.Contains("Someone we invoice.", (string)preview["preview"]!["files"]![0]!["diff"]!, StringComparison.Ordinal);

        var applied = await session.OkAsync("import_rows", new { kind = "entity", csv = edited, dryRun = false });
        Assert.Equal("saved", (string)applied["result"]!["outcome"]!);

        var stale = await session.ErrorAsync("import_rows", new { kind = "entity", csv = edited.Replace("invoice.", "pay.", StringComparison.Ordinal) });
        Assert.Equal("conflict", stale.Code);
        Assert.Equal("bad-request", (await session.ErrorAsync("import_rows", new { kind = "entity" })).Code);
        Assert.Equal("bad-request", (await session.ErrorAsync("import_rows", new { kind = "entity", csv = "name\n" })).Code);
        Assert.Equal("bad-request", (await session.ErrorAsync("export_rows", new { kind = "nope" })).Code);
    }
}
