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

    private static void EditJson(EditorRepo repo, string path, Action<JsonObject> change)
    {
        var node = JsonNode.Parse(File.ReadAllText(repo.Repo.PathOf(path)))!.AsObject();
        change(node);
        File.WriteAllText(repo.Repo.PathOf(path), node.ToJsonString(new JsonSerializerOptions { WriteIndented = true }) + "\n");
    }

    private static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement.Clone();
}
