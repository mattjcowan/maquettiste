using System.Text;
using System.Text.Json;

namespace Maquettiste.Engine.Loading;

/// <summary>
/// The typed CSV cell rules shared by a seed's rows file (<see cref="SeedCsv"/>) and the model's row sets (<see cref="ModelRows"/>):
/// comma separated, RFC 4180 quoting, LF on write (CR ignored on read). A quoted cell is text, except that quoted text starting with
/// <c>[</c> or <c>{</c> that parses as a JSON array or object reads as that array or object (the writer quotes arrays and objects); an
/// unquoted cell is a JSON number, <c>true</c>, <c>false</c>, an array or an object when it parses as one, else text; an empty unquoted
/// cell is no value. The writer quotes text whenever its unquoted form would read back as anything else.
/// </summary>
internal static class CsvCells
{
    /// <summary>The encoding written: UTF-8 without a byte order mark.</summary>
    public static readonly UTF8Encoding Utf8 = new(false);

    private static readonly JsonSerializerOptions Canonical = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>One cell as read: its text and whether it was quoted.</summary>
    /// <param name="Text">The text, quotes removed.</param>
    /// <param name="Quoted">Whether the cell was quoted.</param>
    public readonly record struct Field(string Text, bool Quoted)
    {
        /// <summary>Whether the cell is a blank line's only cell (an empty unquoted cell).</summary>
        public bool IsEmpty => Text.Length == 0 && !Quoted;
    }

    /// <summary>Splits text into records of cells; a byte order mark is the caller's to strip.</summary>
    /// <param name="text">The text.</param>
    /// <param name="problem">Why the text is not CSV (it ends inside a quoted cell); <see langword="null"/> when it is.</param>
    /// <returns>The records, a blank line being one record of one empty unquoted cell.</returns>
    public static List<List<Field>> Parse(string text, out string? problem)
    {
        problem = null;
        var records = new List<List<Field>>();
        var record = new List<Field>();
        var field = new StringBuilder();
        var quoted = false;
        var inQuotes = false;
        var i = 0;
        var any = false;
        while (i < text.Length)
        {
            var c = text[i];
            if (inQuotes)
            {
                if (c == '"')
                {
                    if (i + 1 < text.Length && text[i + 1] == '"')
                    {
                        field.Append('"');
                        i += 2;
                        continue;
                    }

                    inQuotes = false;
                    i++;
                    continue;
                }

                field.Append(c);
                i++;
                continue;
            }

            switch (c)
            {
                case '"' when field.Length == 0 && !quoted:
                    inQuotes = quoted = true;
                    any = true;
                    break;
                case ',':
                    record.Add(new Field(field.ToString(), quoted));
                    field.Clear();
                    quoted = false;
                    any = true;
                    break;
                case '\r':
                    break;
                case '\n':
                    record.Add(new Field(field.ToString(), quoted));
                    records.Add(record);
                    record = [];
                    field.Clear();
                    quoted = false;
                    any = false;
                    break;
                default:
                    field.Append(c);
                    any = true;
                    break;
            }

            i++;
        }

        if (inQuotes)
        {
            problem = "The rows file ends inside a quoted cell.";
            return records;
        }

        if (any || field.Length > 0)
        {
            record.Add(new Field(field.ToString(), quoted));
            records.Add(record);
        }

        return records;
    }

    /// <summary>The JSON value a cell stands for: null for an empty unquoted cell.</summary>
    /// <param name="field">The cell.</param>
    /// <returns>The value.</returns>
    public static JsonElement Value(Field field)
    {
        if (field.Quoted)
            return field.Text.Length > 0 && field.Text[0] is '[' or '{' && Typed(field.Text) is { } structured
                ? structured
                : JsonSerializer.SerializeToElement(field.Text);
        if (field.Text.Length == 0)
            return JsonSerializer.SerializeToElement<object?>(null);
        if (Typed(field.Text) is { } typed)
            return typed;
        return JsonSerializer.SerializeToElement(field.Text);
    }

    /// <summary>The cell text of a value: empty for null or undefined.</summary>
    /// <param name="value">The value.</param>
    /// <returns>The text, quoted as the rules need.</returns>
    public static string Cell(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.Undefined or JsonValueKind.Null => "",
        JsonValueKind.String => Quote(value.GetString()!, force: false),
        JsonValueKind.Number => value.GetRawText(),
        JsonValueKind.True => "true",
        JsonValueKind.False => "false",
        _ => Quote(JsonSerializer.Serialize(value, Canonical), force: false, json: true),
    };

    /// <summary>
    /// A cell's text: quoted when it holds a comma, a quote or a line break, or (for text) when it is empty or would read back as a
    /// number, a boolean, an array or an object.
    /// </summary>
    /// <param name="text">The text.</param>
    /// <param name="force">Always quote.</param>
    /// <param name="json">The text is JSON array or object text (never quoted only for reading back as JSON).</param>
    /// <returns>The cell text.</returns>
    public static string Quote(string text, bool force, bool json = false)
    {
        var must = force || text.IndexOfAny([',', '"', '\n', '\r']) >= 0 || (!json && (text.Length == 0 || Typed(text) is not null));
        return must ? "\"" + text.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"" : text;
    }

    /// <summary>The JSON value an unquoted cell stands for, when it is a number, a boolean, an array or an object.</summary>
    private static JsonElement? Typed(string text)
    {
        var first = text[0];
        if (!(first is '-' or '[' or '{' or 't' or 'f' or (>= '0' and <= '9')))
            return null;
        try
        {
            using var document = JsonDocument.Parse(text);
            var root = document.RootElement;
            return root.ValueKind is JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False or JsonValueKind.Array or JsonValueKind.Object
                ? root.Clone()
                : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
