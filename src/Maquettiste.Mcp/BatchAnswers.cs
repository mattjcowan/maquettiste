using System.Text;
using Maquettiste.Engine;
using Maquettiste.Engine.Diagnostics;

namespace Maquettiste.Mcp;

/// <summary>
/// The JSON answers of a batch (next-phase-1-design.md section 5.1), shared by the MCP tool <c>apply_batch</c> and
/// <c>maquettiste model apply</c>: the batch document a request or file holds and the dry-run answer without the files' full texts.
/// </summary>
internal static class BatchAnswers
{
    /// <summary>The batch document a request or file holds: a <c>{ "operations": [...] }</c> object as it is, a bare array wrapped.</summary>
    /// <param name="json">The JSON text.</param>
    /// <returns>The UTF-8 bytes of the batch document.</returns>
    public static byte[] Document(string json)
    {
        ArgumentNullException.ThrowIfNull(json);
        return Encoding.UTF8.GetBytes(json.TrimStart().StartsWith('{') ? json : "{\"operations\":" + json + "}");
    }

    /// <summary>
    /// The answer of a dry run: what an apply would answer (<c>outcome</c>, <c>items</c>), each file without its full texts but with
    /// its unified diff, the diagnostics the change would add and remove over its scope, the ids it would resolve and mint, and the
    /// migration facts it would record (<see langword="null"/> when the change reaches every database), and when it would save, its impact.
    /// </summary>
    /// <param name="preview">The dry run.</param>
    /// <returns>The answer.</returns>
    public static BatchPreviewAnswer Preview(BatchPreview preview)
    {
        ArgumentNullException.ThrowIfNull(preview);
        return new BatchPreviewAnswer(preview.Outcome, preview.Items,
            [.. preview.Files.Select(f => new BatchPreviewFileAnswer(f.Path, f.Action, f.Id, f.Kind, f.Name, f.BeforeHash, f.Diff))],
            preview.DiagnosticsAdded, preview.DiagnosticsRemoved, preview.Ids, preview.Facts)
        {
            Impact = preview.Impact,
        };
    }
}

/// <summary>The answer of a batch's dry run (<see cref="BatchAnswers.Preview"/>).</summary>
/// <param name="Outcome">Saved when every operation would succeed; otherwise the first failure's outcome.</param>
/// <param name="Items">The result per operation, as an apply would report it.</param>
/// <param name="Files">When saved, every file the batch would write or delete, ordered by path; empty otherwise.</param>
/// <param name="DiagnosticsAdded">When saved, the diagnostics the change would add over its scope.</param>
/// <param name="DiagnosticsRemoved">When saved, the diagnostics the change would remove over its scope.</param>
/// <param name="Ids">When saved, the names resolved, placeholders declared and ids minted.</param>
/// <param name="Facts">When saved, the migration facts the batch would record; <see langword="null"/> when the change reaches every
/// database or when not saved.</param>
internal sealed record BatchPreviewAnswer(SaveOutcome Outcome, IReadOnlyList<SaveResult> Items, IReadOnlyList<BatchPreviewFileAnswer> Files,
    IReadOnlyList<Diagnostic> DiagnosticsAdded, IReadOnlyList<Diagnostic> DiagnosticsRemoved, BatchIds Ids, IReadOnlyList<RecordedFact>? Facts)
{
    /// <summary>When saved, how far the change reaches (next-phase-2-design.md section 6.1); left out of the JSON when not saved.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public BatchImpact? Impact { get; init; }
}

/// <summary>A file of a dry-run answer: <see cref="BatchPreviewFile"/> without the texts before and after.</summary>
/// <param name="Path">The repo-relative path.</param>
/// <param name="Action"><c>created</c>, <c>changed</c> or <c>deleted</c>.</param>
/// <param name="Id">The element id the file holds, when it is an element document.</param>
/// <param name="Kind">The element kind, when it is an element document.</param>
/// <param name="Name">The element name, when it has one.</param>
/// <param name="BeforeHash">The hash of the file on disk, or <see langword="null"/> for a created file.</param>
/// <param name="Diff">The change as a unified diff with three lines of context.</param>
internal sealed record BatchPreviewFileAnswer(string Path, string Action, string? Id, string? Kind, string? Name, string? BeforeHash, string? Diff);
