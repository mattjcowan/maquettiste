using System.Globalization;
using System.Text;
using System.Text.Json;
using Maquettiste.Engine;
using Maquettiste.Engine.Diagnostics;
using Maquettiste.Mcp;

namespace Maquettiste.Cli.Commands;

/// <summary>
/// One projection of a batch's answers (next-phase-1-design.md section 5.1), shared by the MCP tool <c>apply_batch</c> and
/// <c>maquettiste model apply</c>: the batch document a request or file holds, the dry-run answer without the files' full texts, and
/// the text lines the CLI prints. An apply answers the <see cref="BatchResult"/> itself, which carries <c>ids</c> and <c>facts</c>.
/// </summary>
internal static class BatchOutput
{
    /// <summary>The batch document a request or file holds (<see cref="BatchAnswers.Document"/>).</summary>
    /// <param name="json">The JSON text.</param>
    /// <returns>The UTF-8 bytes of the batch document.</returns>
    public static byte[] Document(string json) => BatchAnswers.Document(json);

    /// <summary>
    /// The text of a saved apply: a usage line per reference-type refactor (<see cref="UsageLines"/>), a line per written or deleted path
    /// (<c>written &lt;path&gt;</c>, <c>deleted &lt;path&gt;</c>), then <c>name  id</c> per name the batch resolved and placeholder it
    /// declared.
    /// </summary>
    /// <param name="result">The saved result.</param>
    /// <param name="before">The model before the batch, where a deleted element's path and a refactored type's name are read.</param>
    /// <param name="batch">The batch as parsed, whose refactors get a usage line.</param>
    /// <returns>The text, each line ending with a line feed.</returns>
    public static string AppliedText(BatchResult result, Engine.Model.ModelSnapshot before, ModelBatch batch)
    {
        ArgumentNullException.ThrowIfNull(result);
        ArgumentNullException.ThrowIfNull(before);
        ArgumentNullException.ThrowIfNull(batch);
        var text = new StringBuilder();
        foreach (var line in UsageLines(batch, result.Items, result.Ids, before))
            text.Append(line).Append('\n');
        foreach (var change in result.Changes?.Changed ?? [])
            text.Append("written ").Append(change.Path).Append('\n');
        foreach (var id in result.Changes?.Deleted ?? [])
            text.Append("deleted ").Append(before.GetDocument(id)?.Path ?? id).Append('\n');
        Names(text, result.Ids);
        return text.ToString();
    }

    /// <summary>
    /// The text of a dry run that would save: a usage line per reference-type refactor (<see cref="UsageLines"/>), each file's unified
    /// diff, then <c>name  id</c> per name, then a <c>+ </c> line per diagnostic the change would add and a <c>- </c> line per diagnostic
    /// it would remove, then the impact's lines (<see cref="ImpactLines"/>).
    /// </summary>
    /// <param name="preview">The dry run.</param>
    /// <param name="before">The model before the batch, where a refactored type's name is read.</param>
    /// <param name="batch">The batch as parsed, whose refactors get a usage line.</param>
    /// <returns>The text, each line ending with a line feed.</returns>
    public static string PreviewText(BatchPreview preview, Engine.Model.ModelSnapshot before, ModelBatch batch)
    {
        ArgumentNullException.ThrowIfNull(preview);
        ArgumentNullException.ThrowIfNull(before);
        ArgumentNullException.ThrowIfNull(batch);
        var text = new StringBuilder();
        foreach (var line in UsageLines(batch, preview.Items, preview.Ids, before))
            text.Append(line).Append('\n');
        foreach (var file in preview.Files)
        {
            if (file.Diff is { Length: > 0 } diff)
                text.Append(diff).Append(diff.EndsWith('\n') ? "" : "\n");
            else
                text.Append(file.Action).Append(' ').Append(file.Path).Append('\n');
        }

        Names(text, preview.Ids);
        foreach (var d in preview.DiagnosticsAdded)
            text.Append("+ ").Append(DiagnosticOutput.Line(d)).Append('\n');
        foreach (var d in preview.DiagnosticsRemoved)
            text.Append("- ").Append(DiagnosticOutput.Line(d)).Append('\n');
        if (preview.Impact is { } impact)
        {
            foreach (var line in ImpactLines(impact))
                text.Append(line).Append('\n');
        }

        return text.ToString();
    }

    /// <summary>
    /// The impact of a dry run as text (next-phase-2-design.md section 6.1): <c>referrer &lt;kind&gt; &lt;name or id&gt; &lt;pointer&gt; -&gt;
    /// &lt;target&gt; (&lt;change&gt;)</c> per referrer, <c>database &lt;name&gt;</c> per database reached, then per pack
    /// <c>&lt;pack&gt;: &lt;n&gt; units</c> and <c>  &lt;change&gt; &lt;key&gt; &lt;outputs&gt;</c> per unit, or a line that says the pack has no
    /// unit states or does not load. A capped list ends with how many more there are.
    /// </summary>
    /// <param name="impact">The impact.</param>
    /// <returns>The lines.</returns>
    public static IEnumerable<string> ImpactLines(BatchImpact impact)
    {
        ArgumentNullException.ThrowIfNull(impact);
        foreach (var r in impact.Referrers)
            yield return $"referrer {r.FromKind} {r.FromName ?? r.Reference.FromElementId} {r.Reference.JsonPointer} -> {r.Target} ({r.Change})";
        if (impact.ReferrersTotal > impact.Referrers.Count)
            yield return string.Create(CultureInfo.InvariantCulture, $"... {impact.ReferrersTotal - impact.Referrers.Count} more referrers");
        foreach (var d in impact.Databases)
            yield return "database " + d.Name;
        foreach (var pack in impact.Packs ?? [])
        {
            switch (pack.State)
            {
                case "none":
                    yield return pack.Pack + ": no unit states; generate once to list generated files";
                    continue;
                case "invalid":
                    yield return pack.Pack + ": the pack does not load; validate it to see why";
                    continue;
            }

            yield return string.Create(CultureInfo.InvariantCulture, $"{pack.Pack}: {pack.UnitsTotal} {(pack.UnitsTotal == 1 ? "unit" : "units")}");
            foreach (var unit in pack.Units)
            {
                var outputs = unit.Outputs.Count > 0 ? " " + string.Join(' ', unit.Outputs) : unit.Filtered ? " (where not evaluated)" : "";
                yield return "  " + unit.Change + " " + unit.Key + outputs;
            }

            if (pack.UnitsTotal > pack.Units.Count)
                yield return string.Create(CultureInfo.InvariantCulture, $"  ... {pack.UnitsTotal - pack.Units.Count} more units");
        }
    }

    /// <summary>
    /// One line per reference-type refactor of a batch (next-phase-2-design.md section 3.5), from the usage on the item of the type it
    /// names: <c>&lt;op&gt; &lt;type&gt;: &lt;n&gt; uses, &lt;m&gt; rows moved, &lt;k&gt; rows removed, &lt;t&gt; translations removed</c>.
    /// </summary>
    /// <param name="batch">The batch as parsed (its ids may be names, which <paramref name="ids"/> resolves).</param>
    /// <param name="items">The items of the answer.</param>
    /// <param name="ids">The names the batch resolved.</param>
    /// <param name="before">The model before the batch, where the type's name is read.</param>
    /// <returns>The lines, in operation order.</returns>
    public static IEnumerable<string> UsageLines(ModelBatch batch, IReadOnlyList<SaveResult> items, BatchIds ids, Engine.Model.ModelSnapshot before)
    {
        ArgumentNullException.ThrowIfNull(batch);
        ArgumentNullException.ThrowIfNull(items);
        ArgumentNullException.ThrowIfNull(ids);
        ArgumentNullException.ThrowIfNull(before);
        foreach (var o in batch.Operations)
        {
            if (o.Op is not (BatchOp.RenameCode or BatchOp.RetireCode or BatchOp.MergeReferenceTypes or BatchOp.RenameReferenceType) || o.Id is null)
                continue;
            var id = ids.Names.GetValueOrDefault(o.Id) ?? o.Id;
            if (items.FirstOrDefault(i => i.Id == id && i.Usage is not null)?.Usage is not { } usage)
                continue;
            var name = before.Get<Engine.Model.ReferenceType>(id)?.Name ?? id;
            yield return string.Create(CultureInfo.InvariantCulture,
                $"{JsonSerializer.Serialize(o.Op, Engine.Model.EngineJson.Options).Trim('"')} {name}: {Count(usage.UseCount, "use")}, {Count(usage.RowsMoved, "row")} moved, {Count(usage.RowsRemoved, "row")} removed, {Count(usage.TranslationsRemoved, "translation")} removed");
        }

        static string Count(int n, string noun) => string.Create(CultureInfo.InvariantCulture, $"{n} {noun}{(n == 1 ? "" : "s")}");
    }

    /// <summary>
    /// The lines that say why a batch was not saved: each failed operation's diagnostics (<see cref="DiagnosticOutput.Line"/>), or its
    /// outcome when it has none, with the referrers of a refused delete.
    /// </summary>
    /// <param name="items">The result per operation.</param>
    /// <returns>The lines.</returns>
    public static IEnumerable<string> FailureLines(IReadOnlyList<SaveResult> items)
    {
        ArgumentNullException.ThrowIfNull(items);
        for (var i = 0; i < items.Count; i++)
        {
            var item = items[i];
            if (item.Outcome == SaveOutcome.Saved && item.Diagnostics.Count == 0)
                continue;
            var operation = string.Create(CultureInfo.InvariantCulture, $"operation {i}{(item.Id is null ? "" : " (" + item.Id + ")")}");
            var errors = item.Diagnostics.Where(d => d.Severity == DiagnosticSeverity.Error).ToList();
            foreach (var d in errors)
                yield return DiagnosticOutput.Line(d);
            if (errors.Count > 0)
                continue;
            yield return item.Outcome switch
            {
                SaveOutcome.Conflict => $"{operation}: the file changed since it was read (its hash is now {item.Hash}); read it again.",
                SaveOutcome.Referenced => $"{operation}: other elements reference it ({string.Join(", ", item.Referrers.Select(r => r.FromElementId).Distinct(StringComparer.Ordinal).Take(10))}); pass a resolution.",
                SaveOutcome.NotFound => $"{operation}: no such element.",
                SaveOutcome.Saved => $"{operation}: no error of its own.",
                _ => $"{operation}: invalid.",
            };
        }
    }

    /// <summary>The CLI exit code of a batch outcome: saved 0, conflict 3, anything else 1.</summary>
    /// <param name="outcome">The outcome.</param>
    /// <returns>The exit code.</returns>
    public static int ExitCode(SaveOutcome outcome) => outcome switch
    {
        SaveOutcome.Saved => Program.ExitCodes.Success,
        SaveOutcome.Conflict => Program.ExitCodes.Conflicts,
        _ => Program.ExitCodes.Invalid,
    };

    private static void Names(StringBuilder text, BatchIds ids)
    {
        foreach (var (name, id) in ids.Names)
            text.Append(name).Append("  ").Append(id).Append('\n');
    }
}
