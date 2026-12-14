using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Maquettiste.Engine.Loading;
using Maquettiste.Engine.Model;
using Maquettiste.Testing;

namespace Maquettiste.Engine.Tests.Editor;

/// <summary>Row sets (docs/engineering/rows-design.md): export as CSV or JSON, and the import that compares rows and runs one batch.</summary>
public sealed class ModelRowsTests
{
    private const string Customer = EditorRepo.CustomerId;
    private const string Invoice = EditorRepo.InvoiceId;
    private const string InvoiceStatus = "01J92P0V05WQDH2GZG539D9VG1";
    private const string CustomerName = "01J92P0V0MS09YFZHX07JQ3KMN";
    private const string Billing = EditorRepo.BillingPackageId;
    private const string Fresh = "01K9R0WS0000000000000000A1";
    private const string UnitOfMeasure = "01JBM9S346Q3D25VT4F5V37E3S";

    private static CancellationToken Ct => EditorRepo.Ct;

    private static async Task<string> ExportAsync(EditorRepo repo, string kind, string? list = null, string format = "csv", IReadOnlyList<string>? fields = null,
        ElementFilter? filter = null, IReadOnlyList<string>? ids = null) =>
        (await repo.Service.ExportRowsAsync(new RowSetQuery(kind, list, fields, filter, ids), format, Ct)).Content;

    private static Task<RowImportResult> ImportAsync(EditorRepo repo, string kind, string? list, string content, bool dryRun = true, string format = "csv") =>
        repo.Service.ImportRowsAsync(new RowImportRequest(kind, list, content, format, dryRun), ChangeSource.Editor, Ct);

    private static string Hash(EditorRepo repo, string id) => (repo.Store.Current ?? repo.Store.GetSnapshotAsync(Ct).GetAwaiter().GetResult()).GetDocument(id)!.Hash;

    private static string Failures(RowImportResult result) =>
        result.Outcome + " " + string.Join("; ", result.Rows.Where(r => r.Outcome == "refused").Select(r => $"{r.Row} {r.Code} {r.Message}"))
        + string.Join("; ", (result.Result?.Items ?? result.Preview?.Items ?? []).SelectMany(i => i.Diagnostics).Select(d => $"{d.Rule} {d.Message}"));

    [Fact]
    public async Task Element_rows_have_the_leaves_of_every_document_in_schema_order()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var csv = await ExportAsync(repo, "entity");
        var lines = csv.Split('\n');
        Assert.Equal("@id,@hash,name,package,description,description.file,stereotypes,tags,category,key.attributes,key.strategy,properties.retentionDays", lines[0]);
        Assert.Equal(
            $"{Customer},{Hash(repo, Customer)},Customer,{Billing},Someone we bill.,,\"[\"\"aggregate-root\"\",\"\"audited\"\"]\",\"[\"\"billing\"\",\"\"pii\"\"]\",{EditorRepo.BillingCategoryId},\"[\"\"01J92P0V0KGPC29TQQG8R57EBM\"\"]\",uuid-v7,",
            lines[1]);
        Assert.Equal(10, lines.Length); // a header, eight entities and the final line feed
        Assert.Equal("", lines[^1]);
        Assert.DoesNotContain("attributes", lines[0].Split(',')); // a list has rows of its own
        Assert.DoesNotContain("bindings", lines[0], StringComparison.Ordinal);
        var names = lines[1..^1].Select(l => l.Split(',')[2]).ToList();
        Assert.Equal(names.Order(StringComparer.Ordinal), names);
    }

    [Fact]
    public async Task List_rows_name_their_parent_and_repeat_its_hash()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var lines = (await ExportAsync(repo, "entity", "attributes")).Split('\n');
        Assert.Equal("@id,@parent,@hash,name,type,type.ref,length,precision,scale,required,default,unique,indexed,readOnly,sensitive,validation.min", lines[0]);
        Assert.Equal($"01J92P0V0KGPC29TQQG8R57EBM,{Customer},{Hash(repo, Customer)},id,uuid,,,,,true,,,,,,", lines[1]);
        Assert.Equal($"01J92P0V0NRX99014KNVAZGPEW,{Customer},{Hash(repo, Customer)},email,,01J92P0V04TDYE2C73WMNXVDBV,,,,true,,true,,,pii,", lines[3]);

        var json = JsonNode.Parse(await ExportAsync(repo, "enum", "members", "json"))!;
        Assert.Equal("enum", (string?)json["kind"]);
        Assert.Equal("members", (string?)json["list"]);
        Assert.Equal(["@id", "@parent", "@hash", "name", "value", "code"], json["columns"]!.AsArray().Select(c => (string)c!));
        var draft = json["rows"]![0]!;
        Assert.Equal((InvoiceStatus, "Draft", 0, "D"), ((string)draft["@parent"]!, (string)draft["name"]!, (int)draft["value"]!, (string)draft["code"]!));
    }

    [Fact]
    public async Task Fields_and_filters_narrow_the_row_set()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var csv = await ExportAsync(repo, "entity", fields: ["name", "key.strategy"], filter: new ElementFilter(Query: "invoice"));
        Assert.Equal(
            $"@id,@hash,name,key.strategy\n{Invoice},{Hash(repo, Invoice)},Invoice,uuid-v7\n",
            csv.Split('\n')[0] + "\n" + csv.Split('\n')[1] + "\n");
        Assert.Equal(["Invoice", "InvoiceLine", "InvoiceNote"], csv.Split('\n')[1..^1].Select(l => l.Split(',')[2]));

        var catalog = await ExportAsync(repo, "entity", fields: ["name"], filter: new ElementFilter(Package: "Catalog"));
        Assert.Equal(["Product"], catalog.Split('\n')[1..^1].Select(l => l.Split(',')[2]));

        var one = await ExportAsync(repo, "entity", "attributes", fields: ["name"], ids: [Customer]);
        Assert.Equal(6, one.Split('\n').Length); // header, four attributes, final line feed

        var other = await Assert.ThrowsAsync<FormatException>(() => ExportAsync(repo, "entity", "bindingz"));
        Assert.Contains("attributes", other.Message, StringComparison.Ordinal);
        await Assert.ThrowsAsync<FormatException>(() => ExportAsync(repo, "entitie"));
        await Assert.ThrowsAsync<FormatException>(() => ExportAsync(repo, "entity", fields: ["attributes"]));
        await Assert.ThrowsAsync<FormatException>(() => ExportAsync(repo, "entity", format: "xlsx"));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Nested_also_exports_the_elements_of_the_packages_under_the_package(bool paged)
    {
        await using var repo = EditorRepo.Create(packs: false);
        async Task<List<string>> NamesAsync(bool nested, IReadOnlyList<string>? ids = null)
        {
            var query = new RowSetQuery("entity", Fields: ["name"], Filter: new ElementFilter(Package: "Billing"), Ids: ids, Limit: paged ? 1000 : null, Nested: nested);
            var json = JsonNode.Parse((await repo.Service.ExportRowsAsync(query, "json", Ct)).Content)!;
            return [.. json["rows"]!.AsArray().Select(r => (string)r!["name"]!)];
        }

        var own = await NamesAsync(nested: false);
        Assert.Contains("Customer", own);
        Assert.DoesNotContain("Product", own); // Product is in Catalog, a package under Billing
        Assert.Equal(own.Append("Product").Order(StringComparer.Ordinal), await NamesAsync(nested: true));
        // The package's name is found in the whole model, also when ids narrow the rows first.
        var customer = (await repo.Store.GetSnapshotAsync(Ct)).Summaries().Single(s => s.Kind == "entity" && s.Name == "Customer").Id;
        Assert.Equal(["Customer"], await NamesAsync(nested: false, ids: [customer]));
    }

    [Fact]
    public async Task Export_then_import_of_an_unchanged_file_changes_nothing_in_every_kind_and_list()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var files = repo.Files();
        var snapshot = await repo.Store.GetSnapshotAsync(Ct);
        var sets = snapshot.Summaries().Select(s => s.Kind).Distinct().Order(StringComparer.Ordinal).Select(k => (k, (string?)null))
            .Concat([("entity", "attributes"), ("table", "columns"), ("enum", "members"), ("relation", "ends"), ("value-object", "attributes")]);
        foreach (var (kind, list) in sets)
        {
            foreach (var format in new[] { "csv", "json" })
            {
                var exported = await ExportAsync(repo, kind, list, format);
                var result = await ImportAsync(repo, kind, list, exported, dryRun: false, format: format);
                Assert.True(result.Outcome == SaveOutcome.Saved && result.Added + result.Changed + result.Refused == 0, $"{kind}/{list} {format}: {Failures(result)}");
                Assert.Null(result.Result);
                Assert.Equal(exported, await ExportAsync(repo, kind, list, format)); // the same bytes again
            }
        }

        Assert.Equal(files, repo.Files());
    }

    [Fact]
    public async Task A_changed_cell_is_one_update_and_a_dry_run_writes_nothing()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var csv = (await ExportAsync(repo, "entity")).Replace("Someone we bill.", "\"Someone we invoice, monthly.\"", StringComparison.Ordinal);
        var files = repo.Files();

        var preview = await ImportAsync(repo, "entity", null, csv);

        Assert.Equal(SaveOutcome.Saved, preview.Outcome);
        Assert.Equal((0, 1, 7, 0), (preview.Added, preview.Changed, preview.Unchanged, preview.Refused));
        var row = Assert.Single(preview.Rows);
        Assert.Equal((1, Customer, "changed", "Customer"), (row.Row, row.Id, row.Outcome, row.Name));
        Assert.Equal(["description"], row.Paths);
        var file = Assert.Single(preview.Preview!.Files);
        Assert.Equal("changed", file.Action);
        Assert.Contains("+  \"description\": \"Someone we invoice, monthly.\",", file.Diff, StringComparison.Ordinal);
        Assert.Null(file.Before);
        Assert.NotNull(preview.Preview.Impact);
        Assert.Equal(files, repo.Files());

        var applied = await ImportAsync(repo, "entity", null, csv, dryRun: false);
        Assert.True(applied.Outcome == SaveOutcome.Saved, Failures(applied));
        Assert.Equal("Someone we invoice, monthly.", repo.Store.Current!.GetDocument(Customer)!.Json.GetProperty("description").GetString());
    }

    [Fact]
    public async Task An_empty_cell_removes_the_value_and_equal_values_change_nothing()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var hash = Hash(repo, Customer);
        var csv = $"@id,@hash,name,description,description.file,key.strategy\n{Customer},{hash},Customer,,,\n{Invoice},,Invoice,,invoice.md,uuid-v7\n";

        var result = await ImportAsync(repo, "entity", null, csv, dryRun: false);

        Assert.True(result.Outcome == SaveOutcome.Saved, Failures(result));
        Assert.Equal((1, 1), (result.Changed, result.Unchanged)); // Invoice's description is a file reference: description.file holds it
        Assert.Equal(["description", "key.strategy"], Assert.Single(result.Rows).Paths);
        var json = repo.Store.Current!.GetDocument(Customer)!.Json;
        Assert.False(json.TryGetProperty("description", out _));
        Assert.False(json.GetProperty("key").TryGetProperty("strategy", out _));
        Assert.True(json.GetProperty("key").TryGetProperty("attributes", out _));

        // A number written another way, and quoted text that looks like JSON, are the values they were.
        var lengths = $"@id,@parent,@hash,length\n{CustomerName},{Customer},,120.0\n";
        Assert.Equal(1, (await ImportAsync(repo, "entity", "attributes", lengths)).Unchanged);
    }

    [Fact]
    public async Task Quoted_text_that_reads_as_json_round_trips_as_text()
    {
        await using var other = EditorRepo.Create(packs: false);
        var document = other.Store.Current ?? await other.Store.GetSnapshotAsync(Ct);
        var customer = document.GetDocument(Customer)!;
        var node = JsonNode.Parse(customer.Json.GetRawText())!.AsObject();
        node["description"] = "[1,2]";
        var saved = await other.Store.SaveAsync(Customer, Encoding.UTF8.GetBytes(node.ToJsonString()), customer.Hash, ChangeSource.Cli, Ct);
        Assert.Equal(SaveOutcome.Saved, saved.Outcome);
        var exported = await ExportAsync(other, "entity", fields: ["description"], ids: [Customer]);
        Assert.EndsWith(",\"[1,2]\"\n", exported, StringComparison.Ordinal);
        var again = await ImportAsync(other, "entity", null, exported);
        Assert.Equal((0, 1), (again.Changed, again.Unchanged));
    }

    [Fact]
    public async Task New_elements_take_an_empty_or_unused_id()
    {
        await using var repo = EditorRepo.Create(packs: false);
        Assert.Equal(26, Fresh.Length);
        var csv = $"@id,@hash,name,package,description\n,,Coupon,{Billing},A discount code.\n{Fresh},,Voucher,{Billing},\n";

        var preview = await ImportAsync(repo, "enum", null, csv);
        Assert.True(preview.Outcome == SaveOutcome.Saved, Failures(preview));
        Assert.Equal(2, preview.Added);
        Assert.Equal(["name", "package", "description"], preview.Rows[0].Paths);
        Assert.Null(preview.Rows[0].Id);
        Assert.Equal(2, preview.Preview!.Files.Count(f => f.Action == "created"));

        var applied = await ImportAsync(repo, "enum", null, csv, dryRun: false);
        Assert.True(applied.Outcome == SaveOutcome.Saved, Failures(applied));
        var coupon = applied.Rows[0].Id;
        Assert.NotNull(coupon);
        Assert.Equal("Coupon", repo.Store.Current!.Get<Element>(coupon)!.Name);
        Assert.Equal((Fresh, "Voucher"), (applied.Rows[1].Id, repo.Store.Current.Get<Element>(Fresh)!.Name));
    }

    [Fact]
    public async Task A_new_list_item_is_appended_to_its_parent()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var csv = $"@id,@parent,@hash,name,value,code\n,{InvoiceStatus},{Hash(repo, InvoiceStatus)},Refunded,4,R\n01J92P0V0DRVD6JADG95KRMK4W,{InvoiceStatus},,Voided,3,V\n";

        var applied = await ImportAsync(repo, "enum", "members", csv, dryRun: false);

        Assert.True(applied.Outcome == SaveOutcome.Saved, Failures(applied));
        Assert.Equal((1, 1), (applied.Added, applied.Changed));
        Assert.Equal(["name"], applied.Rows[1].Paths);
        var members = repo.Store.Current!.GetDocument(InvoiceStatus)!.Json.GetProperty("members");
        Assert.Equal(5, members.GetArrayLength());
        var refunded = members[4];
        Assert.Equal(("Refunded", 4, "R"), (refunded.GetProperty("name").GetString(), refunded.GetProperty("value").GetInt32(), refunded.GetProperty("code").GetString()));
        Assert.Equal(refunded.GetProperty("id").GetString(), applied.Rows[0].Id); // the minted id, reported on its row
        Assert.Equal("Voided", members[3].GetProperty("name").GetString());
        Assert.Equal(1, Assert.Single(applied.Result!.Items).Outcome == SaveOutcome.Saved ? 1 : 0);
    }

    [Fact]
    public async Task Stale_duplicate_and_misplaced_rows_are_refused_and_block_everything()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var files = repo.Files();
        var good = $"{Invoice},,Invoice,Changed text";
        var csv = string.Join('\n',
            "@id,@hash,name,description",
            good,
            $"{Customer},{new string('0', 64)},Customer,stale",
            $"{Invoice},,Invoice,twice",
            $"{InvoiceStatus},,InvoiceStatus,wrong kind",
            $"{CustomerName},,id,a sub-element",
            "not-an-id,,Thing,",
            "") + "\n";

        var result = await ImportAsync(repo, "entity", null, csv, dryRun: false);

        Assert.Equal(SaveOutcome.Conflict, result.Outcome);
        Assert.Equal((1, 5), (result.Changed, result.Refused));
        Assert.Equal(
            [(1, "changed", (string?)null), (2, "refused", "conflict"), (3, "refused", "duplicate"), (4, "refused", "invalid"), (5, "refused", "invalid"), (6, "refused", "invalid")],
            result.Rows.Select(r => (r.Row, r.Outcome, r.Code)));
        Assert.Null(result.Result);
        Assert.Null(result.Preview);
        Assert.Equal(files, repo.Files());

        var noConflict = await ImportAsync(repo, "entity", null, string.Join('\n', "@id,@hash,name", $"{InvoiceStatus},,InvoiceStatus") + "\n");
        Assert.Equal(SaveOutcome.Invalid, noConflict.Outcome);

        var orphan = await ImportAsync(repo, "entity", "attributes", $"@id,@parent,@hash,name\n,{Fresh},,x\n,,,y\n,{InvoiceStatus},,z\n");
        Assert.Equal(["not-found", "invalid", "invalid"], orphan.Rows.Select(r => r.Code));
    }

    [Theory]
    [InlineData(null, "@hash,name")]
    [InlineData("attributes", "@id,@hash,name")]
    [InlineData(null, "@id,id,name")]
    [InlineData(null, "@id,kind")]
    [InlineData(null, "@id,$schema")]
    [InlineData(null, "@id,key.attributes.x")]
    [InlineData(null, "@id,attributes")]
    [InlineData(null, "@id,name,name")]
    [InlineData(null, "@id,@parent,name")]
    [InlineData(null, "@id,@what")]
    [InlineData(null, "@id,code.id")]
    [InlineData(null, "@id,key..strategy")]
    [InlineData("bindingz", "@id,@parent")]
    public async Task Bad_headers_refuse_the_whole_import(string? list, string header)
    {
        await using var repo = EditorRepo.Create(packs: false);
        await Assert.ThrowsAsync<FormatException>(() => ImportAsync(repo, "entity", list, header + "\n"));
    }

    [Fact]
    public async Task Malformed_files_are_refused_as_a_whole()
    {
        await using var repo = EditorRepo.Create(packs: false);
        await Assert.ThrowsAsync<FormatException>(() => ImportAsync(repo, "entity", null, ""));
        await Assert.ThrowsAsync<FormatException>(() => ImportAsync(repo, "entity", null, "@id,name\n1,2,3\n"));
        await Assert.ThrowsAsync<FormatException>(() => ImportAsync(repo, "entity", null, "@id,name\n\"open\n"));
        await Assert.ThrowsAsync<FormatException>(() => ImportAsync(repo, "entity", null, "{\"columns\":[\"@id\"],\"rows\":[{\"@id\":\"x\",\"name\":\"y\"}]}", format: "json"));
        await Assert.ThrowsAsync<FormatException>(() => ImportAsync(repo, "entity", null, "{\"kind\":\"enum\",\"columns\":[\"@id\"],\"rows\":[]}", format: "json"));
        await Assert.ThrowsAsync<FormatException>(() => ImportAsync(repo, "entity", null, "[]", format: "json"));

        // A byte order mark, CRLF line ends, blank lines and rows of empty cells are read.
        var csv = "﻿@id,@hash,name\r\n\r\n" + Invoice + ",,Invoice\r\n,,\r\n";
        var read = await ImportAsync(repo, "entity", null, csv);
        Assert.Equal((SaveOutcome.Saved, 1, 0), (read.Outcome, read.Unchanged, read.Added));
    }

    [Fact]
    public async Task Json_rows_treat_a_missing_member_or_null_as_no_value()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var json = $$"""
            { "kind": "entity", "columns": ["@id", "@hash", "name", "description", "key.strategy"],
              "rows": [ { "@id": "{{Customer}}", "name": "Customer", "description": null, "key.strategy": "uuid-v7" } ] }
            """;
        var result = await ImportAsync(repo, "entity", null, json, format: "json");
        Assert.True(result.Outcome == SaveOutcome.Saved, Failures(result));
        Assert.Equal(["description"], Assert.Single(result.Rows).Paths);
    }

    [Fact]
    public async Task An_applied_import_equals_the_batch_it_builds()
    {
        await using var rows = EditorRepo.Create(packs: false);
        await using var batch = EditorRepo.Create(packs: false);
        var csv = $"@id,@parent,@hash,name,length\n{CustomerName},{Customer},,fullName,200\n";
        var imported = await ImportAsync(rows, "entity", "attributes", csv, dryRun: false);
        Assert.True(imported.Outcome == SaveOutcome.Saved, Failures(imported));

        var snapshot = await batch.Store.GetSnapshotAsync(Ct);
        var document = snapshot.GetDocument(Customer)!;
        var node = JsonNode.Parse(document.Json.GetRawText())!.AsObject();
        var attribute = node["attributes"]!.AsArray().Single(a => (string?)a!["id"] == CustomerName)!;
        attribute["name"] = "fullName";
        attribute["length"] = 200;
        var parsed = batch.Store.ParseBatch(Encoding.UTF8.GetBytes(
            $$"""{ "operations": [ { "op": "update", "id": "{{Customer}}", "expectedHash": "{{document.Hash}}", "element": {{node.ToJsonString()}} } ] }"""));
        var applied = await batch.Store.ApplyBatchAsync(parsed.Batch!, ChangeSource.Editor, Ct);
        Assert.Equal(SaveOutcome.Saved, applied.Outcome);

        Assert.Equal(batch.Files(), rows.Files());
        Assert.Equal(applied.Items.Select(i => (i.Id, i.Hash)), imported.Result!.Items.Select(i => (i.Id, i.Hash)));
    }

    [Fact]
    public async Task Reference_types_export_their_nested_fields_without_ids()
    {
        var repo = new TempRepo();
        Integration.E2ERepo.CopyTree(Fixtures.Path("models", "reference-data"), repo.RepoRoot);
        await using var store = new ModelStore(repo.Options);
        try
        {
            var service = new GenerationService(store, repo.Options);
            var csv = (await service.ExportRowsAsync(new RowSetQuery("reference-type"), "csv", Ct)).Content;
            var header = csv.Split('\n')[0].Split(',');
            Assert.Contains("code.length", header);
            Assert.Contains("label.length", header);
            Assert.DoesNotContain(header, h => h.EndsWith(".id", StringComparison.Ordinal) || h == "attributes");
            Assert.Equal(0, (await service.ImportRowsAsync(new RowImportRequest("reference-type", null, csv), ChangeSource.Editor, Ct)).Changed);

            var hash = (await store.GetSnapshotAsync(Ct)).GetDocument(UnitOfMeasure)!.Hash;
            var change = $"@id,@hash,label.length\n{UnitOfMeasure},{hash},80\n";
            var result = await service.ImportRowsAsync(new RowImportRequest("reference-type", null, change, DryRun: false), ChangeSource.Editor, Ct);
            Assert.True(result.Outcome == SaveOutcome.Saved, Failures(result));
            Assert.Equal(["label.length"], Assert.Single(result.Rows).Paths);
            var label = (await store.GetSnapshotAsync(Ct)).GetDocument(UnitOfMeasure)!.Json.GetProperty("label");
            Assert.Equal(("01JBQKFBF5KZNWJ47TAN9ZT24M", 80), (label.GetProperty("id").GetString(), label.GetProperty("length").GetInt32()));

            var attributes = (await service.ExportRowsAsync(new RowSetQuery("reference-type", "attributes"), "csv", Ct)).Content;
            Assert.StartsWith("@id,@parent,@hash,name,type,type.ref,", attributes, StringComparison.Ordinal);
            Assert.Equal(0, (await service.ImportRowsAsync(new RowImportRequest("reference-type", "attributes", attributes), ChangeSource.Editor, Ct)).Changed);
        }
        finally
        {
            repo.Dispose();
        }
    }

    [Fact]
    public void Seed_rows_files_keep_their_bytes()
    {
        // The cell rules moved into CsvCells; a seed's rows file is written and read as before.
        var columns = new[] { "code", "label", "amount", "flags", "note" };
        var rows = new[]
        {
            new SeedRow { Id = "01K6TSD0000000000000000021", Values = [Json("\"EUR\""), Json("\"Euro, common\""), Json("12.50"), Json("[1,\"a\"]"), Json("\"say \\\"hi\\\"\"")] },
            new SeedRow { Id = "01K6TSD0000000000000000022", Values = [Json("\"12\""), Json("\"\""), Json("true"), Json("{\"k\":\"é\"}"), Json("\"true\"")] },
            new SeedRow { Id = "01K6TSD0000000000000000023", Values = [Json("\"line\\nbreak\"")] },
        };
        var bytes = SeedCsv.Write(columns, rows);
        Assert.Equal(
            "@id,code,label,amount,flags,note\n"
            + "01K6TSD0000000000000000021,EUR,\"Euro, common\",12.50,\"[1,\"\"a\"\"]\",\"say \"\"hi\"\"\"\n"
            + "01K6TSD0000000000000000022,\"12\",\"\",true,\"{\"\"k\"\":\"\"é\"\"}\",\"true\"\n"
            + "01K6TSD0000000000000000023,\"line\nbreak\",,,,\n",
            Encoding.UTF8.GetString(bytes));
        Assert.False(bytes.AsSpan().StartsWith(Encoding.UTF8.Preamble));

        var read = SeedCsv.Read("﻿" + Encoding.UTF8.GetString(bytes).Replace("\n", "\r\n", StringComparison.Ordinal).Replace("line\r\nbreak", "line\nbreak", StringComparison.Ordinal), columns, out var problem);
        Assert.Null(problem);
        Assert.Equal(rows.Select(r => r.Id), read.Select(r => r.Id));
        Assert.All(rows.Zip(read), p => Assert.True(p.First.Values.Count == p.Second.Values.Count && p.First.Values.Zip(p.Second.Values).All(v => JsonElement.DeepEquals(v.First, v.Second))));
        Assert.Equal(bytes, SeedCsv.Write(columns, read));
    }

    [Fact]
    public async Task A_member_holding_null_reads_back_unchanged()
    {
        await using var repo = EditorRepo.Create(packs: false);
        EditJson(repo, ".maquettiste/model/entities/invoice.json", node => node["properties"]!["note"] = null);
        var csv = await ExportAsync(repo, "entity", ids: [Invoice]);
        Assert.Contains("properties.note", csv.Split('\n')[0].Split(','));

        var result = await ImportAsync(repo, "entity", null, csv);

        Assert.True(result.Outcome == SaveOutcome.Saved, Failures(result));
        Assert.Equal((0, 1), (result.Changed, result.Unchanged));
    }

    [Fact]
    public async Task An_unknown_id_with_a_hash_was_deleted_after_the_export()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var result = await ImportAsync(repo, "enum", null, $"@id,@hash,name,package\n{Fresh},{new string('a', 64)},Voucher,{Billing}\n");
        Assert.Equal(SaveOutcome.Invalid, result.Outcome);
        var row = Assert.Single(result.Rows);
        Assert.Equal(("refused", "not-found"), (row.Outcome, row.Code));

        var added = await ImportAsync(repo, "enum", null, $"@id,@hash,name,package\n{Fresh},,Voucher,{Billing}\n");
        Assert.Equal(1, added.Added);
    }

    [Fact]
    public async Task An_object_keyed_by_ids_is_one_column_and_dotted_names_are_left_out()
    {
        await using var repo = EditorRepo.Create(packs: false);
        EditJson(repo, ".maquettiste/model/entities/invoice.json", node =>
        {
            node["bindings"]![0]!["provenance"] = new JsonObject
            {
                ["columns"] = new JsonObject
                {
                    ["01J92P0V1VQAA9FW71PKYWWHKN"] = "12886f9d:8d6df7d5",
                    ["01J92P0V1T0J6RH4MY9H81NYB4.01M8EJPZN80NTY1M4QZCPKETNX"] = "c001011d:8da1c7b8",
                },
            };
            node["properties"]!["a.b"] = 1;
        });

        var bindings = await ExportAsync(repo, "entity", "bindings", ids: [Invoice]);
        var header = bindings.Split('\n')[0].Split(',');
        Assert.Contains("provenance.columns", header);
        Assert.DoesNotContain(header, h => h.StartsWith("provenance.columns.", StringComparison.Ordinal));
        Assert.Contains("01J92P0V1VQAA9FW71PKYWWHKN", bindings, StringComparison.Ordinal);
        Assert.Equal(0, (await ImportAsync(repo, "entity", "bindings", bindings)).Changed);

        var elements = await ExportAsync(repo, "entity", ids: [Invoice]);
        Assert.DoesNotContain(elements.Split('\n')[0].Split(','), h => h.StartsWith("properties.a", StringComparison.Ordinal));
        Assert.Equal(0, (await ImportAsync(repo, "entity", null, elements)).Changed);
    }

    [Fact]
    public async Task Blank_lines_and_rows_of_empty_cells_count_alike_in_row_numbers()
    {
        await using var repo = EditorRepo.Create(packs: false);
        foreach (var gap in new[] { "\n", ",,\n" })
        {
            var result = await ImportAsync(repo, "entity", null, $"@id,@hash,name\n{gap}{Invoice},,Bill\n");
            Assert.Equal(2, Assert.Single(result.Rows).Row);
        }
    }

    [Fact]
    public async Task Ids_start_with_a_digit_up_to_7_and_seeds_and_semicolons_are_refused_with_a_reason()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var high = await ImportAsync(repo, "enum", null, "@id,name\n81K9R0WS0000000000000000A1,Voucher\n");
        Assert.Equal("invalid", Assert.Single(high.Rows).Code);

        var seed = await Assert.ThrowsAsync<FormatException>(() => ImportAsync(repo, "seed", null, "@id\n"));
        Assert.Contains("own CSV", seed.Message, StringComparison.Ordinal);
        await Assert.ThrowsAsync<FormatException>(() => ExportAsync(repo, "seed"));

        var semicolons = await Assert.ThrowsAsync<FormatException>(() => ImportAsync(repo, "entity", null, $"@id;@hash;name\n{Invoice};;Bill\n"));
        Assert.Contains("semicolons", semicolons.Message, StringComparison.Ordinal);
    }

    private static async Task<List<JsonNode>> PagesAsync(EditorRepo repo, string kind, string? list, int? limit, IReadOnlyList<string>? fields = null)
    {
        var pages = new List<JsonNode>();
        string? cursor = null;
        do
        {
            var export = await repo.Service.ExportRowsAsync(new RowSetQuery(kind, list, fields, Cursor: cursor, Limit: limit), "json", Ct);
            var page = JsonNode.Parse(export.Content)!;
            Assert.Equal(export.Next, (string?)page["next"]);
            Assert.True(page.AsObject().ContainsKey("next"));
            Assert.Equal("next", page.AsObject().Last().Key); // written after rows
            pages.Add(page);
            cursor = export.Next;
        }
        while (cursor is not null);
        return pages;
    }

    [Fact]
    public async Task Paged_default_columns_are_kept_per_snapshot_and_follow_a_changed_model()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var before = await repo.Service.ExportRowsAsync(new RowSetQuery("entity", Limit: 1), "json", Ct);
        Assert.DoesNotContain("rationale", before.Columns);
        var second = await repo.Service.ExportRowsAsync(new RowSetQuery("entity", Cursor: before.Next, Limit: 1), "json", Ct);
        Assert.Equal(before.Columns, second.Columns);

        // A change makes a new snapshot: the next page's columns are worked out again and hold the new member.
        var applied = await ImportAsync(repo, "entity", null, $"@id,@hash,rationale\n{Invoice},{Hash(repo, Invoice)},Why it exists.\n", dryRun: false);
        Assert.True(applied.Outcome == SaveOutcome.Saved, Failures(applied));
        var after = await repo.Service.ExportRowsAsync(new RowSetQuery("entity", Cursor: second.Next, Limit: 1), "json", Ct);
        Assert.Contains("rationale", after.Columns);

        // Another filter is another entry: a domain with no entity has only the system columns.
        var none = await repo.Service.ExportRowsAsync(new RowSetQuery("entity", Filter: new ElementFilter(Package: "NoSuchDomain"), Limit: 1), "json", Ct);
        Assert.Equal(["@id", "@hash"], none.Columns);
    }

    [Fact]
    public async Task Paged_json_pages_concatenate_to_the_whole_export_with_the_same_columns()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var whole = JsonNode.Parse(await ExportAsync(repo, "entity", format: "json"))!;
        Assert.False(whole.AsObject().ContainsKey("next")); // an unpaged export is unchanged

        var pages = await PagesAsync(repo, "entity", null, 3);
        Assert.Equal([3, 3, 2], pages.Select(p => p["rows"]!.AsArray().Count));
        Assert.All(pages, p => Assert.Equal(whole["columns"]!.ToJsonString(), p["columns"]!.ToJsonString()));
        Assert.Null((string?)pages[^1]["next"]);
        Assert.Equal(whole["rows"]!.ToJsonString(), new JsonArray([.. pages.SelectMany(p => p["rows"]!.AsArray()).Select(r => r!.DeepClone())]).ToJsonString());

        // Columns come from the whole row set: one element's page still has every default column.
        var one = await repo.Service.ExportRowsAsync(new RowSetQuery("entity", Limit: 1), "json", Ct);
        Assert.Equal(whole["columns"]!.AsArray().Select(c => (string)c!), one.Columns);
        Assert.Equal(1, one.Rows);
        var rest = await repo.Service.ExportRowsAsync(new RowSetQuery("entity", Cursor: one.Next), "json", Ct);
        Assert.Equal((7, (string?)null), (rest.Rows, rest.Next)); // only a cursor: pages of 100

        // List rows page by element: a page holds every item of its elements.
        var wholeItems = JsonNode.Parse(await ExportAsync(repo, "entity", "attributes", "json"))!;
        var itemPages = await PagesAsync(repo, "entity", "attributes", 2);
        Assert.Equal(4, itemPages.Count);
        Assert.All(itemPages, p => Assert.True(p["rows"]!.AsArray().Select(r => (string)r!["@parent"]!).Distinct().Count() <= 2));
        Assert.Contains(itemPages, p => p["rows"]!.AsArray().Count > 2);
        Assert.All(itemPages, p => Assert.Equal(wholeItems["columns"]!.ToJsonString(), p["columns"]!.ToJsonString()));
        Assert.Equal(wholeItems["rows"]!.ToJsonString(), new JsonArray([.. itemPages.SelectMany(p => p["rows"]!.AsArray()).Select(r => r!.DeepClone())]).ToJsonString());

        var named = await PagesAsync(repo, "entity", null, 5, ["name"]);
        Assert.All(named, p => Assert.Equal("""["@id","@hash","name"]""", p["columns"]!.ToJsonString()));

        var csv = await Assert.ThrowsAsync<FormatException>(() => repo.Service.ExportRowsAsync(new RowSetQuery("entity", Limit: 2), "csv", Ct));
        Assert.Equal("Paging (limit, cursor) needs format=json; a CSV export is whole.", csv.Message);
        await Assert.ThrowsAsync<FormatException>(() => repo.Service.ExportRowsAsync(new RowSetQuery("entity", Cursor: one.Next), "csv", Ct));
        await Assert.ThrowsAsync<FormatException>(() => repo.Service.ExportRowsAsync(new RowSetQuery("entity", Cursor: "not-a-cursor"), "json", Ct));
        await Assert.ThrowsAsync<FormatException>(() => repo.Service.ExportRowsAsync(new RowSetQuery("entity", Limit: 0), "json", Ct));
        await Assert.ThrowsAsync<FormatException>(() => repo.Service.ExportRowsAsync(new RowSetQuery("entity", Limit: 1001), "json", Ct));
    }

    private static Task<RowImportResult> ImportSetsAsync(EditorRepo repo, bool dryRun, params RowImportSet[] sets) =>
        repo.Service.ImportRowsAsync(sets, dryRun, ChangeSource.Editor, Ct);

    [Fact]
    public async Task Sets_change_an_element_and_its_list_items_in_one_batch()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var hash = Hash(repo, Customer);
        var elements = $"@id,@hash,description\n{Customer},{hash},Someone we invoice.\n";
        var attributes = $"@id,@parent,@hash,name,type,length\n{CustomerName},{Customer},{hash},name,string,200\n,{Customer},{hash},nickname,string,40\n";
        var files = repo.Files();

        var preview = await ImportSetsAsync(repo, true, new RowImportSet("entity", null, elements), new RowImportSet("entity", "attributes", attributes));

        Assert.True(preview.Outcome == SaveOutcome.Saved, Failures(preview));
        Assert.Equal((1, 2, 0, 0), (preview.Added, preview.Changed, preview.Unchanged, preview.Refused));
        Assert.Equal([(0, 1, "changed"), (1, 1, "changed"), (1, 2, "added")], preview.Rows.Select(r => (r.Set!.Value, r.Row, r.Outcome)));
        var file = Assert.Single(preview.Preview!.Files); // one update for the entity, both changes in it
        Assert.Contains("+  \"description\": \"Someone we invoice.\",", file.Diff, StringComparison.Ordinal);
        Assert.Contains("\"length\": 200", file.Diff, StringComparison.Ordinal);
        Assert.Contains("nickname", file.Diff, StringComparison.Ordinal);
        Assert.Single(preview.Preview.Items);
        Assert.Equal(files, repo.Files());
        Assert.StartsWith("{\"set\":0,\"row\":1,", JsonSerializer.Serialize(preview.Rows[0], JsonSerializerOptions.Web), StringComparison.Ordinal);

        var single = await ImportAsync(repo, "entity", null, elements);
        Assert.Null(single.Rows[0].Set);
        Assert.DoesNotContain("\"set\"", JsonSerializer.Serialize(single, JsonSerializerOptions.Web), StringComparison.Ordinal);

        var applied = await ImportSetsAsync(repo, false, new RowImportSet("entity", null, elements), new RowImportSet("entity", "attributes", attributes));
        Assert.True(applied.Outcome == SaveOutcome.Saved, Failures(applied));
        Assert.Single(applied.Result!.Items);
        var customer = repo.Store.Current!.GetDocument(Customer)!.Json;
        Assert.Equal("Someone we invoice.", customer.GetProperty("description").GetString());
        var nickname = customer.GetProperty("attributes").EnumerateArray().Single(a => a.GetProperty("name").GetString() == "nickname");
        Assert.Equal(nickname.GetProperty("id").GetString(), applied.Rows[2].Id); // the minted id, reported on its row
        Assert.Equal(200, customer.GetProperty("attributes").EnumerateArray().Single(a => a.GetProperty("id").GetString() == CustomerName).GetProperty("length").GetInt32());
    }

    [Fact]
    public async Task Later_sets_see_earlier_changes_but_list_rows_need_an_element_that_exists_before()
    {
        await using var repo = EditorRepo.Create(packs: false);
        var hash = Hash(repo, Customer);

        // The same element in two sets: applied in order, one update with the final document; both rows keep the hash from before.
        var twice = await ImportSetsAsync(repo, true,
            new RowImportSet("entity", null, $"@id,@hash,description\n{Customer},{hash},First.\n"),
            new RowImportSet("entity", null, $"@id,@hash,description\n{Customer},{hash},Second.\n"));
        Assert.True(twice.Outcome == SaveOutcome.Saved, Failures(twice));
        Assert.Equal(2, twice.Changed);
        var diff = Assert.Single(twice.Preview!.Files).Diff;
        Assert.Contains("Second.", diff, StringComparison.Ordinal);
        Assert.DoesNotContain("First.", diff, StringComparison.Ordinal);

        // A later set restoring the value changes it against the working copy; nothing is left to run.
        var restored = await ImportSetsAsync(repo, true,
            new RowImportSet("entity", null, $"@id,@hash,description\n{Customer},{hash},First.\n"),
            new RowImportSet("entity", null, $"@id,@hash,description\n{Customer},{hash},Someone we bill.\n"));
        Assert.Equal((SaveOutcome.Saved, 2), (restored.Outcome, restored.Changed));
        Assert.Null(restored.Preview);

        // A list row cannot fill an element an earlier set adds.
        var orphan = await ImportSetsAsync(repo, true,
            new RowImportSet("enum", null, $"@id,@hash,name,package\n{Fresh},,Voucher,{Billing}\n"),
            new RowImportSet("enum", "members", $"@id,@parent,@hash,name,value\n,{Fresh},,Paper,1\n"));
        Assert.Equal((SaveOutcome.Invalid, 1, 1), (orphan.Outcome, orphan.Added, orphan.Refused));
        var refused = orphan.Rows.Single(r => r.Outcome == "refused");
        Assert.Equal((1, 1, "not-found"), (refused.Set!.Value, refused.Row, refused.Code));
        Assert.Contains("earlier set adds it", refused.Message, StringComparison.Ordinal);
        Assert.Null(orphan.Preview);

        // An id one set adds cannot be added again by another; a duplicate within a set is refused as before.
        var again = await ImportSetsAsync(repo, true,
            new RowImportSet("enum", null, $"@id,@hash,name,package\n{Fresh},,Voucher,{Billing}\n"),
            new RowImportSet("enum", null, $"@id,@hash,name,package\n{Fresh},,Coupon,{Billing}\n"));
        Assert.Equal("duplicate", again.Rows.Single(r => r.Outcome == "refused").Code);

        // A stale hash in any set refuses the whole import as a conflict.
        var stale = await ImportSetsAsync(repo, false,
            new RowImportSet("entity", null, $"@id,@hash,description\n{Customer},{hash},Fine.\n"),
            new RowImportSet("entity", "attributes", $"@id,@parent,@hash,length\n{CustomerName},{Customer},{new string('0', 64)},200\n"));
        Assert.Equal(SaveOutcome.Conflict, stale.Outcome);
        Assert.Equal(hash, Hash(repo, Customer));

        var header = await Assert.ThrowsAsync<FormatException>(() => ImportSetsAsync(repo, true,
            new RowImportSet("entity", null, "@id,name\n"), new RowImportSet("entity", "attributes", "@id,name\n")));
        Assert.StartsWith("sets[1]: ", header.Message, StringComparison.Ordinal);
        await Assert.ThrowsAsync<FormatException>(() => ImportSetsAsync(repo, true));
        await Assert.ThrowsAsync<FormatException>(() => ImportSetsAsync(repo, true, [.. Enumerable.Repeat(new RowImportSet("entity", null, "@id\n"), 101)]));
    }

    [Fact]
    public void Sets_read_from_json_take_csv_content_or_a_json_row_set()
    {
        var sets = ModelRows.ReadSets(Json($$"""
            [ { "kind": "entity", "content": "@id\n" },
              { "kind": "entity", "list": "attributes", "columns": ["@id", "@parent"], "rows": [] } ]
            """));
        Assert.Equal([("entity", null, "csv"), ("entity", "attributes", "json")], sets.Select(s => (s.Kind, s.List, s.Format)));
        Assert.Contains("\"columns\"", sets[1].Content, StringComparison.Ordinal);
        Assert.Throws<FormatException>(() => ModelRows.ReadSets(Json("[]")));
        Assert.Throws<FormatException>(() => ModelRows.ReadSets(Json("{}")));
        Assert.Contains("sets[0]", Assert.Throws<FormatException>(() => ModelRows.ReadSets(Json("""[ { "kind": "entity" } ]"""))).Message, StringComparison.Ordinal);
        Assert.Throws<FormatException>(() => ModelRows.ReadSets(Json("""[ 1 ]""")));
        Assert.Throws<FormatException>(() => ModelRows.ReadSets(Json("""[ { "kind": "entity", "list": 3, "content": "@id\n" } ]""")));
    }

    private static void EditJson(EditorRepo repo, string path, Action<JsonObject> change)
    {
        var node = JsonNode.Parse(File.ReadAllText(repo.Repo.PathOf(path)))!.AsObject();
        change(node);
        File.WriteAllText(repo.Repo.PathOf(path), node.ToJsonString(new JsonSerializerOptions { WriteIndented = true }) + "\n");
    }

    private static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement.Clone();
}
