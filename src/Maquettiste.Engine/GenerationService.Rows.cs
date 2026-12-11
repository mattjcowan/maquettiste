namespace Maquettiste.Engine;

/// <summary>Row sets (docs/engineering/rows-design.md): export the model's elements as rows and import edited rows as one batch.</summary>
public sealed partial class GenerationService
{
    /// <summary>
    /// The row set of a query, as CSV or JSON text (section 2-4): the elements of a kind, or the items of one of its lists, narrowed by
    /// the element-page filters, in their order (kind, name, id; items in list order).
    /// </summary>
    /// <param name="query">What the row set holds.</param>
    /// <param name="format"><c>csv</c> or <c>json</c>.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The text, the row count and the columns.</returns>
    /// <exception cref="FormatException">An unknown kind or list, a bad field path or format.</exception>
    public async Task<RowExport> ExportRowsAsync(RowSetQuery query, string format, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(query);
        var snapshot = await _store.GetSnapshotAsync(ct).ConfigureAwait(false);
        return ModelRows.Export(snapshot, _services.Schemas, query, format);
    }

    /// <summary>
    /// Imports a row set (section 5): compares each row with the model, then runs every change as one batch, previewed (the default,
    /// with the impact's packs, as <see cref="PreviewBatchAsync"/>) or applied all or nothing (<see cref="ModelStore.ApplyBatchAsync"/>).
    /// A refused row means no batch runs. Rows never delete elements or items.
    /// </summary>
    /// <param name="request">The import.</param>
    /// <param name="source">Who makes the change.</param>
    /// <param name="ct">Cancellation.</param>
    /// <returns>The counts, the added, changed and refused rows, and the batch's preview or result.</returns>
    /// <exception cref="FormatException">The file or its header is refused as a whole (an unknown kind or list, a missing @id or
    /// @parent column, a column that cannot be one, a malformed file).</exception>
    public async Task<RowImportResult> ImportRowsAsync(RowImportRequest request, ChangeSource source, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(request);
        var snapshot = await _store.GetSnapshotAsync(ct).ConfigureAwait(false);
        var plan = ModelRows.PlanImport(snapshot, _services.Schemas, request);
        if (plan.Batch is not { } batch)
            return plan.Result;
        if (request.DryRun)
        {
            var preview = await PreviewBatchAsync(batch, ct).ConfigureAwait(false);
            var files = preview.Files.Select(f => new BatchPreviewFile(f.Path, f.Action, f.Id, f.Kind, f.Name, f.BeforeHash, null, null) { Diff = f.Diff }).ToList();
            return plan.Result with { Outcome = preview.Outcome, Preview = preview with { Files = files } };
        }

        var result = await _store.ApplyBatchAsync(batch, source, ct).ConfigureAwait(false);
        var rows = plan.Result.Rows.ToList();
        if (result.Outcome == SaveOutcome.Saved)
        {
            // The ids the apply minted for new elements and items, reported on their rows.
            var minted = new Dictionary<(int, string), string>();
            foreach (var m in result.Ids.Minted)
                minted.TryAdd((m.Operation, m.Pointer), m.Id);
            foreach (var (operation, pointer, row) in plan.NewRows)
            {
                if (rows[row].Id is null && minted.TryGetValue((operation, pointer), out var id))
                    rows[row] = rows[row] with { Id = id };
            }
        }

        return plan.Result with { Outcome = result.Outcome, Rows = rows, Result = result };
    }
}
