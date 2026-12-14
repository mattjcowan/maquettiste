using System.Collections.Concurrent;
using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Maquettiste.Engine.Json;
using Maquettiste.Engine.Loading;
using Maquettiste.Engine.Model;

namespace Maquettiste.Engine;

/// <summary>What a row set holds (docs/engineering/rows-design.md section 2).</summary>
/// <param name="Kind">The kind: an element kind name, <c>custom</c> or <c>custom:&lt;type&gt;</c>.</param>
/// <param name="List">For list rows, the top-level list member of the kind's documents (<c>attributes</c>, <c>members</c>...);
/// <see langword="null"/> for element rows.</param>
/// <param name="Fields">The field columns, paths joined by <c>.</c>, in order; <see langword="null"/> or empty for the default columns.</param>
/// <param name="Filter">The element-page filters (its kind is replaced by <paramref name="Kind"/>).</param>
/// <param name="Ids">Only these elements (or the elements holding these sub-elements); <see langword="null"/> for every one.</param>
/// <param name="Cursor">For a paged export, the previous page's <see cref="RowExport.Next"/>; <see langword="null"/> for the first page.
/// Paging needs the JSON form.</param>
/// <param name="Limit">For a paged export, the most elements a page holds the rows of, 1 to <see cref="ModelPages.MaxLimit"/>
/// (<see cref="ModelPages.DefaultLimit"/> when only <paramref name="Cursor"/> is given); <see langword="null"/> with no cursor for the
/// whole row set. A page holds every item of its elements, so list rows may outnumber the limit.</param>
/// <param name="Nested">With <paramref name="Filter"/>'s package, also the elements in the packages under it, at any depth; <see langword="false"/>
/// (the default) keeps the package's own elements only. Without a package filter it changes nothing.</param>
public sealed record RowSetQuery(string Kind, string? List = null, IReadOnlyList<string>? Fields = null, ElementFilter? Filter = null, IReadOnlyList<string>? Ids = null,
    string? Cursor = null, int? Limit = null, bool Nested = false)
{
    /// <summary>Whether the export is paged (<see cref="Cursor"/> or <see cref="Limit"/> given).</summary>
    public bool Paged => Cursor is not null || Limit is not null;
}

/// <summary>An exported row set.</summary>
/// <param name="Content">The CSV or JSON text.</param>
/// <param name="Rows">The number of rows.</param>
/// <param name="Columns">Every column, system columns first, as the CSV header names them.</param>
/// <param name="Next">For a paged export, the cursor of the next page (also the JSON's <c>next</c>), or <see langword="null"/> on the last
/// page and for a whole export.</param>
public sealed record RowExport(string Content, int Rows, IReadOnlyList<string> Columns, string? Next = null);

/// <summary>A row-set import (docs/engineering/rows-design.md section 5).</summary>
/// <param name="Kind">The row set's kind.</param>
/// <param name="List">The row set's list, or <see langword="null"/> for element rows.</param>
/// <param name="Content">The CSV or JSON text.</param>
/// <param name="Format"><c>csv</c> or <c>json</c>.</param>
/// <param name="DryRun">Only preview (the default).</param>
public sealed record RowImportRequest(string Kind, string? List, string Content, string Format = "csv", bool DryRun = true);

/// <summary>One row set of an import of several (<see cref="GenerationService.ImportRowsAsync(IReadOnlyList{RowImportSet}, bool, ChangeSource, CancellationToken)"/>).</summary>
/// <param name="Kind">The row set's kind.</param>
/// <param name="List">The row set's list, or <see langword="null"/> for element rows.</param>
/// <param name="Content">The CSV or JSON text.</param>
/// <param name="Format"><c>csv</c> or <c>json</c>.</param>
public sealed record RowImportSet(string Kind, string? List, string Content, string Format = "csv");

/// <summary>The answer of a row-set import.</summary>
/// <param name="Outcome">Saved when the import was previewed or applied (or changed nothing); conflict when a row's <c>@hash</c> is stale;
/// invalid when another row was refused; otherwise the batch's own outcome.</param>
/// <param name="Added">Rows that add an element or item.</param>
/// <param name="Changed">Rows that change one.</param>
/// <param name="Unchanged">Rows that change nothing.</param>
/// <param name="Refused">Rows refused; any refused row means nothing is applied.</param>
/// <param name="Rows">Each added, changed or refused row, in file order.</param>
public sealed record RowImportResult(SaveOutcome Outcome, int Added, int Changed, int Unchanged, int Refused, IReadOnlyList<RowImportRow> Rows)
{
    /// <summary>With a dry run whose rows were all accepted and that changes something: the batch's dry run, each file with its diff but
    /// without its texts before and after.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public BatchPreview? Preview { get; init; }

    /// <summary>When applied (rows all accepted, something changes): the batch's result.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public BatchResult? Result { get; init; }
}

/// <summary>One added, changed or refused row of an import.</summary>
/// <param name="Row">Its number, 1 being the first data row.</param>
/// <param name="Id">The <c>@id</c> as given (after an apply, the id minted for a new element or item); <see langword="null"/> when empty.</param>
/// <param name="Outcome"><c>added</c>, <c>changed</c> or <c>refused</c>.</param>
/// <param name="Paths">The field columns whose value it changes (or sets, when added), in column order.</param>
public sealed record RowImportRow(int Row, string? Id, string Outcome, IReadOnlyList<string> Paths)
{
    /// <summary>In an import of several row sets, the index of the row's set (0 for the first); <see langword="null"/> (not written) for
    /// an import of one. <see cref="Row"/> counts within the set.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    [JsonPropertyOrder(-1)]
    public int? Set { get; init; }

    /// <summary>For list rows, the <c>@parent</c> as given.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Parent { get; init; }

    /// <summary>The name of the element or item after the change (before it, when refused), when it has one.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Name { get; init; }

    /// <summary>For a refused row: <c>conflict</c>, <c>not-found</c>, <c>invalid</c> or <c>duplicate</c>.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Code { get; init; }

    /// <summary>For a refused row: why.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Message { get; init; }
}

/// <summary>
/// Row sets (docs/engineering/rows-design.md): the elements of one kind, or the items of one list of them, as flat rows of
/// <c>@id</c>, <c>@parent</c>, <c>@hash</c> and field paths, written as CSV (the seed rows file's cell rules, <see cref="CsvCells"/>) or
/// JSON; and the import that compares edited rows with the model and turns the differences into one batch. Everything is ordinal and
/// culture-invariant, and exporting then importing an unchanged file changes nothing.
/// </summary>
public static class ModelRows
{
    /// <summary>The <c>@id</c> column.</summary>
    public const string IdColumn = "@id";

    /// <summary>The <c>@parent</c> column of list rows.</summary>
    public const string ParentColumn = "@parent";

    /// <summary>The <c>@hash</c> column.</summary>
    public const string HashColumn = "@hash";

    private static readonly JsonWriterOptions WriterOptions = new() { Indented = true, NewLine = "\n", Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>
    /// The default columns of a paged read without fields, per model snapshot and query (kind, list, ids, filter): working them out
    /// walks every element the query matches, so it is done once per snapshot, not once per page. A changed model is a new snapshot.
    /// </summary>
    private static readonly ConditionalWeakTable<ModelSnapshot, ConcurrentDictionary<string, IReadOnlyList<string>>> PagedColumns = new();

    /// <summary>Queries whose columns one snapshot keeps (a guard against unbounded growth; past it, columns are worked out again).</summary>
    private const int MaxPagedColumnSets = 64;

    /// <summary>The kind of a row set as the model knows it.</summary>
    private sealed record Target(string Kind, string SchemaFile, string? CustomType, ObjectLayout Layout, IReadOnlyList<string> Lists);

    /// <summary>One exported row: its id, parent, hash and the object its paths read.</summary>
    private sealed record Source(string Id, string? Parent, string Hash, JsonElement Object);

    /// <summary>One cell as read: its value (null or undefined for no value) and, for a quoted CSV cell, its text.</summary>
    private readonly record struct Cell(JsonElement Value, string? QuotedText)
    {
        public bool HasValue => Value.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined);
    }

    /// <summary>One data row as read.</summary>
    private sealed record InputRow(int Number, string? Id, string? Parent, string? Hash, Cell[] Cells);

    /// <summary>The row set of a query, as CSV or JSON text; paged (JSON only) when the query has a limit or a cursor.</summary>
    /// <param name="snapshot">The model.</param>
    /// <param name="schemas">The schemas (member order and lists).</param>
    /// <param name="query">The query.</param>
    /// <param name="format"><c>csv</c> or <c>json</c>.</param>
    /// <returns>The text, the row count, the columns and, paged, the next page's cursor.</returns>
    /// <exception cref="FormatException">An unknown kind or list, a bad field path or format, a bad limit or cursor, or paging with CSV.</exception>
    public static RowExport Export(ModelSnapshot snapshot, ISchemaRegistry schemas, RowSetQuery query, string format)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        ArgumentNullException.ThrowIfNull(schemas);
        ArgumentNullException.ThrowIfNull(query);
        if (format is not ("csv" or "json"))
            throw new FormatException($"format must be csv or json, not '{format}'.");
        var target = Resolve(snapshot, schemas, query.Kind);
        var itemLayout = ListLayout(target, query.List);
        var fields = query.Fields is { Count: > 0 } named ? named : null;
        if (fields is not null)
            CheckColumns(target, query.List, itemLayout, fields);
        if (query.Ids is { Count: > ModelPages.MaxLimit } many)
            throw new FormatException(string.Create(CultureInfo.InvariantCulture, $"At most {ModelPages.MaxLimit} ids can be read at once; {many.Count} were given."));

        if (query.Paged && format != "json")
            throw new FormatException("Paging (limit, cursor) needs format=json; a CSV export is whole.");
        if (query.Limit is { } limit && limit is < 1 or > ModelPages.MaxLimit)
            throw new FormatException(string.Create(CultureInfo.InvariantCulture, $"limit must be a whole number from 1 to {ModelPages.MaxLimit}, not '{limit}'."));

        var filter = (query.Filter ?? new ElementFilter()) with { Kind = query.Kind };
        List<Source>? all = null;
        List<Source> sources;
        string? next = null;
        if (query.Paged)
        {
            // A page holds the rows of up to limit elements; without fields, its columns are those of the whole row set, so every page has the same.
            var page = ModelPages.ReadElementPage(snapshot, query.Ids, filter, null, query.Cursor, query.Limit ?? ModelPages.DefaultLimit, query.Nested);
            sources = [];
            AddSources(sources, page.Items, query.List);
            next = page.Next;
        }
        else
        {
            sources = all = ReadSources(snapshot, query.Ids, filter, query.List, query.Nested);
        }

        var layout = query.List is null ? target.Layout : itemLayout!;
        var lists = query.List is null ? target.Lists : [];
        IReadOnlyList<string> columns = fields
            ?? (all is not null ? DefaultColumns(all, layout, lists) : PagedDefaultColumns(snapshot, query, filter, layout, lists));
        var paths = columns.Select(c => c.Split('.')).ToArray();
        var system = query.List is null ? new[] { IdColumn, HashColumn } : [IdColumn, ParentColumn, HashColumn];
        var header = (IReadOnlyList<string>)[.. system, .. columns];
        var parents = ParentColumns(columns);
        var cells = sources.Select(s => Cells(s.Object, paths, parents)).ToList();
        var content = format == "csv" ? WriteCsv(header, sources, cells, query.List is not null)
            : WriteJson(target.Kind, query.List, header, columns, sources, cells, query.Paged, next);
        return new RowExport(content, sources.Count, header, next);
    }

    /// <summary>The default columns of a paged read: those of the whole row set, worked out once per snapshot and query.</summary>
    private static IReadOnlyList<string> PagedDefaultColumns(ModelSnapshot snapshot, RowSetQuery query, ElementFilter filter, ObjectLayout layout, IReadOnlyList<string> lists)
    {
        var cache = PagedColumns.GetValue(snapshot, _ => new ConcurrentDictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal));
        var key = string.Join('\u001f', query.Kind, query.List ?? "", string.Join(',', query.Ids ?? []), filter.Package ?? "", filter.Tag ?? "",
            filter.Category ?? "", filter.Stereotype ?? "", filter.Query ?? "", query.Nested ? "nested" : "");
        if (cache.TryGetValue(key, out var known))
            return known;
        var columns = DefaultColumns(ReadSources(snapshot, query.Ids, filter, query.List, query.Nested), layout, lists);
        if (cache.Count < MaxPagedColumnSets)
            cache.TryAdd(key, columns);
        return columns;
    }

    /// <summary>The rows of every element a filter matches, in page order.</summary>
    private static List<Source> ReadSources(ModelSnapshot snapshot, IReadOnlyList<string>? ids, ElementFilter filter, string? list, bool nested)
    {
        var sources = new List<Source>();
        string? cursor = null;
        do
        {
            var page = ModelPages.ReadElementPage(snapshot, ids, filter, null, cursor, ModelPages.MaxLimit, nested);
            AddSources(sources, page.Items, list);
            cursor = page.Next;
        }
        while (cursor is not null);
        return sources;
    }

    /// <summary>The rows of some elements: one per element, or one per item of their list.</summary>
    private static void AddSources(List<Source> sources, IReadOnlyList<ElementPageItem> items, string? list)
    {
        foreach (var item in items)
        {
            if (list is null)
            {
                sources.Add(new Source(item.Id, null, item.Hash, item.Json));
                continue;
            }

            if (!item.Json.TryGetProperty(list, out var array) || array.ValueKind != JsonValueKind.Array)
                continue;
            foreach (var entry in array.EnumerateArray())
            {
                if (entry.ValueKind == JsonValueKind.Object)
                    sources.Add(new Source(entry.TryGetProperty("id", out var id) && id.ValueKind == JsonValueKind.String ? id.GetString()! : "", item.Id, item.Hash, entry));
            }
        }
    }

    /// <summary>The kind a row set names: an element kind, <c>custom</c> or a declared <c>custom:&lt;type&gt;</c>.</summary>
    private static Target Resolve(ModelSnapshot snapshot, ISchemaRegistry schemas, string? kind)
    {
        if (string.IsNullOrEmpty(kind))
            throw new FormatException("kind is required: the kind of the elements, such as entity, or custom:<type>.");
        if (kind == "seed")
        {
            throw new FormatException("Seeds have their own CSV, one file per seed: use Export CSV and Import CSV on the reference type, "
                + "'maquettiste seed export' and 'seed import', or the export_seed_csv and import_seed_csv tools.");
        }
        string? customType = null;
        KindInfo? info;
        if (kind.StartsWith(ModelPages.CustomKindPrefix, StringComparison.Ordinal))
        {
            customType = kind[ModelPages.CustomKindPrefix.Length..];
            if (snapshot.CustomKindOf(customType) is null)
                throw new FormatException($"The project declares no custom kind '{customType}'.");
            info = KindInfo.Get(ElementKind.Custom);
        }
        else if (!KindInfo.TryGet(kind, out info))
        {
            throw new FormatException($"'{kind}' is not a kind. Kinds: {string.Join(", ", KindInfo.All.Select(k => k.Name).Order(StringComparer.Ordinal))}, or custom:<type>.");
        }

        var layout = schemas.GetLayout(info.SchemaFile);
        var lists = layout.Keys.Where(k => layout.Properties[k].Layout.Items is { RequiresId: true }).ToList();
        return new Target(kind, info.SchemaFile, customType, layout, lists);
    }

    /// <summary>The layout of a list's items, or <see langword="null"/> for element rows.</summary>
    private static ObjectLayout? ListLayout(Target target, string? list)
    {
        if (list is null)
            return null;
        if (!target.Lists.Contains(list, StringComparer.Ordinal))
        {
            throw new FormatException(target.Lists.Count == 0
                ? $"'{list}' is not a list of {target.Kind}: {target.Kind} has no lists, so it has element rows only."
                : $"'{list}' is not a list of {target.Kind}. Its lists: {string.Join(", ", target.Lists)}.");
        }

        return target.Layout.Properties[list].Layout.Items!;
    }

    /// <summary>The header checks of section 5 for the field columns.</summary>
    private static void CheckColumns(Target target, string? list, ObjectLayout? itemLayout, IReadOnlyList<string> columns)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var column in columns)
        {
            if (column.Length == 0)
                throw new FormatException("A column has no name.");
            if (column.StartsWith('@'))
                throw new FormatException($"'{column}' is not a column of {(list is null ? "element" : "list")} rows: the system columns are {(list is null ? "@id and @hash" : "@id, @parent and @hash")}.");
            if (!seen.Add(column))
                throw new FormatException($"The column '{column}' appears twice.");
            var segments = column.Split('.');
            if (segments.Any(s => s.Length == 0))
                throw new FormatException($"The column '{column}' is not a path: its parts are member names joined by single dots.");
            if (column is "kind" or "$schema")
                throw new FormatException($"'{column}' cannot be a column: the kind is the row set's own and $schema is the file's.");
            if (segments[^1] == "id")
                throw new FormatException($"'{column}' cannot be a column: ids are never edited in cells (the row's own id is @id).");
            if (list is null && target.Lists.Contains(segments[0], StringComparer.Ordinal))
                throw new FormatException($"'{segments[0]}' is a list of {target.Kind}; it has rows of its own (list={segments[0]}).");
            var layout = itemLayout ?? target.Layout;
            for (var i = 0; i < segments.Length - 1 && layout is not null; i++)
            {
                if (!layout.Properties.TryGetValue(segments[i], out var property))
                    break;
                if (property.Layout.Items is not null)
                    throw new FormatException($"The column '{column}' goes through the array '{string.Join('.', segments[..(i + 1)])}'; a path never goes through an array.");
                layout = property.Layout;
            }
        }
    }

    /// <summary>
    /// The default field columns: the leaves of every object (plain objects walked, lists of objects with ids and the kind's own lists
    /// left out, <c>kind</c> and <c>$schema</c> never, nor an <c>id</c> at any depth: a nested object with an id is a sub-element), top-level members in <c>x-order</c> (unknown ones after, ordinal),
    /// nested members ordinal under their parent. An object keyed by ids (any of its member names is an id, or ids joined by dots) is one column holding
    /// the object, not a column per id; a member whose name holds a dot is left out (a path cannot name it).
    /// </summary>
    private static List<string> DefaultColumns(IReadOnlyList<Source> sources, ObjectLayout layout, IReadOnlyList<string> lists)
    {
        var paths = new HashSet<string>(StringComparer.Ordinal);
        var keyed = new HashSet<string>(StringComparer.Ordinal);
        foreach (var source in sources)
            Walk(source.Object, "", top: true);
        if (keyed.Count > 0)
            paths.RemoveWhere(p => !keyed.Contains(p) && Prefixes(p).Any(keyed.Contains));
        var order = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < layout.Keys.Count; i++)
            order[layout.Keys[i]] = i;
        return [.. paths.Select(p => (Path: p, Top: p.Split('.')[0]))
            .OrderBy(p => order.TryGetValue(p.Top, out var at) ? at : int.MaxValue)
            .ThenBy(p => p.Top, StringComparer.Ordinal)
            .ThenBy(p => p.Path, StringComparer.Ordinal)
            .Select(p => p.Path)];

        void Walk(JsonElement value, string prefix, bool top)
        {
            foreach (var property in value.EnumerateObject())
            {
                if (property.Name == "id" || (top && property.Name is "kind" or "$schema"))
                    continue;
                if (top && lists.Contains(property.Name, StringComparer.Ordinal))
                    continue;
                if (property.Name.Contains('.', StringComparison.Ordinal))
                    continue;
                var path = prefix + property.Name;
                switch (property.Value.ValueKind)
                {
                    case JsonValueKind.Object when property.Value.EnumerateObject().Any(m => m.Name.Split('.').All(IsId)):
                        paths.Add(path);
                        keyed.Add(path);
                        break;
                    case JsonValueKind.Object:
                        Walk(property.Value, path + ".", top: false);
                        break;
                    case JsonValueKind.Array when IsIdList(property.Value):
                        break;
                    default:
                        paths.Add(path);
                        break;
                }
            }
        }
    }

    /// <summary>The paths strictly above a dotted path: <c>a</c> and <c>a.b</c> for <c>a.b.c</c>.</summary>
    private static IEnumerable<string> Prefixes(string path)
    {
        for (var at = path.IndexOf('.', StringComparison.Ordinal); at >= 0; at = path.IndexOf('.', at + 1))
            yield return path[..at];
    }

    /// <summary>Whether an array is a non-empty list of objects that each carry a string <c>id</c>.</summary>
    private static bool IsIdList(JsonElement array)
    {
        var any = false;
        foreach (var item in array.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object || !item.TryGetProperty("id", out var id) || id.ValueKind != JsonValueKind.String)
                return false;
            any = true;
        }

        return any;
    }

    /// <summary>
    /// The cells of one object: the value at each path, or no value. A plain object at a path with other columns below it is no value
    /// (those columns hold its members).
    /// </summary>
    private static JsonElement?[] Cells(JsonElement source, string[][] paths, bool[] parents)
    {
        var cells = new JsonElement?[paths.Length];
        for (var c = 0; c < paths.Length; c++)
        {
            if (At(source, paths[c]) is not { } value)
                continue;
            if (value.ValueKind == JsonValueKind.Object && parents[c])
                continue;
            cells[c] = value;
        }

        return cells;
    }

    private static JsonElement? At(JsonElement value, string[] path)
    {
        foreach (var segment in path)
        {
            if (value.ValueKind != JsonValueKind.Object || !value.TryGetProperty(segment, out value))
                return null;
        }

        return value.ValueKind == JsonValueKind.Null ? null : value;
    }

    /// <summary>For each column, whether another column is below it.</summary>
    private static bool[] ParentColumns(IReadOnlyList<string> columns)
    {
        var above = columns.SelectMany(Prefixes).ToHashSet(StringComparer.Ordinal);
        return [.. columns.Select(above.Contains)];
    }

    private static string WriteCsv(IReadOnlyList<string> header, IReadOnlyList<Source> sources, IReadOnlyList<JsonElement?[]> cells, bool listRows)
    {
        var text = new StringBuilder();
        text.AppendJoin(',', header.Select(h => CsvCells.Quote(h, force: false))).Append('\n');
        for (var r = 0; r < sources.Count; r++)
        {
            var source = sources[r];
            text.Append(CsvCells.Quote(source.Id, force: false));
            if (listRows)
                text.Append(',').Append(CsvCells.Quote(source.Parent!, force: false));
            text.Append(',').Append(CsvCells.Quote(source.Hash, force: false));
            foreach (var cell in cells[r])
                text.Append(',').Append(cell is { } value ? CsvCells.Cell(value) : "");
            text.Append('\n');
        }

        return text.ToString();
    }

    private static string WriteJson(string kind, string? list, IReadOnlyList<string> header, IReadOnlyList<string> columns, IReadOnlyList<Source> sources,
        IReadOnlyList<JsonElement?[]> cells, bool paged, string? next)
    {
        var buffer = new System.Buffers.ArrayBufferWriter<byte>();
        using (var writer = new Utf8JsonWriter(buffer, WriterOptions))
        {
            writer.WriteStartObject();
            writer.WriteString("kind", kind);
            if (list is not null)
                writer.WriteString("list", list);
            writer.WriteStartArray("columns");
            foreach (var column in header)
                writer.WriteStringValue(column);
            writer.WriteEndArray();
            writer.WriteStartArray("rows");
            for (var r = 0; r < sources.Count; r++)
            {
                writer.WriteStartObject();
                writer.WriteString(IdColumn, sources[r].Id);
                if (list is not null)
                    writer.WriteString(ParentColumn, sources[r].Parent);
                writer.WriteString(HashColumn, sources[r].Hash);
                for (var c = 0; c < columns.Count; c++)
                {
                    if (cells[r][c] is not { } value)
                        continue;
                    writer.WritePropertyName(columns[c]);
                    value.WriteTo(writer);
                }

                writer.WriteEndObject();
            }

            writer.WriteEndArray();
            if (paged)
                writer.WriteString("next", next);
            writer.WriteEndObject();
        }

        return Encoding.UTF8.GetString(buffer.WrittenSpan) + "\n";
    }

    // ---- Import -------------------------------------------------------------------------------------------------------------------

    /// <summary>The most row sets one import takes.</summary>
    public const int MaxSets = 100;

    /// <summary>An import worked out against one model: the answer's rows and counts, and the batch when every row was accepted.</summary>
    /// <param name="Result">The answer without the batch's preview or result.</param>
    /// <param name="Batch">The batch, or <see langword="null"/> when a row was refused or nothing changes.</param>
    /// <param name="NewRows">For each operation of the batch that adds something, the answer row index and the JSON pointer of the new
    /// object in the operation's element, so the ids an apply mints can be reported.</param>
    internal sealed record ImportPlan(RowImportResult Result, ModelBatch? Batch, IReadOnlyList<(int Operation, string Pointer, int Row)> NewRows);

    /// <summary>A row set as read, after its header checks.</summary>
    private sealed record ReadSet(Target Target, string? List, IReadOnlyList<string> Columns, string[][] Paths, IReadOnlyList<InputRow> Rows);

    /// <summary>An element an import changes or adds: its document before the import (<see langword="null"/> for a new element), that
    /// document as a tree, and the working copy each row set changes in turn.</summary>
    private sealed class WorkingElement(ElementDocument? document, JsonObject node)
    {
        public ElementDocument? Document { get; } = document;

        public JsonNode? Original { get; } = document is null ? null : node.DeepClone();

        public JsonObject Node { get; set; } = node;
    }

    /// <summary>
    /// What an import threads through its row sets: one working copy of the model (a later set sees what earlier sets changed), the
    /// elements in order of first appearance, the ids the rows add, and the answer's rows and counts.
    /// </summary>
    private sealed class Planner(ModelSnapshot snapshot)
    {
        private readonly Dictionary<string, WorkingElement> _existing = new(StringComparer.Ordinal);

        public ModelSnapshot Snapshot { get; } = snapshot;

        public Dictionary<string, ElementSummary> Summaries { get; } = snapshot.Summaries().ToDictionary(s => s.Id, StringComparer.Ordinal);

        public List<WorkingElement> Order { get; } = [];

        /// <summary>The ids rows give to new elements and items, each with the index of the set that adds it.</summary>
        public Dictionary<string, int> NewIds { get; } = new(StringComparer.Ordinal);

        public List<RowImportRow> Answers { get; } = [];

        public List<(WorkingElement Element, string Pointer, int Row)> NewRows { get; } = [];

        public int Set { get; set; }

        public int Added { get; set; }

        public int Changed { get; set; }

        public int Unchanged { get; set; }

        public int Refused { get; set; }

        public int Conflicts { get; set; }

        /// <summary>The working copy of an element that exists before the import, made on first use.</summary>
        public WorkingElement Working(ElementDocument document)
        {
            if (!_existing.TryGetValue(document.Element.Id, out var working))
            {
                working = new WorkingElement(document, JsonNode.Parse(document.Json.GetRawText())!.AsObject());
                _existing[document.Element.Id] = working;
                Order.Add(working);
            }

            return working;
        }

        /// <summary>A new element.</summary>
        public WorkingElement Add(JsonObject node)
        {
            var working = new WorkingElement(null, node);
            Order.Add(working);
            return working;
        }

        /// <summary>
        /// The answer and the batch: an <c>update</c> per element whose working copy differs from its document before the import (its
        /// final document, the hash before the import expected) and a <c>create</c> per new element, in order of first appearance.
        /// </summary>
        public ImportPlan Finish()
        {
            var operations = new List<BatchOperation>();
            var operationOf = new Dictionary<WorkingElement, int>();
            foreach (var element in Order)
            {
                if (element.Document is not null && JsonNode.DeepEquals(element.Original, element.Node))
                    continue;
                operationOf[element] = operations.Count;
                operations.Add(element.Document is { } before
                    ? new BatchOperation(BatchOp.Update, before.Element.Id, before.Hash, JsonSerializer.SerializeToElement(element.Node))
                    : new BatchOperation(BatchOp.Create, null, null, JsonSerializer.SerializeToElement(element.Node)));
            }

            var newRows = NewRows.Where(n => operationOf.ContainsKey(n.Element)).Select(n => (operationOf[n.Element], n.Pointer, n.Row)).ToList();
            var outcome = Refused == 0 ? SaveOutcome.Saved : Conflicts > 0 ? SaveOutcome.Conflict : SaveOutcome.Invalid;
            var result = new RowImportResult(outcome, Added, Changed, Unchanged, Refused, Answers);
            return new ImportPlan(result, Refused == 0 && operations.Count > 0 ? new ModelBatch(operations) : null, newRows);
        }
    }

    /// <summary>Compares the rows of an import with the model (section 5) and builds the batch.</summary>
    /// <param name="snapshot">The model.</param>
    /// <param name="schemas">The schemas.</param>
    /// <param name="request">The import.</param>
    /// <returns>The plan.</returns>
    /// <exception cref="FormatException">The file or its header is refused as a whole.</exception>
    internal static ImportPlan PlanImport(ModelSnapshot snapshot, ISchemaRegistry schemas, RowImportRequest request)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        ArgumentNullException.ThrowIfNull(schemas);
        ArgumentNullException.ThrowIfNull(request);
        var set = Read(snapshot, schemas, new RowImportSet(request.Kind, request.List, request.Content, request.Format));
        var planner = new Planner(snapshot);
        Plan(planner, set);
        return planner.Finish();
    }

    /// <summary>
    /// Compares the rows of several row sets with the model, in order, against one working copy: a later set sees what earlier sets
    /// changed, every <c>@hash</c> is compared with the model before the import, and each row of the answer names its set. One batch
    /// holds every change.
    /// </summary>
    /// <param name="snapshot">The model.</param>
    /// <param name="schemas">The schemas.</param>
    /// <param name="sets">The row sets, 1 to <see cref="MaxSets"/>.</param>
    /// <returns>The plan.</returns>
    /// <exception cref="FormatException">No set or too many, or a set's file or header is refused (the message names the set).</exception>
    internal static ImportPlan PlanImport(ModelSnapshot snapshot, ISchemaRegistry schemas, IReadOnlyList<RowImportSet> sets)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        ArgumentNullException.ThrowIfNull(schemas);
        ArgumentNullException.ThrowIfNull(sets);
        CheckSetCount(sets.Count);
        var read = new List<ReadSet>(sets.Count);
        for (var i = 0; i < sets.Count; i++)
        {
            try
            {
                read.Add(Read(snapshot, schemas, sets[i] ?? throw new FormatException("The set is null.")));
            }
            catch (FormatException ex)
            {
                throw new FormatException(string.Create(CultureInfo.InvariantCulture, $"sets[{i}]: {ex.Message}"), ex);
            }
        }

        var planner = new Planner(snapshot);
        for (var i = 0; i < read.Count; i++)
        {
            planner.Set = i;
            var start = planner.Answers.Count;
            Plan(planner, read[i]);
            for (var a = start; a < planner.Answers.Count; a++)
                planner.Answers[a] = planner.Answers[a] with { Set = i };
        }

        return planner.Finish();
    }

    /// <summary>
    /// Reads the row sets of an import of several from JSON: an array of 1 to <see cref="MaxSets"/> sets, each
    /// <c>{ "kind", "list", "content": "&lt;CSV text&gt;" }</c> or a JSON row set <c>{ "kind", "list", "columns", "rows" }</c>.
    /// </summary>
    /// <param name="sets">The array.</param>
    /// <returns>The sets, in order.</returns>
    /// <exception cref="FormatException">Not an array, no set or too many, or a set that is neither form.</exception>
    public static IReadOnlyList<RowImportSet> ReadSets(JsonElement sets)
    {
        const string Forms = "{ \"kind\", \"list\", \"content\": \"<CSV text>\" } or a JSON row set { \"kind\", \"list\", \"columns\", \"rows\" }";
        if (sets.ValueKind != JsonValueKind.Array)
            throw new FormatException("sets is an array of row sets, each " + Forms + ".");
        CheckSetCount(sets.GetArrayLength());
        var result = new List<RowImportSet>();
        var i = 0;
        foreach (var set in sets.EnumerateArray())
        {
            string Where() => string.Create(CultureInfo.InvariantCulture, $"sets[{i}]");
            if (set.ValueKind != JsonValueKind.Object)
                throw new FormatException($"{Where()} is not an object: each set is {Forms}.");
            var kind = "";
            if (set.TryGetProperty("kind", out var k) && k.ValueKind != JsonValueKind.Null)
                kind = k.ValueKind == JsonValueKind.String ? k.GetString()! : throw new FormatException($"{Where()}: kind is text, such as entity.");
            string? list = null;
            if (set.TryGetProperty("list", out var l) && l.ValueKind != JsonValueKind.Null)
                list = l.ValueKind == JsonValueKind.String ? l.GetString() : throw new FormatException($"{Where()}: list is text, such as attributes.");
            if (set.TryGetProperty("content", out var content) && content.ValueKind == JsonValueKind.String)
                result.Add(new RowImportSet(kind, Empty(list), content.GetString()!));
            else if (set.TryGetProperty("columns", out _))
                result.Add(new RowImportSet(kind, Empty(list), set.GetRawText(), "json"));
            else
                throw new FormatException($"{Where()} is neither form: each set is {Forms}.");
            i++;
        }

        return result;
    }

    private static void CheckSetCount(int count)
    {
        if (count == 0)
            throw new FormatException(string.Create(CultureInfo.InvariantCulture, $"sets is empty: give 1 to {MaxSets} row sets."));
        if (count > MaxSets)
            throw new FormatException(string.Create(CultureInfo.InvariantCulture, $"At most {MaxSets} row sets can be imported at once; {count} were given."));
    }

    /// <summary>Reads a row set and runs its header checks.</summary>
    private static ReadSet Read(ModelSnapshot snapshot, ISchemaRegistry schemas, RowImportSet set)
    {
        var target = Resolve(snapshot, schemas, set.Kind);
        var itemLayout = ListLayout(target, set.List);
        var (columns, rows) = set.Format switch
        {
            "csv" => ReadCsv(set.Content, set.List is not null),
            "json" => ReadJson(set.Content, target.Kind, set.List),
            _ => throw new FormatException($"format must be csv or json, not '{set.Format}'."),
        };
        CheckColumns(target, set.List, itemLayout, columns);
        return new ReadSet(target, set.List, columns, [.. columns.Select(c => c.Split('.'))], rows);
    }

    private static void Plan(Planner planner, ReadSet set)
    {
        if (set.List is null)
            PlanElements(planner, set.Target, set.Columns, set.Paths, set.Rows);
        else
            PlanItems(planner, set.Target, set.List, set.Columns, set.Paths, set.Rows);
    }

    private static void PlanElements(Planner planner, Target target, IReadOnlyList<string> columns, string[][] paths, IReadOnlyList<InputRow> rows)
    {
        var snapshot = planner.Snapshot;
        var answers = planner.Answers;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows)
        {
            RowImportRow Refuse(string code, string message, string? name = null)
            {
                planner.Refused++;
                if (code == "conflict")
                    planner.Conflicts++;
                return new RowImportRow(row.Number, Empty(row.Id), "refused", []) { Code = code, Message = message, Name = name };
            }

            var id = Empty(row.Id);
            ElementDocument? document = null;
            if (id is not null)
            {
                if (snapshot.TryGetEntry(id, out var entry))
                {
                    if (entry.OwnerId != id || !planner.Summaries.TryGetValue(id, out var summary))
                    {
                        answers.Add(Refuse("invalid", $"{id} is a {entry.Kind} inside another element, not a {target.Kind} element."));
                        continue;
                    }

                    if (!ModelPages.MatchesKind(summary, target.Kind))
                    {
                        answers.Add(Refuse("invalid", $"{id} is the {KindLabel(summary)} {summary.Name}, not a {target.Kind} element.", summary.Name));
                        continue;
                    }

                    document = snapshot.GetDocument(id);
                }
                else if (!IsId(id))
                {
                    answers.Add(Refuse("invalid", $"'{id}' is not an id: an id is 26 characters, digits and capital letters (a ULID). Leave @id empty for a new element."));
                    continue;
                }
                else if (Empty(row.Hash) is not null)
                {
                    // A row with a hash was exported: its element was deleted since. Only a row without a hash adds an element with its id.
                    answers.Add(Refuse("not-found", $"No element has the id {id}: it was deleted after the export. To add it again with this id, empty its @hash."));
                    continue;
                }

                if (!seen.Add(id))
                {
                    answers.Add(Refuse("duplicate", $"An earlier row already names {id}.", document is null ? null : Name(document.Json)));
                    continue;
                }

                if (document is null && planner.NewIds.TryGetValue(id, out var earlier))
                {
                    answers.Add(Refuse("duplicate", string.Create(CultureInfo.InvariantCulture, $"sets[{earlier}] already adds {id}; add it in one set.")));
                    continue;
                }
            }

            if (document is not null && Empty(row.Hash) is { } hash && !string.Equals(hash, document.Hash, StringComparison.Ordinal))
            {
                answers.Add(Refuse("conflict", "The element changed after the export (its @hash differs); export it again.", Name(document.Json)));
                continue;
            }

            var working = document is null ? null : planner.Working(document);
            var node = working is not null ? working.Node.DeepClone().AsObject() : NewElement(target, id);
            if (Apply(node, columns, paths, row.Cells) is { } problem)
            {
                answers.Add(Refuse("invalid", problem, document is null ? null : Name(document.Json)));
                continue;
            }

            if (working is null)
            {
                planner.Added++;
                if (id is not null)
                    planner.NewIds[id] = planner.Set;
                planner.NewRows.Add((planner.Add(node), "", answers.Count));
                answers.Add(new RowImportRow(row.Number, id, "added", [.. columns.Where((_, c) => row.Cells[c].HasValue)]) { Name = Name(node) });
                continue;
            }

            if (JsonNode.DeepEquals(working.Node, node))
            {
                planner.Unchanged++;
                continue;
            }

            var differs = ChangedPaths(working.Node, node, columns, paths);
            working.Node = node;
            planner.Changed++;
            answers.Add(new RowImportRow(row.Number, id, "changed", differs) { Name = Name(node) });
        }
    }

    private static void PlanItems(Planner planner, Target target, string list, IReadOnlyList<string> columns, string[][] paths, IReadOnlyList<InputRow> rows)
    {
        var snapshot = planner.Snapshot;
        var answers = planner.Answers;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows)
        {
            var id = Empty(row.Id);
            var parentId = Empty(row.Parent);
            RowImportRow Refuse(string code, string message, string? name = null)
            {
                planner.Refused++;
                if (code == "conflict")
                    planner.Conflicts++;
                return new RowImportRow(row.Number, id, "refused", []) { Parent = parentId, Code = code, Message = message, Name = name };
            }

            if (parentId is null)
            {
                answers.Add(Refuse("invalid", $"@parent is empty: name the {target.Kind} that holds the item."));
                continue;
            }

            if (!snapshot.TryGetEntry(parentId, out var parentEntry))
            {
                answers.Add(Refuse("not-found", planner.NewIds.ContainsKey(parentId)
                    ? $"No element has the id {parentId} before the import: an earlier set adds it, and list rows fill only elements that exist before the import."
                    : $"No element has the id {parentId}."));
                continue;
            }

            if (parentEntry.OwnerId != parentId || !planner.Summaries.TryGetValue(parentId, out var parentSummary) || !ModelPages.MatchesKind(parentSummary, target.Kind))
            {
                answers.Add(Refuse("invalid", $"@parent {parentId} is not a {target.Kind} element."));
                continue;
            }

            var working = planner.Working(snapshot.GetDocument(parentId)!);
            if (Empty(row.Hash) is { } hash && !string.Equals(hash, working.Document!.Hash, StringComparison.Ordinal))
            {
                answers.Add(Refuse("conflict", $"{parentSummary.Name} changed after the export (its @hash differs); export it again."));
                continue;
            }

            var node = working.Node;
            var array = node[list] as JsonArray;
            JsonObject? item = null;
            if (id is not null)
            {
                item = array?.OfType<JsonObject>().FirstOrDefault(i => i["id"] is JsonValue v && v.TryGetValue<string>(out var s) && s == id);
                if (item is null && snapshot.TryGetEntry(id, out var entry))
                {
                    answers.Add(Refuse("invalid", $"{id} is not an item of the {list} of {parentSummary.Name}: it is a {entry.Kind} of another element."));
                    continue;
                }

                if (item is null && !IsId(id))
                {
                    answers.Add(Refuse("invalid", $"'{id}' is not an id: an id is 26 characters, digits and capital letters (a ULID). Leave @id empty for a new item."));
                    continue;
                }

                if (!seen.Add(id))
                {
                    answers.Add(Refuse("duplicate", $"An earlier row already names {id}.", item is null ? null : Name(item)));
                    continue;
                }

                if (item is null && planner.NewIds.TryGetValue(id, out var earlier))
                {
                    answers.Add(Refuse("duplicate", string.Create(CultureInfo.InvariantCulture, $"sets[{earlier}] already adds {id}; add it in one set.")));
                    continue;
                }
            }

            var copy = item is not null ? item.DeepClone().AsObject() : id is null ? [] : new JsonObject { ["id"] = id };
            if (Apply(copy, columns, paths, row.Cells) is { } problem)
            {
                answers.Add(Refuse("invalid", problem, item is null ? null : Name(item)));
                continue;
            }

            if (item is null)
            {
                if (array is null)
                    node[list] = array = [];
                array.Add(copy);
                planner.Added++;
                if (id is not null)
                    planner.NewIds[id] = planner.Set;
                planner.NewRows.Add((working, "/" + list + "/" + (array.Count - 1).ToString(CultureInfo.InvariantCulture), answers.Count));
                answers.Add(new RowImportRow(row.Number, id, "added", [.. columns.Where((_, c) => row.Cells[c].HasValue)]) { Parent = parentId, Name = Name(copy) });
                continue;
            }

            if (JsonNode.DeepEquals(item, copy))
            {
                planner.Unchanged++;
                continue;
            }

            var differs = ChangedPaths(item, copy, columns, paths);
            array![array.IndexOf(item)] = copy;
            planner.Changed++;
            answers.Add(new RowImportRow(row.Number, id, "changed", differs) { Parent = parentId, Name = Name(copy) });
        }
    }

    /// <summary>A new element's document before its cells: the kind (and a custom kind's type) and the id given, if any.</summary>
    private static JsonObject NewElement(Target target, string? id)
    {
        var node = new JsonObject { ["kind"] = target.CustomType is null ? target.Kind : "custom" };
        if (id is not null)
            node["id"] = id;
        if (target.CustomType is { } type)
            node["type"] = type;
        return node;
    }

    /// <summary>
    /// Applies a row's cells to an object (section 5 step 3): a no-value cell removes its member (unless a cell below it holds a value),
    /// leaving no emptied objects behind; a value sets the member, creating plain objects on the way, parents before children; a value
    /// equal to the current one (JSON equality) leaves the current one as it is.
    /// </summary>
    /// <returns>Why the row cannot be applied, or <see langword="null"/>.</returns>
    private static string? Apply(JsonObject target, IReadOnlyList<string> columns, string[][] paths, Cell[] cells)
    {
        // The paths that have a valued cell below them, each with the first such cell: one pass over the cells and their prefixes.
        var valuedBelow = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var d = 0; d < cells.Length; d++)
        {
            if (!cells[d].HasValue)
                continue;
            foreach (var prefix in Prefixes(columns[d]))
                valuedBelow.TryAdd(prefix, d);
        }

        for (var c = 0; c < cells.Length; c++)
        {
            if (cells[c].HasValue && cells[c].Value.ValueKind != JsonValueKind.Object && valuedBelow.TryGetValue(columns[c], out var d))
                return $"The cells {columns[c]} and {columns[d]} both hold values, but {columns[c]} is not an object.";
        }

        for (var c = 0; c < cells.Length; c++)
        {
            if (!cells[c].HasValue && !valuedBelow.ContainsKey(columns[c]))
                Remove(target, paths[c]);
        }

        foreach (var c in Enumerable.Range(0, cells.Length).Where(c => cells[c].HasValue).OrderBy(c => paths[c].Length))
        {
            var holder = target;
            var path = paths[c];
            for (var i = 0; i < path.Length - 1; i++)
            {
                switch (holder[path[i]])
                {
                    case JsonObject next:
                        holder = next;
                        break;
                    case JsonArray:
                        return $"The column {columns[c]} goes through the list {string.Join('.', path[..(i + 1)])}; a path never goes through an array.";
                    default:
                        var created = new JsonObject();
                        holder[path[i]] = created;
                        holder = created;
                        break;
                }
            }

            var cell = cells[c];
            var current = holder[path[^1]];
            if (cell.QuotedText is { } text && current is JsonValue s && s.GetValueKind() == JsonValueKind.String && s.GetValue<string>() == text)
                continue; // a quoted cell is the text it holds when the member is that text (CsvCells reads quoted JSON text as JSON)
            var value = JsonNode.Parse(cell.Value.GetRawText());
            if (current is not null && JsonNode.DeepEquals(current, value))
                continue;
            holder[path[^1]] = value;
        }

        return null;
    }

    /// <summary>
    /// Removes the member at a path, then each object on the path the removal left empty. A member holding an explicit
    /// <c>null</c> is left as it is: it exports as no value, so a no-value cell reads it back unchanged.
    /// </summary>
    private static void Remove(JsonObject target, string[] path)
    {
        var chain = new List<JsonObject> { target };
        for (var i = 0; i < path.Length - 1; i++)
        {
            if (chain[^1][path[i]] is not JsonObject next)
                return;
            chain.Add(next);
        }

        if (chain[^1][path[^1]] is null || !chain[^1].Remove(path[^1]))
            return;
        for (var i = chain.Count - 1; i > 0 && chain[i].Count == 0; i--)
            chain[i - 1].Remove(path[i - 1]);
    }

    /// <summary>The columns whose value differs between two versions of an object, in column order.</summary>
    private static List<string> ChangedPaths(JsonNode before, JsonNode after, IReadOnlyList<string> columns, string[][] paths)
    {
        var changed = new List<string>();
        for (var c = 0; c < paths.Length; c++)
        {
            if (!JsonNode.DeepEquals(NodeAt(before, paths[c]), NodeAt(after, paths[c])))
                changed.Add(columns[c]);
        }

        return changed;
    }

    private static JsonNode? NodeAt(JsonNode node, string[] path)
    {
        JsonNode? value = node;
        foreach (var segment in path)
            value = value is JsonObject o ? o[segment] : null;
        return value;
    }

    private static string? Name(JsonElement json) =>
        json.ValueKind == JsonValueKind.Object && json.TryGetProperty("name", out var name) && name.ValueKind == JsonValueKind.String ? name.GetString() : null;

    private static string? Name(JsonObject node) => node["name"] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    private static string KindLabel(ElementSummary summary) => summary.Kind == "custom" && summary.Type is { } type ? ModelPages.CustomKindPrefix + type : summary.Kind;

    private static string? Empty(string? text) => string.IsNullOrEmpty(text) ? null : text;

    /// <summary>Whether a value is an uppercase ULID (26 Crockford base-32 characters, the first at most <c>7</c>), as the API checks ids.</summary>
    private static bool IsId(string value)
    {
        if (value.Length != 26 || value[0] is < '0' or > '7')
            return false;
        foreach (var c in value)
        {
            if (!(c is >= '0' and <= '9' || c is >= 'A' and <= 'Z' && c is not ('I' or 'L' or 'O' or 'U')))
                return false;
        }

        return true;
    }

    private static (IReadOnlyList<string> Columns, IReadOnlyList<InputRow> Rows) ReadCsv(string content, bool listRows)
    {
        var records = CsvCells.Parse(content.StartsWith('﻿') ? content[1..] : content, out var problem);
        if (problem is not null)
            throw new FormatException(problem);
        if (records.Count == 0 || records[0] is [{ IsEmpty: true }])
            throw new FormatException("The file is empty: its first line names the columns, starting with @id.");
        var header = records[0].Select(f => f.Text).ToList();
        if (header is [var only] && only.Contains(';', StringComparison.Ordinal) && !header.Contains(IdColumn, StringComparer.Ordinal))
            throw new FormatException("The file looks separated by semicolons (;). A rows file is separated by commas: save it again as CSV with commas.");
        var system = SystemColumns(header, listRows);
        var fields = header.Select((h, i) => (h, i)).Where(x => !system.Contains(x.i)).ToList();
        var columns = fields.Select(f => f.h).ToList();
        var rows = new List<InputRow>();
        var number = 0;
        for (var r = 1; r < records.Count; r++)
        {
            var record = records[r];
            number++; // every line after the header counts, blank or not, so a row number is the line's position among the data lines
            if (record is [{ IsEmpty: true }])
                continue; // a blank line
            if (record.Count != header.Count)
                throw new FormatException(string.Create(CultureInfo.InvariantCulture, $"Line {r + 1} has {record.Count} cells for {header.Count} columns."));
            var cells = fields.Select(f => record[f.i] is { Quoted: true } quoted && quoted.Text.Length > 0 && quoted.Text[0] is '[' or '{'
                ? new Cell(CsvCells.Value(quoted), quoted.Text)
                : new Cell(CsvCells.Value(record[f.i]), null)).ToArray();
            string? Text(string column) => header.IndexOf(column) is var at and >= 0 ? record[at].Text : null;
            if (record.All(f => f.IsEmpty))
                continue; // a row of empty cells (a spreadsheet's trailing rows)
            rows.Add(new InputRow(number, Text(IdColumn), Text(ParentColumn), Text(HashColumn), cells));
        }

        return (columns, rows);
    }

    /// <summary>The positions of the system columns, after the header checks that concern them.</summary>
    private static HashSet<int> SystemColumns(IReadOnlyList<string> header, bool listRows)
    {
        if (!header.Contains(IdColumn, StringComparer.Ordinal))
            throw new FormatException("The header has no @id column.");
        if (listRows && !header.Contains(ParentColumn, StringComparer.Ordinal))
            throw new FormatException("List rows need a @parent column: the id of the element that holds each item.");
        var positions = new HashSet<int>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < header.Count; i++)
        {
            if (!header[i].StartsWith('@'))
                continue;
            if (header[i] is not (IdColumn or HashColumn) && !(listRows && header[i] == ParentColumn))
                throw new FormatException($"'{header[i]}' is not a column of {(listRows ? "list" : "element")} rows: the system columns are {(listRows ? "@id, @parent and @hash" : "@id and @hash")}.");
            if (!seen.Add(header[i]))
                throw new FormatException($"The column '{header[i]}' appears twice.");
            positions.Add(i);
        }

        return positions;
    }

    private static (IReadOnlyList<string> Columns, IReadOnlyList<InputRow> Rows) ReadJson(string content, string kind, string? list)
    {
        JsonElement root;
        try
        {
            using var document = JsonDocument.Parse(content);
            root = document.RootElement.Clone();
        }
        catch (JsonException ex)
        {
            throw new FormatException("The rows are not JSON: " + ex.Message);
        }

        if (root.ValueKind != JsonValueKind.Object)
            throw new FormatException("The rows are a JSON object: { \"kind\", \"list\", \"columns\": [...], \"rows\": [...] }.");
        if (root.TryGetProperty("kind", out var k) && k.ValueKind != JsonValueKind.Null && (k.ValueKind != JsonValueKind.String || k.GetString() != kind))
            throw new FormatException($"The rows are of kind {k}, not {kind}.");
        if (root.TryGetProperty("list", out var l) && l.ValueKind != JsonValueKind.Null && (l.ValueKind != JsonValueKind.String || l.GetString() != list))
            throw new FormatException(list is null ? $"The rows are list rows ({l}); import them with list={l}." : $"The rows are of list {l}, not {list}.");
        if (!root.TryGetProperty("columns", out var c) || c.ValueKind != JsonValueKind.Array || c.EnumerateArray().Any(e => e.ValueKind != JsonValueKind.String))
            throw new FormatException("columns is required: the column names, starting with @id.");
        if (!root.TryGetProperty("rows", out var r) || r.ValueKind != JsonValueKind.Array)
            throw new FormatException("rows is required: an array of row objects.");
        var header = c.EnumerateArray().Select(e => e.GetString()!).ToList();
        var system = SystemColumns(header, list is not null);
        var columns = header.Where((_, i) => !system.Contains(i)).ToList();
        var known = header.ToHashSet(StringComparer.Ordinal);
        var rows = new List<InputRow>();
        var number = 0;
        foreach (var row in r.EnumerateArray())
        {
            number++;
            if (row.ValueKind != JsonValueKind.Object)
                throw new FormatException(string.Create(CultureInfo.InvariantCulture, $"Row {number} is not an object."));
            foreach (var property in row.EnumerateObject())
            {
                if (!known.Contains(property.Name))
                    throw new FormatException(string.Create(CultureInfo.InvariantCulture, $"Row {number} has '{property.Name}', which columns does not list."));
            }

            string? Text(string column)
            {
                if (!row.TryGetProperty(column, out var value) || value.ValueKind == JsonValueKind.Null)
                    return null;
                return value.ValueKind == JsonValueKind.String ? value.GetString()
                    : throw new FormatException(string.Create(CultureInfo.InvariantCulture, $"Row {number}: {column} is text."));
            }

            var cells = columns.Select(column => new Cell(row.TryGetProperty(column, out var value) ? value : default, null)).ToArray();
            rows.Add(new InputRow(number, Text(IdColumn), Text(ParentColumn), Text(HashColumn), cells));
        }

        return (columns, rows);
    }
}
