// Find and replace across many elements (bulk-editing-design.md section 5). Pure: the replacement of one text, and the changes a
// row set gets, as rows the rows import takes back. Only text cells change; `@` columns, ids and references never do, because
// references between elements are ids and a name or a description is plain text.
import type { RowSetJson } from "./rows";

export interface FindOptions {
  find: string;
  replace: string;
  matchCase: boolean;
  wholeWord: boolean;
}

/** One replaced cell: the element (and, for a list row, the item), the column, before and after. */
export interface Replacement {
  kind: string;
  list: string;
  id: string;
  parent: string | null;
  column: string;
  before: string;
  after: string;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The pattern for the options: literal text, any case unless Match case, and whole words only with Whole word. */
export function patternOf(o: Pick<FindOptions, "find" | "matchCase" | "wholeWord">): RegExp | null {
  if (!o.find) return null;
  const body = escape(o.find);
  // A whole word: no letter, digit or underscore just before or after (any script's letters count).
  const source = o.wholeWord ? `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])` : body;
  return new RegExp(source, o.matchCase ? "gu" : "giu");
}

/** The text with every match replaced, or null when nothing matches. The replacement is literal (no `$1`). */
export function replaceText(text: string, o: FindOptions): string | null {
  const pattern = patternOf(o);
  if (!pattern) return null;
  let found = false;
  const out = text.replace(pattern, () => {
    found = true;
    return o.replace;
  });
  return found && out !== text ? out : null;
}

/** An element id (a ULID): never changed, even when it holds the text. */
const ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
/** A reference written by qualified name in a rows file (`@entity:Billing.Invoice`). */
const QUALIFIED = /^@[a-z-]+:/;

/** Whether a cell is plain text find and replace may change: a string that is no id and no reference. */
export const isTextCell = (column: string, value: unknown): value is string =>
  !column.startsWith("@") && typeof value === "string" && !ID.test(value) && !QUALIFIED.test(value);

/** The replacements in a row set's chosen columns. */
export function findInSet(set: RowSetJson, columns: readonly string[], o: FindOptions): Replacement[] {
  const out: Replacement[] = [];
  const list = set.list ?? "";
  for (const row of set.rows) {
    for (const column of columns) {
      const value = row[column];
      if (!isTextCell(column, value)) continue;
      const after = replaceText(value, o);
      if (after === null) continue;
      out.push({
        kind: set.kind,
        list,
        id: String(row["@id"] ?? ""),
        parent: list ? String(row["@parent"] ?? "") : null,
        column,
        before: value,
        after,
      });
    }
  }
  return out;
}

/**
 * The row sets that carry the replacements back: one row per changed element or item with `@id`, `@parent` (list rows), `@hash` as
 * read (a row whose element changed since is refused) and only the columns it changes. Rows that change the same columns share a
 * set; a row never sends a column it does not change, since an empty cell there would remove what lies below it.
 */
export function replacementSets(set: RowSetJson, replacements: readonly Replacement[]): RowSetJson[] {
  const list = set.list ?? "";
  const mine = replacements.filter((r) => r.kind === set.kind && r.list === list);
  if (!mine.length) return [];
  const key = (id: unknown, parent: unknown) => `${String(parent ?? "")}/${String(id ?? "")}`;
  const byRow = new Map<string, Record<string, string>>();
  for (const r of mine) {
    const k = key(r.id, r.parent);
    byRow.set(k, { ...(byRow.get(k) ?? {}), [r.column]: r.after });
  }
  const system = ["@id", ...(list ? ["@parent"] : []), "@hash"];
  const sets = new Map<string, RowSetJson>();
  for (const row of set.rows) {
    const changed = byRow.get(key(row["@id"], list ? row["@parent"] : null));
    if (!changed) continue;
    const columns = Object.keys(changed);
    const signature = JSON.stringify(columns);
    let out = sets.get(signature);
    if (!out) {
      out = { kind: set.kind, ...(list ? { list } : {}), columns: [...system, ...columns], rows: [] };
      sets.set(signature, out);
    }
    out.rows.push({ "@id": row["@id"], ...(list ? { "@parent": row["@parent"] } : {}), "@hash": row["@hash"], ...changed });
  }
  return [...sets.values()];
}

/** The text columns to search: the chosen ones that the set has (name, description, and any others typed). */
export function searchColumns(set: Pick<RowSetJson, "columns">, chosen: readonly string[]): string[] {
  return chosen.filter((c) => !c.startsWith("@") && set.columns.includes(c));
}

/** "name, description, label" typed in a box: the column paths, trimmed, without duplicates or `@` columns. */
export function parseColumns(text: string): string[] {
  return [
    ...new Set(
      text
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith("@")),
    ),
  ];
}
