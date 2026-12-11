using System.Globalization;
using System.Text;
using System.Text.Json;
using Maquettiste.Engine.Model;

namespace Maquettiste.Engine.Loading;

/// <summary>
/// The CSV form of a seed's rows (<c>rowsFrom</c>, 2026-10-07): a header of <c>@id</c> and the seed's column ids, then one row per line,
/// UTF-8 without a byte order mark, LF line ends, comma separated, RFC 4180 quoting. A cell keeps its JSON type: a quoted cell is always
/// text; an unquoted one is a JSON number, <c>true</c>, <c>false</c>, an array or an object when it parses as one, else text; an empty
/// unquoted cell is null; an array or an object is written as quoted JSON text and read back as JSON (so a text cell that is itself
/// valid JSON array or object text reads as that array or object). The writer quotes text whenever its unquoted form would read back
/// as anything else, so the same rows always give the same bytes and a read gives back the rows written. The cell rules are
/// <see cref="CsvCells"/>, shared with the model's row sets.
/// </summary>
public static class SeedCsv
{
    /// <summary>Writes rows in the canonical CSV form.</summary>
    /// <param name="columns">The seed's columns, in order.</param>
    /// <param name="rows">The rows.</param>
    /// <returns>The bytes.</returns>
    public static byte[] Write(IReadOnlyList<string> columns, IReadOnlyList<SeedRow> rows)
    {
        ArgumentNullException.ThrowIfNull(columns);
        ArgumentNullException.ThrowIfNull(rows);
        var text = new StringBuilder();
        text.Append("@id");
        foreach (var column in columns)
            text.Append(',').Append(CsvCells.Quote(column, force: false));
        text.Append('\n');
        foreach (var row in rows)
        {
            text.Append(CsvCells.Quote(row.Id, force: false));
            for (var k = 0; k < columns.Count; k++)
                text.Append(',').Append(k < row.Values.Count ? CsvCells.Cell(row.Values[k]) : "");
            text.Append('\n');
        }

        return CsvCells.Utf8.GetBytes(text.ToString());
    }

    /// <summary>Reads rows written by <see cref="Write"/> (or by hand, or by a spreadsheet saved as CSV).</summary>
    /// <param name="text">The file's text.</param>
    /// <param name="columns">The seed's columns: the header must name exactly these (in any order) after <c>@id</c>.</param>
    /// <param name="problem">Why the file could not be read; <see langword="null"/> when it was.</param>
    /// <returns>The rows, cells in the seed's column order (trailing nulls dropped).</returns>
    public static IReadOnlyList<SeedRow> Read(string text, IReadOnlyList<string> columns, out string? problem)
    {
        ArgumentNullException.ThrowIfNull(text);
        ArgumentNullException.ThrowIfNull(columns);
        problem = null;
        var records = CsvCells.Parse(text.StartsWith('﻿') ? text[1..] : text, out var parseProblem);
        if (parseProblem is not null)
        {
            problem = parseProblem;
            return [];
        }

        if (records.Count == 0)
        {
            problem = "The rows file is empty: its first line names @id and the seed's columns.";
            return [];
        }

        var header = records[0].Select(f => f.Text).ToList();
        if (header.Count == 0 || header[0] != "@id")
        {
            problem = "The first column of the rows file is not @id.";
            return [];
        }

        var position = new int[columns.Count];
        for (var k = 0; k < columns.Count; k++)
        {
            position[k] = header.IndexOf(columns[k], 1);
            if (position[k] < 0)
            {
                problem = $"The rows file has no column '{columns[k]}', which the seed lists.";
                return [];
            }
        }

        if (header.Skip(1).FirstOrDefault(h => !columns.Contains(h, StringComparer.Ordinal)) is { } extra)
        {
            problem = $"The rows file has a column '{extra}' the seed does not list.";
            return [];
        }

        var rows = new List<SeedRow>(records.Count - 1);
        for (var r = 1; r < records.Count; r++)
        {
            var record = records[r];
            if (record.Count == 1 && record[0].Text.Length == 0 && !record[0].Quoted)
                continue; // a blank line
            if (record.Count != header.Count)
            {
                problem = $"Line {(r + 1).ToString(CultureInfo.InvariantCulture)} of the rows file has {record.Count.ToString(CultureInfo.InvariantCulture)} cells for {header.Count.ToString(CultureInfo.InvariantCulture)} columns.";
                return [];
            }

            var values = new JsonElement[columns.Count];
            for (var k = 0; k < columns.Count; k++)
                values[k] = CsvCells.Value(record[position[k]]);
            var count = values.Length;
            while (count > 0 && values[count - 1].ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
                count--;
            rows.Add(new SeedRow { Id = record[0].Text, Values = values[..count] });
        }

        return rows;
    }
}
