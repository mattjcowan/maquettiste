using System.Globalization;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using Maquettiste.Engine;

namespace Maquettiste.Cli.Commands;

/// <summary>
/// <c>maquettiste model export|export-rows|import-rows|stats|delete|materialize|apply|calculated|diff</c>: the whole model, or a filtered part of it, as data for another system. <c>export</c> writes the
/// canonical documents as one JSON array or as one JSON value per line (with <c>--resolved</c>, the resolved model's flat records as one
/// object with the contract version, the schema's file name and <c>items</c>, or a header line then one record per line);
/// <c>stats</c> counts the kinds present, per package with <c>--by package</c>. Both take <c>--kind</c>, where <c>custom</c> means every custom
/// element and <c>custom:&lt;type&gt;</c> one custom kind (next-phase-2-design.md section 4.2). Both read the same pages the editor API and the MCP
/// server serve (<c>GET /api/model/elements</c>, <c>/api/model/resolved</c>, <c>/api/model/kinds</c>). <c>delete</c> deletes one element
/// with a resolution, or with <c>--dry-run</c> prints what the delete would do (<c>GET /api/model/elements/{id}/delete-plan</c>).
/// <c>apply</c> applies a batch file all or nothing, by name or by id, as the MCP tool <c>apply_batch</c> does (next-phase-1-design.md
/// section 5.1). <c>calculated</c> prints the calculated values of the elements given, evaluated for them only, as the MCP tool
/// <c>get_calculated</c> answers (next-phase-2-design.md section 5.5). <c>diff</c> prints the review form of a comparison of two models
/// (section 6.2), as the MCP tool <c>compare_snapshots</c> answers with <c>format</c> <c>markdown</c>.
/// </summary>
internal static class ModelCommand
{
    /// <summary>The options of the JSON written: the API's names, every property written, text not escaped.</summary>
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>Runs <c>model &lt;verb&gt;</c>.</summary>
    /// <param name="context">The global context.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The exit code.</returns>
    public static async Task<int> RunAsync(GlobalContext context, CancellationToken ct)
    {
        var line = context.Line;
        var verb = line.Positionals.Count > 1 ? line.Positionals[1] : throw new UsageException("'model' needs a verb: export, export-rows, import-rows, stats, delete, materialize, apply, calculated or diff.");
        switch (verb)
        {
            case "export-rows":
                line.Expect("model export-rows", 2, "--kind", "--list", "--fields", "--format", "--out", "--package", "--tag", "--category", "--stereotype", "--query", "--ids",
                    "--nested");
                if (line.Value("--kind") is null)
                    throw new UsageException("'model export-rows' needs --kind <kind>.");
                line.Choice("--format", "csv", "csv", "json");
                break;
            case "import-rows":
                line.Expect("model import-rows", 3, "--kind", "--list", "--apply", "--format");
                if (line.Value("--kind") is null)
                    throw new UsageException("'model import-rows' needs --kind <kind> and the rows file.");
                line.Choice("--format", "text", "text", "json");
                break;
            case "export":
                line.Expect("model export", 2, "--format", "--out", "--kind", "--package", "--tag", "--category", "--stereotype", "--query", "--ids", "--fields",
                    "--resolved", "--scope", "--database");
                break;
            case "stats":
                line.Expect("model stats", 2, "--format", "--by", "--kind");
                break;
            case "delete":
                line.Expect("model delete", 3, "--resolution", "--dry-run", "--format");
                break;
            case "apply":
                line.Expect("model apply", 3, "--dry-run", "--format");
                break;
            case "diff":
                if (line.Positionals.Count is < 3 or > 4)
                    throw new UsageException("'model diff' takes <a> and, optionally, <b>: working, a model snapshot id or a folder (default working).");
                line.Expect("model diff", line.Positionals.Count, "--format", "--element");
                line.Choice("--format", "text", "text", "json", "markdown");
                break;
            case "calculated":
                line.Expect("model calculated", 2, "--element", "--name", "--format");
                if (line.Values("--element").Count == 0)
                    throw new UsageException("'model calculated' needs at least one --element <id>.");
                break;
            case "materialize":
                var what = line.Positionals.Count > 2 ? line.Positionals[2] : throw new UsageException("'model materialize' needs tables, entities, attributes or columns.");
                if (what is not ("tables" or "entities" or "attributes" or "columns"))
                    throw new UsageException($"Unknown materialize direction '{what}': use tables, entities, attributes or columns.");
                if (line.Positionals.Count < 4)
                    throw new UsageException(what == "entities" ? "'model materialize entities' needs at least one table or view." : $"'model materialize {what}' needs at least one entity.");
                line.Expect("model materialize " + what, line.Positionals.Count, what switch
                {
                    "tables" => ["--database", "--schema", "--hierarchy", "--list-storage", "--dry-run", "--format"],
                    "attributes" => ["--database", "--column", "--dry-run", "--format"],
                    "columns" => ["--database", "--attribute", "--dry-run", "--format"],
                    _ => ["--database", "--package", "--dry-run", "--format"],
                });
                break;
            default:
                throw new UsageException($"Unknown model verb '{verb}': use export, export-rows, import-rows, stats, delete, materialize, apply, calculated or diff.");
        }

        if (await ProjectGuard.RepoAsync(context).ConfigureAwait(false) is not { } repo)
            return Program.ExitCodes.Invalid;
        var options = context.EngineOptions(repo);
        var store = new ModelStore(options);
        await using (store.ConfigureAwait(false))
        {
            var snapshot = await store.GetSnapshotAsync(ct).ConfigureAwait(false);
            if (verb == "delete")
                return await DeleteAsync(context, store, snapshot, ct).ConfigureAwait(false);
            if (verb == "apply")
                return await ApplyAsync(context, store, options, snapshot, ct).ConfigureAwait(false);
            if (verb == "materialize")
                return await MaterializeAsync(context, store, snapshot, ct).ConfigureAwait(false);
            if (verb == "stats")
                return await StatsAsync(context, snapshot, ct).ConfigureAwait(false);
            if (verb == "calculated")
                return await CalculatedAsync(context, store, options, ct).ConfigureAwait(false);
            if (verb == "diff")
                return await DiffAsync(context, store, ct).ConfigureAwait(false);
            if (verb == "export-rows")
                return await ExportRowsAsync(context, new GenerationService(store, options), ct).ConfigureAwait(false);
            if (verb == "import-rows")
                return await ImportRowsAsync(context, new GenerationService(store, options), snapshot, ct).ConfigureAwait(false);
            var ndjson = line.Choice("--format", "json", "json", "ndjson") == "ndjson";
            if (line.Has("--resolved"))
            {
                foreach (var option in new[] { "--kind", "--package", "--tag", "--category", "--stereotype", "--query", "--ids", "--fields" })
                {
                    if (line.Has(option))
                        throw new UsageException($"{option} does not apply to --resolved; use --scope and --database.");
                }

                return await ExportResolvedAsync(context, store, options, ndjson, ct).ConfigureAwait(false);
            }

            if (line.Has("--scope") || line.Has("--database"))
                throw new UsageException("--scope and --database apply to --resolved only.");
            return await ExportDocumentsAsync(context, snapshot, ndjson, ct).ConfigureAwait(false);
        }
    }

    private static async Task<int> ExportDocumentsAsync(GlobalContext context, Engine.Model.ModelSnapshot snapshot, bool ndjson, CancellationToken ct)
    {
        var line = context.Line;
        var filter = new ElementFilter(line.Value("--kind"), line.Value("--package"), line.Value("--tag"), line.Value("--category"), line.Value("--stereotype"), line.Value("--query"));
        var ids = ModelPages.SplitList(line.Value("--ids"));
        var fields = ModelPages.SplitList(line.Value("--fields"));
        var values = new List<string>();
        string? cursor = null;
        ElementPage page;
        do
        {
            ct.ThrowIfCancellationRequested();
            page = ModelPages.ReadElements(snapshot, ids, filter, fields, cursor, ModelPages.MaxLimit);
            values.AddRange(page.Items.Select(i => JsonSerializer.Serialize(i.Json, Options)));
            cursor = page.Next;
        }
        while (cursor is not null);

        foreach (var id in page.Missing)
            await context.Error.WriteLineAsync($"maquettiste: no element has the id {id}.").ConfigureAwait(false);
        await CliFiles.EmitAsync(context, Join(values, ndjson), ct).ConfigureAwait(false);
        context.Info(string.Create(CultureInfo.InvariantCulture, $"Exported {values.Count} {(values.Count == 1 ? "document" : "documents")}."));
        return page.Missing.Count > 0 ? Program.ExitCodes.Invalid : Program.ExitCodes.Success;
    }

    /// <summary>
    /// <c>model export-rows --kind K [--list L]</c>: the row set as CSV (the default) or JSON, to stdout or <c>--out</c>, as the MCP tool
    /// <c>export_rows</c> answers (docs/engineering/rows-design.md).
    /// </summary>
    private static async Task<int> ExportRowsAsync(GlobalContext context, GenerationService generation, CancellationToken ct)
    {
        var line = context.Line;
        var filter = new ElementFilter(null, line.Value("--package"), line.Value("--tag"), line.Value("--category"), line.Value("--stereotype"), line.Value("--query"));
        RowExport rows;
        try
        {
            rows = await generation.ExportRowsAsync(new RowSetQuery(line.Value("--kind")!, line.Value("--list"), ModelPages.SplitList(line.Value("--fields")), filter,
                ModelPages.SplitList(line.Value("--ids")), Nested: line.Has("--nested")), line.Choice("--format", "csv", "csv", "json"), ct).ConfigureAwait(false);
        }
        catch (FormatException ex)
        {
            throw new UsageException(ex.Message);
        }

        await CliFiles.EmitAsync(context, rows.Content, ct).ConfigureAwait(false);
        context.Info(string.Create(CultureInfo.InvariantCulture, $"Exported {rows.Rows} {(rows.Rows == 1 ? "row" : "rows")} with {rows.Columns.Count} columns."));
        return Program.ExitCodes.Success;
    }

    /// <summary>
    /// <c>model import-rows --kind K [--list L] FILE [--apply]</c>: compares the rows with the model and previews the batch (the default) or
    /// applies it, as the MCP tool <c>import_rows</c> does. A file whose text starts with <c>{</c> is the JSON form, else CSV. Text on stdout:
    /// a line per added, changed or refused row, then the preview's diffs, diagnostics and impact (<see cref="BatchOutput.PreviewText"/>) or
    /// the paths written; <c>--format json</c> prints the answer. Exit 0 when previewed or applied, 3 when a row is stale or a file changed,
    /// 1 for anything else.
    /// </summary>
    private static async Task<int> ImportRowsAsync(GlobalContext context, GenerationService generation, Engine.Model.ModelSnapshot snapshot, CancellationToken ct)
    {
        var line = context.Line;
        var json = line.Choice("--format", "text", "text", "json") == "json";
        var apply = line.Has("--apply");
        var file = line.Positionals[2];
        if (await CliFiles.ReadAsync(context, file, ct).ConfigureAwait(false) is not { } text)
            return Program.ExitCodes.Invalid;
        RowImportResult result;
        try
        {
            var format = text.TrimStart().StartsWith('{') ? "json" : "csv";
            result = await generation.ImportRowsAsync(new RowImportRequest(line.Value("--kind")!, line.Value("--list"), text, format, !apply), ChangeSource.Cli, ct).ConfigureAwait(false);
        }
        catch (FormatException ex)
        {
            await context.Error.WriteLineAsync($"maquettiste: {file}: {ex.Message} Nothing was written.").ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }

        if (json)
        {
            await context.Out.WriteLineAsync(JsonSerializer.Serialize(result, Options)).ConfigureAwait(false);
        }
        else
        {
            var output = new StringBuilder();
            foreach (var row in result.Rows)
            {
                output.Append(string.Create(CultureInfo.InvariantCulture, $"row {row.Row}  {row.Outcome}  {row.Name ?? row.Id ?? "(new)"}"));
                output.Append(row.Outcome == "refused" ? $"  {row.Code}: {row.Message}" : row.Paths.Count > 0 ? "  " + string.Join(", ", row.Paths) : "").Append('\n');
            }

            if (result.Preview is { Outcome: SaveOutcome.Saved } preview)
                output.Append(BatchOutput.PreviewText(preview, snapshot, new ModelBatch([])));
            else if (result.Result is { Outcome: SaveOutcome.Saved } applied)
                output.Append(BatchOutput.AppliedText(applied, snapshot, new ModelBatch([])));
            await context.Out.WriteAsync(output.ToString()).ConfigureAwait(false);
        }

        await context.Out.FlushAsync(ct).ConfigureAwait(false);
        var counts = string.Create(CultureInfo.InvariantCulture, $"{result.Added} added, {result.Changed} changed, {result.Unchanged} unchanged, {result.Refused} refused");
        if (result.Outcome == SaveOutcome.Saved)
        {
            context.Info(apply ? $"Applied: {counts}." : $"Preview: {counts}; nothing was written. Pass --apply to write it.");
            return Program.ExitCodes.Success;
        }

        foreach (var failure in BatchOutput.FailureLines(result.Preview?.Items ?? result.Result?.Items ?? []))
            await context.Error.WriteLineAsync(failure).ConfigureAwait(false);
        await context.Error.WriteLineAsync(result.Refused > 0
            ? $"maquettiste: nothing was written: {counts}; fix or remove the refused rows (a stale row needs a new export)."
            : $"maquettiste: nothing was written: {counts}; the change is not valid.").ConfigureAwait(false);
        return BatchOutput.ExitCode(result.Outcome);
    }

    private static async Task<int> ExportResolvedAsync(GlobalContext context, ModelStore store, EngineOptions options, bool ndjson, CancellationToken ct)
    {
        var line = context.Line;
        var scope = line.Value("--scope") ?? "all";
        if (!ResolvedRecords.ScopeNames.Contains(scope, StringComparer.Ordinal))
            throw new UsageException($"The option --scope must be one of {string.Join(", ", ResolvedRecords.ScopeNames)}; got '{scope}'.");
        var database = line.Value("--database");
        if (database is not null)
        {
            var index = await store.GetIndexAsync(ct).ConfigureAwait(false);
            var matches = index.Where(s => s.Kind == "database" && (s.Id == database || string.Equals(s.Name, database, StringComparison.OrdinalIgnoreCase))).ToList();
            if (matches.Count != 1)
                throw new UsageException(matches.Count == 0 ? $"no database has the id or name '{database}'." : $"'{database}' names {matches.Count} databases; pass one id.");
            database = matches[0].Id;
        }

        var generation = new GenerationService(store, options);
        var values = new List<string>();
        string? cursor = null;
        do
        {
            var page = await generation.GetResolvedAsync(new ResolvedQuery(scope, database, cursor, ModelPages.MaxLimit), ct).ConfigureAwait(false);
            // A model with errors returns no records and its errors; the failures of calculated values come with records.
            if (page.Items.Count == 0 && page.Diagnostics.Count > 0)
            {
                foreach (var d in page.Diagnostics)
                    await context.Error.WriteLineAsync(DiagnosticOutput.Line(d)).ConfigureAwait(false);
                await context.Error.WriteLineAsync("maquettiste: the model has errors, so it cannot be resolved; fix them (maquettiste validate) and export again.").ConfigureAwait(false);
                return Program.ExitCodes.Invalid;
            }

            values.AddRange(page.Items.Select(i => JsonSerializer.Serialize(i, Options)));
            cursor = page.Next;
        }
        while (cursor is not null);

        await CliFiles.EmitAsync(context, Resolved(values, ndjson), ct).ConfigureAwait(false);
        context.Info(string.Create(CultureInfo.InvariantCulture, $"Exported {values.Count} resolved {(values.Count == 1 ? "record" : "records")} ({scope}), contract {ResolvedContract.Version}."));
        return Program.ExitCodes.Success;
    }

    private static async Task<int> DeleteAsync(GlobalContext context, ModelStore store, Engine.Model.ModelSnapshot snapshot, CancellationToken ct)
    {
        var line = context.Line;
        var json = line.Choice("--format", "text", "text", "json") == "json";
        var dryRun = line.Has("--dry-run");
        var resolution = line.Choice("--resolution", "refuse", "refuse", "remove-references", "delete-dependents") switch
        {
            "remove-references" => DeleteResolution.RemoveReferences,
            "delete-dependents" => DeleteResolution.DeleteDependents,
            _ => DeleteResolution.Refuse,
        };
        var wanted = line.Positionals[2];
        var matches = snapshot.Summaries().Where(s => s.Id == wanted).ToList();
        if (matches.Count == 0)
            matches = [.. snapshot.Summaries().Where(s => string.Equals(s.Name, wanted, StringComparison.OrdinalIgnoreCase))];
        if (matches.Count != 1)
        {
            await context.Error.WriteLineAsync(matches.Count == 0
                ? $"maquettiste: no element has the id or name '{wanted}'."
                : $"maquettiste: '{wanted}' names {matches.Count} elements ({string.Join(", ", matches.Select(m => m.Kind + " " + m.Id))}); pass one id.").ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }

        var target = matches[0];
        var plan = await store.GetDeletePlanAsync([target.Id], resolution, ct).ConfigureAwait(false);
        SaveResult? result = null;
        if (!dryRun)
            result = await store.DeleteAsync(target.Id, target.Hash, resolution, ChangeSource.Cli, ct).ConfigureAwait(false);

        if (json)
        {
            var body = dryRun ? JsonSerializer.Serialize(plan, Options) : JsonSerializer.Serialize(new { plan, result }, Options);
            await context.Out.WriteLineAsync(body).ConfigureAwait(false);
        }
        else
        {
            await context.Out.WriteAsync(PlanText(plan, $"{target.Kind} {target.Name}", dryRun)).ConfigureAwait(false);
            if (result is not null && result.Outcome != SaveOutcome.Saved)
            {
                foreach (var d in result.Diagnostics)
                    await context.Error.WriteLineAsync(DiagnosticOutput.Line(d)).ConfigureAwait(false);
            }
        }

        await context.Out.FlushAsync(ct).ConfigureAwait(false);
        var outcome = result?.Outcome ?? plan.Outcome;
        if (result is null)
            return outcome == SaveOutcome.Saved ? Program.ExitCodes.Success : Program.ExitCodes.Invalid;
        if (outcome == SaveOutcome.Saved)
        {
            // The migration facts the delete recorded are new files of the same change: counted apart from the elements it changed.
            var facts = result.Facts ?? [];
            var recorded = facts.Select(f => f.Id).ToHashSet(StringComparer.Ordinal);
            var changed = result.Changes?.Changed.Count(c => !recorded.Contains(c.Id)) ?? 0;
            var pending = facts.Count(f => f.State == "pending");
            var factText = facts.Count == 0 ? "" : string.Create(CultureInfo.InvariantCulture,
                $"; recorded {facts.Count} migration {(facts.Count == 1 ? "fact" : "facts")}{(pending > 0 ? " (" + pending.ToString(CultureInfo.InvariantCulture) + " pending: maquettiste validate names what each needs)" : "")}");
            context.Info(string.Create(CultureInfo.InvariantCulture,
                $"Deleted {result.Changes?.Deleted.Count ?? 0} {(result.Changes?.Deleted.Count == 1 ? "element" : "elements")} and changed {changed}{factText}."));
            return Program.ExitCodes.Success;
        }

        await context.Error.WriteLineAsync(outcome switch
        {
            SaveOutcome.Referenced => "maquettiste: nothing was deleted: other elements reference it. Pass --resolution remove-references or delete-dependents (--dry-run shows what each does).",
            SaveOutcome.Conflict => "maquettiste: nothing was deleted: the file changed while the command ran; run it again.",
            _ => "maquettiste: nothing was deleted.",
        }).ConfigureAwait(false);
        return outcome == SaveOutcome.Conflict ? Program.ExitCodes.Conflicts : Program.ExitCodes.Invalid;
    }

    /// <summary>
    /// <c>model apply &lt;batch.json&gt;</c>: reads <c>{ "operations": [...] }</c> or the bare array, then applies it all or nothing, or with
    /// <c>--dry-run</c> previews it. Text on stdout: a usage line per reference-type refactor, the written and deleted paths (with
    /// <c>--dry-run</c>, the diffs), the names and
    /// placeholders with their ids, and with <c>--dry-run</c> a <c>+ </c> or <c>- </c> line per diagnostic the change adds or removes and
    /// the impact's lines (<see cref="BatchOutput.ImpactLines"/>);
    /// <c>--format json</c> prints the <c>apply_batch</c> answer. Exit 0 when saved, 3 on a conflict, 1 for anything else.
    /// </summary>
    private static async Task<int> ApplyAsync(GlobalContext context, ModelStore store, EngineOptions options, Engine.Model.ModelSnapshot snapshot,
        CancellationToken ct)
    {
        var line = context.Line;
        var json = line.Choice("--format", "text", "text", "json") == "json";
        var dryRun = line.Has("--dry-run");
        var file = line.Positionals[2];
        if (await CliFiles.ReadAsync(context, file, ct).ConfigureAwait(false) is not { } text)
            return Program.ExitCodes.Invalid;

        var parsed = store.ParseBatch(BatchOutput.Document(text));
        if (parsed.Batch is null)
        {
            if (json)
                await context.Out.WriteLineAsync(JsonSerializer.Serialize(new { outcome = SaveOutcome.Invalid, diagnostics = parsed.Diagnostics }, Options)).ConfigureAwait(false);
            foreach (var d in parsed.Diagnostics)
                await context.Error.WriteLineAsync(DiagnosticOutput.Line(d)).ConfigureAwait(false);
            await context.Error.WriteLineAsync($"maquettiste: {file} is not a valid batch; nothing was written.").ConfigureAwait(false);
            return Program.ExitCodes.Invalid;
        }

        SaveOutcome outcome;
        IReadOnlyList<SaveResult> items;
        if (dryRun)
        {
            // Through the generation service, so the impact lists the generated files per pack (next-phase-2-design.md section 6.1).
            var preview = await new GenerationService(store, options).PreviewBatchAsync(parsed.Batch, ct).ConfigureAwait(false);
            (outcome, items) = (preview.Outcome, preview.Items);
            await context.Out.WriteAsync(json ? JsonSerializer.Serialize(Maquettiste.Mcp.BatchAnswers.Preview(preview), Options) + "\n"
                : outcome == SaveOutcome.Saved ? BatchOutput.PreviewText(preview, snapshot, parsed.Batch) : "").ConfigureAwait(false);
            if (outcome == SaveOutcome.Saved)
            {
                context.Info(string.Create(CultureInfo.InvariantCulture,
                    $"Dry run: {preview.Files.Count} {(preview.Files.Count == 1 ? "file" : "files")} would change, {preview.Ids.Minted.Count} {(preview.Ids.Minted.Count == 1 ? "id" : "ids")} would be minted (new ones on apply), {preview.DiagnosticsAdded.Count} {(preview.DiagnosticsAdded.Count == 1 ? "diagnostic" : "diagnostics")} added and {preview.DiagnosticsRemoved.Count} removed; nothing was written."));
            }
        }
        else
        {
            var result = await store.ApplyBatchAsync(parsed.Batch, ChangeSource.Cli, ct).ConfigureAwait(false);
            (outcome, items) = (result.Outcome, result.Items);
            await context.Out.WriteAsync(json ? JsonSerializer.Serialize(result, Options) + "\n"
                : outcome == SaveOutcome.Saved ? BatchOutput.AppliedText(result, snapshot, parsed.Batch) : "").ConfigureAwait(false);
            if (outcome == SaveOutcome.Saved)
            {
                var facts = result.Facts ?? [];
                var pending = facts.Count(f => f.State == "pending");
                var factText = facts.Count == 0 ? "" : string.Create(CultureInfo.InvariantCulture,
                    $"; recorded {facts.Count} migration {(facts.Count == 1 ? "fact" : "facts")}{(pending > 0 ? " (" + pending.ToString(CultureInfo.InvariantCulture) + " pending: maquettiste validate names what each needs)" : "")}");
                context.Info(string.Create(CultureInfo.InvariantCulture,
                    $"Applied {parsed.Batch.Operations.Count} {(parsed.Batch.Operations.Count == 1 ? "operation" : "operations")}: {result.Changes?.Changed.Count ?? 0} written, {result.Changes?.Deleted.Count ?? 0} deleted, {result.Ids.Minted.Count} {(result.Ids.Minted.Count == 1 ? "id" : "ids")} minted{factText}."));
            }
        }

        await context.Out.FlushAsync(ct).ConfigureAwait(false);
        if (outcome == SaveOutcome.Saved)
            return Program.ExitCodes.Success;
        foreach (var failure in BatchOutput.FailureLines(items))
            await context.Error.WriteLineAsync(failure).ConfigureAwait(false);
        await context.Error.WriteLineAsync(outcome switch
        {
            SaveOutcome.Conflict => "maquettiste: nothing was written: a file changed since it was read; read it again and update expectedHash.",
            SaveOutcome.Referenced => "maquettiste: nothing was written: other elements reference an element the batch deletes; give the delete a resolution (remove-references or delete-dependents).",
            SaveOutcome.NotFound => "maquettiste: nothing was written: an element the batch names does not exist.",
            _ => "maquettiste: nothing was written: the batch is not valid.",
        }).ConfigureAwait(false);
        return BatchOutput.ExitCode(outcome);
    }

    /// <summary>
    /// <c>model materialize tables|entities|attributes|columns</c> (erratum E43): resolves the names given (ids or names) and plans the operation; with
    /// <c>--dry-run</c> prints the plan, else applies it as the batch operation, all or nothing.
    /// </summary>
    private static async Task<int> MaterializeAsync(GlobalContext context, ModelStore store, Engine.Model.ModelSnapshot snapshot, CancellationToken ct)
    {
        var line = context.Line;
        var tables = line.Positionals[2] == "tables";
        var attributes = line.Positionals[2] == "attributes";
        var newColumns = line.Positionals[2] == "columns";
        var json = line.Choice("--format", "text", "text", "json") == "json";
        var database = One(snapshot, "database", line.Value("--database") ?? throw new UsageException("--database is required."), null);
        var ids = new List<string>();
        foreach (var name in line.Positionals.Skip(3))
            ids.Add(tables || attributes || newColumns ? One(snapshot, "entity", name, null) : One(snapshot, "table or view", name, database));
        string? schema = null;
        if (tables && line.Value("--schema") is { } schemaName)
        {
            var db = snapshot.Get<Engine.Model.Database>(database)!;
            schema = db.Schemas.FirstOrDefault(s => s.Id == schemaName || string.Equals(s.Name, schemaName, StringComparison.OrdinalIgnoreCase))?.Id
                ?? throw new UsageException($"database '{db.Name}' has no schema '{schemaName}'.");
        }

        string? package = null;
        if (!tables && !attributes && !newColumns)
            package = One(snapshot, "package", line.Value("--package") ?? throw new UsageException("--package is required."), null);
        IReadOnlyList<string>? columns = attributes && line.Values("--column") is { Count: > 0 } named ? named : null;
        IReadOnlyList<string>? refs = null;
        if (newColumns && line.Values("--attribute") is { Count: > 0 } wanted)
        {
            if (ids.Count > 1)
                throw new UsageException("--attribute names the attributes of one entity.");
            refs = [.. wanted.Select(w => AttributeOf(snapshot, ids[0], w))];
        }

        var operationName = tables ? "materialize-tables" : attributes ? "materialize-attributes" : newColumns ? "materialize-columns" : "materialize-entities";
        var hierarchy = tables ? Choices(line.Values("--hierarchy"), key => One(snapshot, "entity", key, null)) : null;
        var listStorage = tables ? Choices(line.Values("--list-storage"), key => ListAttribute(snapshot, key)) : null;
        var request = new MaterializeRequest(operationName, database, ids, schema, package, columns, refs) { Hierarchy = hierarchy, ListStorage = listStorage };
        var plan = await store.PlanMaterializeAsync(request, ct).ConfigureAwait(false);
        BatchResult? result = null;
        if (!line.Has("--dry-run") && plan.Valid)
        {
            var op = tables ? BatchOp.MaterializeTables : attributes ? BatchOp.MaterializeAttributes : newColumns ? BatchOp.MaterializeColumns : BatchOp.MaterializeEntities;
            var byEntity = op != BatchOp.MaterializeEntities;
            var operation = new BatchOperation(op, null, null, null, Schema: schema, Database: database, Entities: byEntity ? ids : null, Tables: byEntity ? null : ids,
                Package: package, Columns: columns, Attributes: refs, Hierarchy: hierarchy, ListStorage: listStorage);
            result = await store.ApplyBatchAsync(new ModelBatch([operation]), ChangeSource.Cli, ct).ConfigureAwait(false);
        }

        if (json)
        {
            var body = result is null ? JsonSerializer.Serialize(plan, Options) : JsonSerializer.Serialize(new { plan, result }, Options);
            await context.Out.WriteLineAsync(body).ConfigureAwait(false);
        }
        else
        {
            await context.Out.WriteAsync(MaterializeText(plan, result is null)).ConfigureAwait(false);
            foreach (var d in (result?.Items.SelectMany(i => i.Diagnostics) ?? plan.Diagnostics).Where(d => d.Severity == Engine.Diagnostics.DiagnosticSeverity.Error))
                await context.Error.WriteLineAsync(DiagnosticOutput.Line(d)).ConfigureAwait(false);
        }

        await context.Out.FlushAsync(ct).ConfigureAwait(false);
        if (result is null)
            return plan.Valid ? Program.ExitCodes.Success : Program.ExitCodes.Invalid;
        if (result.Outcome == SaveOutcome.Saved)
        {
            context.Info(string.Create(CultureInfo.InvariantCulture,
                $"Materialized: {result.Changes?.Changed.Count ?? 0} changed or created, {result.Changes?.Deleted.Count ?? 0} deleted."));
            return Program.ExitCodes.Success;
        }

        await context.Error.WriteLineAsync("maquettiste: nothing was written.").ConfigureAwait(false);
        return result.Outcome == SaveOutcome.Conflict ? Program.ExitCodes.Conflicts : Program.ExitCodes.Invalid;
    }

    /// <summary>The id of an attribute of the entity or one of its bases that an id or name names; a usage error otherwise.</summary>
    private static string AttributeOf(Engine.Model.ModelSnapshot snapshot, string entityId, string wanted)
    {
        for (var entity = snapshot.Get<Engine.Model.Entity>(entityId); entity is not null; entity = entity.Base is null ? null : snapshot.Get<Engine.Model.Entity>(entity.Base))
        {
            if (entity.Attributes.FirstOrDefault(a => a.Id == wanted || string.Equals(a.Name, wanted, StringComparison.Ordinal)) is { } attribute)
                return attribute.Id;
        }

        throw new UsageException($"The entity has no attribute '{wanted}'.");
    }

    /// <summary>The one element of a kind an id or name names (a table or view: of the database); a usage error otherwise.</summary>
    internal static string One(Engine.Model.ModelSnapshot snapshot, string kind, string wanted, string? database)
    {
        bool Fits(Engine.Model.Element e) => kind switch
        {
            "table or view" => (e is Engine.Model.Table t && t.Database == database) || (e is Engine.Model.View v && v.Database == database),
            _ => e.KindName == kind,
        };
        var byId = snapshot.Get<Engine.Model.Element>(wanted);
        if (byId is not null && Fits(byId))
            return byId.Id;
        var matches = snapshot.Documents.Select(d => d.Element).Where(e => Fits(e) && string.Equals(e.Name, wanted, StringComparison.OrdinalIgnoreCase)).ToList();
        return matches.Count == 1 ? matches[0].Id
            : throw new UsageException(matches.Count == 0 ? $"no {kind} has the id or name '{wanted}'." : $"'{wanted}' names {matches.Count} elements of kind {kind}; pass one id.");
    }

    /// <summary>
    /// The choices of <c>--hierarchy</c> or <c>--list-storage</c>: a bare value for every hierarchy or list (kept under <c>*</c>), or
    /// <c>name=value</c> for one, the name resolved by <paramref name="resolve"/>; <see langword="null"/> when none is given.
    /// </summary>
    private static Dictionary<string, string>? Choices(IReadOnlyList<string> values, Func<string, string> resolve)
    {
        if (values.Count == 0)
            return null;
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var value in values)
        {
            var equals = value.LastIndexOf('=');
            if (equals < 0)
                map["*"] = value;
            else
                map[resolve(value[..equals])] = value[(equals + 1)..];
        }

        return map;
    }

    /// <summary>A list attribute named as <c>Entity.attribute</c> (or an attribute id).</summary>
    private static string ListAttribute(Engine.Model.ModelSnapshot snapshot, string name)
    {
        var dot = name.LastIndexOf('.');
        if (dot < 0)
            return name;
        var entity = One(snapshot, "entity", name[..dot], null);
        return AttributeOf(snapshot, entity, name[(dot + 1)..]);
    }

    /// <summary>A materialize plan as lines: what is created, changed and deleted, the notes, and what blocks it.</summary>
    internal static string MaterializeText(MaterializePlan plan, bool dryRun)
    {
        var text = new StringBuilder();
        text.Append(plan.Operation).Append(plan.Valid ? (dryRun ? " would:\n" : ":\n") : " cannot go ahead:\n");
        foreach (var c in plan.Creates)
            text.Append(CultureInfo.InvariantCulture, $"  create {c.Kind} {c.Name} ({c.Because})\n");
        foreach (var c in plan.Updates)
            text.Append(CultureInfo.InvariantCulture, $"  change {c.Kind} {c.Name} ({c.Because})\n");
        foreach (var c in plan.Deletes)
            text.Append(CultureInfo.InvariantCulture, $"  delete {c.Kind} {c.Name} ({c.Because})\n");
        foreach (var note in plan.Notes)
            text.Append("  note: ").Append(note).Append('\n');
        foreach (var d in plan.Diagnostics.Where(d => d.Severity != Engine.Diagnostics.DiagnosticSeverity.Error))
            text.Append("  ").Append(d.Rule).Append(": ").Append(d.Message).Append('\n');
        return text.ToString();
    }

    /// <summary>The plan as lines: what is deleted, removed and cleared, the settings entries, warnings, and what blocks it.</summary>
    private static string PlanText(DeletePlan plan, string what, bool dryRun)
    {
        var text = new StringBuilder();
        var resolution = plan.Resolution switch
        {
            DeleteResolution.RemoveReferences => "remove-references",
            DeleteResolution.DeleteDependents => "delete-dependents",
            _ => "refuse",
        };
        text.Append(dryRun ? "Deleting " : "Delete ").Append(what).Append(" (").Append(resolution).Append(')')
            .Append(plan.Outcome == SaveOutcome.Saved ? (dryRun ? " would:\n" : ":\n") : " cannot go ahead:\n");
        text.Append("  delete ").Append(what).Append('\n');
        foreach (var d in plan.Deletes)
            text.Append(CultureInfo.InvariantCulture, $"  delete {d.Kind} {d.Name} ({d.Because})\n");
        foreach (var r in plan.Removes)
            text.Append(CultureInfo.InvariantCulture, $"  remove {r.What} from {r.Kind} {r.Name} ({r.Because})\n");
        foreach (var c in plan.Clears)
            text.Append(CultureInfo.InvariantCulture, $"  clear {c.Field} of {c.Kind} {c.Name} ({c.Because})\n");
        foreach (var s in plan.Settings)
            text.Append(CultureInfo.InvariantCulture, $"  remove {s.What} from maquettiste.json ({s.Pointer})\n");
        foreach (var w in plan.Warnings)
            text.Append("  warning: ").Append(w.Message).Append('\n');
        foreach (var r in plan.Refused)
            text.Append(CultureInfo.InvariantCulture, $"  cannot resolve: {(r.Kind is null ? "" : r.Kind + " " + r.Name + ": ")}{r.Why}\n");
        return text.ToString();
    }

    /// <summary>
    /// <c>model calculated</c>: the calculated values of the elements given (<c>--element</c>, repeatable; <c>--name</c> keeps only those
    /// names), one line per object and value in ordinal order, or the answer as JSON. Exit 1 when a value failed or the model has errors.
    /// </summary>
    private static async Task<int> CalculatedAsync(GlobalContext context, ModelStore store, EngineOptions options, CancellationToken ct)
    {
        var line = context.Line;
        var json = line.Choice("--format", "text", "text", "json") == "json";
        var ids = line.Values("--element");
        if (ids.Count > GenerationService.MaxCalculatedIds)
            throw new UsageException($"'model calculated' takes at most {GenerationService.MaxCalculatedIds} --element options; {ids.Count} were given.");
        var names = line.Values("--name");
        var answer = await new GenerationService(store, options)
            .GetCalculatedAsync(new CalculatedValueQuery(ids, names.Count == 0 ? null : names), ct).ConfigureAwait(false);
        var failed = answer.Diagnostics.Any(d => d.Severity == Engine.Diagnostics.DiagnosticSeverity.Error);
        if (json)
        {
            await CliFiles.EmitAsync(context, JsonSerializer.Serialize(answer, Options) + "\n", ct).ConfigureAwait(false);
            return failed ? Program.ExitCodes.Invalid : Program.ExitCodes.Success;
        }

        var lines = new List<string>();
        foreach (var item in answer.Items)
        {
            var site = item.Holder is null ? item.Id : item.Holder + "/" + item.Id;
            var label = item.Name is { Length: > 0 } name ? $"{item.Kind} {name} {site}" : $"{item.Kind} {site}";
            lines.AddRange(item.Calculated.Select(v => $"{label} {v.Key} = {JsonSerializer.Serialize(v.Value, Options)}"));
        }

        lines.Sort(StringComparer.Ordinal);
        var text = new StringBuilder();
        foreach (var value in lines)
            text.Append(value).Append('\n');
        await CliFiles.EmitAsync(context, text.ToString(), ct).ConfigureAwait(false);
        foreach (var d in answer.Diagnostics)
            await context.Error.WriteLineAsync(DiagnosticOutput.Line(d)).ConfigureAwait(false);
        foreach (var id in answer.Missing)
            await context.Error.WriteLineAsync($"maquettiste: nothing has the id '{id}'.").ConfigureAwait(false);
        return failed ? Program.ExitCodes.Invalid : Program.ExitCodes.Success;
    }

    /// <summary>
    /// <c>model diff &lt;a&gt; [&lt;b&gt;]</c> (next-phase-2-design.md section 6.2): the review form of a comparison of two models, each
    /// <c>working</c>, a model snapshot id or a folder, grouped by package with each changed element's field changes, every page joined;
    /// with <c>--element</c> one element's field changes. Exit 4 when a side resolves to nothing, is not a project or is newer.
    /// </summary>
    private static async Task<int> DiffAsync(GlobalContext context, ModelStore store, CancellationToken ct)
    {
        var line = context.Line;
        var from = line.Positionals[2];
        var to = line.Positionals.Count > 3 ? line.Positionals[3] : SnapshotLibrary.Working;
        var format = line.Choice("--format", "text", "text", "json", "markdown");
        var library = new SnapshotLibrary(store);
        var options = new SnapshotCompareOptions
        {
            ByPackage = true, FieldChanges = true, AllowFolders = true, CurrentDirectory = context.Environment.CurrentDirectory,
        };
        try
        {
            if (line.Value("--element") is { } id)
            {
                if (await library.CompareElementAsync(from, to, id, options, ct).ConfigureAwait(false) is not { } diff)
                {
                    await context.Error.WriteLineAsync($"maquettiste: neither side has the element '{id}'.").ConfigureAwait(false);
                    return Program.ExitCodes.Invalid;
                }

                await CliFiles.EmitAsync(context, format switch
                {
                    "json" => JsonSerializer.Serialize(diff, CliJson.Options) + "\n",
                    "markdown" => ModelDiffFormat.Markdown(diff),
                    _ => ModelDiffFormat.Text(diff),
                }, ct).ConfigureAwait(false);
                return Program.ExitCodes.Success;
            }

            var first = (await library.CompareAsync(from, to, 0, SnapshotLibrary.MaxCompareLimit, options, ct).ConfigureAwait(false))!;
            var elements = new List<SnapshotElementChange>(first.Elements);
            for (var next = first.Next; next is { } offset;)
            {
                var page = (await library.CompareAsync(from, to, offset, SnapshotLibrary.MaxCompareLimit, options, ct).ConfigureAwait(false))!;
                elements.AddRange(page.Elements);
                next = page.Next;
            }

            var comparison = first with { Elements = elements, Next = null };
            await CliFiles.EmitAsync(context, format switch
            {
                "json" => JsonSerializer.Serialize(comparison, CliJson.Options) + "\n",
                "markdown" => ModelDiffFormat.Markdown(comparison),
                _ => ModelDiffFormat.Text(comparison),
            }, ct).ConfigureAwait(false);
            return Program.ExitCodes.Success;
        }
        catch (ArgumentException ex)
        {
            throw new UsageException(ex.Message);
        }
    }

    private static async Task<int> StatsAsync(GlobalContext context, Engine.Model.ModelSnapshot snapshot, CancellationToken ct)
    {
        var line = context.Line;
        var byPackage = line.Choice("--by", "kind", "kind", "package") == "package";
        var json = line.Choice("--format", "text", "text", "json") == "json";
        var kind = line.Value("--kind");
        var rows = string.IsNullOrEmpty(kind) ? snapshot.Summaries() : [.. snapshot.Summaries().Where(s => ModelPages.MatchesKind(s, kind))];
        var result = ModelPages.Kinds(rows, byPackage);
        var text = new StringBuilder();
        if (json)
        {
            text.Append(JsonSerializer.Serialize(result, Options)).Append('\n');
        }
        else
        {
            Counts(text, "", result.Kinds);
            text.Append(CultureInfo.InvariantCulture, $"{"total",-24} {result.Total,7}\n");
            foreach (var package in result.Packages ?? [])
            {
                text.Append('\n').Append(package.Name ?? "(no package)");
                if (package.Package is not null)
                    text.Append(" (").Append(package.Package).Append(')');
                text.Append(CultureInfo.InvariantCulture, $": {package.Count}\n");
                Counts(text, "  ", package.Kinds);
            }
        }

        await context.Out.WriteAsync(text.ToString()).ConfigureAwait(false);
        await context.Out.FlushAsync(ct).ConfigureAwait(false);
        return Program.ExitCodes.Success;
    }

    private static void Counts(StringBuilder text, string indent, IReadOnlyList<KindCount> kinds)
    {
        foreach (var kind in kinds)
            text.Append(indent).Append(CultureInfo.InvariantCulture, $"{kind.Kind,-24} {kind.Count,7}\n");
    }

    /// <summary>
    /// The resolved export (resolved-model.json, <c>exportFile</c> and <c>exportHeader</c>): JSON is one object with the contract
    /// version, the schema's file name and the records; NDJSON is a first line with the version and the schema, then one record per line.
    /// </summary>
    private static string Resolved(List<string> values, bool ndjson)
    {
        var contract = JsonSerializer.Serialize(ResolvedContract.Version, Options);
        var schema = JsonSerializer.Serialize(ResolvedContract.SchemaFile, Options);
        if (ndjson)
            return $"{{\"contract\":{contract},\"schema\":{schema}}}\n" + Join(values, ndjson: true);
        var items = values.Count == 0 ? "[]" : "[\n    " + string.Join(",\n    ", values) + "\n  ]";
        return $"{{\n  \"contract\": {contract},\n  \"schema\": {schema},\n  \"items\": {items}\n}}\n";
    }

    /// <summary>A JSON array with one value per line, or one value per line (NDJSON); either ends with a line feed.</summary>
    private static string Join(List<string> values, bool ndjson)
    {
        if (ndjson)
            return values.Count == 0 ? "" : string.Join('\n', values) + "\n";
        return values.Count == 0 ? "[]\n" : "[\n" + string.Join(",\n", values) + "\n]\n";
    }
}
