// The table view of many elements (bulk-editing-design.md section 4): rows of one kind, or of one list of it, read in pages, and
// the cells edited in it kept as pending changes until Review changes sends them through the rows import. Pure.
import type { KindField } from "./kindFields";
import type { RowSetJson } from "./rows";

export type TableRow = Record<string, unknown>;

/** The table's tab: what it shows. A domain of null is the whole model. */
export interface TableTarget {
  domain: string | null;
  kind: string;
  list: string;
}

/** The tab id of a table view: `rows|<domain or *>|<kind>|<list>` (a kind may hold a colon: `custom:<type>`). */
export function tableTabId(t: TableTarget): string {
  return `rows|${t.domain ?? "*"}|${t.kind}|${t.list}`;
}

export function parseTableTabId(id: string): TableTarget | null {
  const parts = id.split("|");
  if (parts.length !== 4 || parts[0] !== "rows" || !parts[2]) return null;
  return { domain: parts[1] === "*" ? null : parts[1], kind: parts[2], list: parts[3] };
}

/** The tab that opens a table view of a kind (and optionally one of its lists) in a domain, or in the whole model. */
export const openTableTarget = (t: TableTarget) => ({ id: tableTabId(t), kind: "rows" as const });

export const isTableTabId = (id: string): boolean => id.startsWith("rows|");

/** A row's key: its id, or for a list row its holding element's id and its own. */
export const rowKey = (row: TableRow, list: string): string =>
  list ? `${String(row["@parent"] ?? "")}/${String(row["@id"] ?? "")}` : String(row["@id"] ?? "");

/** Edited cells by row key, each with its new value (null: no value). */
export type Pending = ReadonlyMap<string, Readonly<Record<string, unknown>>>;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The pending changes with one cell set; a value equal to the row as read drops the edit. */
export function editCell(pending: Pending, row: TableRow, key: string, column: string, value: unknown): Pending {
  const next = new Map(pending);
  const cells = { ...(next.get(key) ?? {}) };
  if (same(value, row[column])) delete cells[column];
  else cells[column] = value ?? null;
  if (Object.keys(cells).length) next.set(key, cells);
  else next.delete(key);
  return next;
}

/** How many cells are edited. */
export const pendingCells = (pending: Pending): number => [...pending.values()].reduce((n, cells) => n + Object.keys(cells).length, 0);

/** The value a cell shows: as read, or as edited. */
export function cellValue(pending: Pending, row: TableRow, key: string, column: string): unknown {
  const cells = pending.get(key);
  return cells && column in cells ? cells[column] : row[column];
}

/**
 * The row sets that carry the pending changes back: the changed rows only, with `@id`, `@parent` (list rows) and `@hash` as read (so a
 * row whose element changed since is refused), each row with only the columns it edited. Rows that edited the same columns share a
 * set; a row never sends a column it did not edit, since an empty cell there would remove what lies below it (a description held
 * in a file, say). The import takes up to 100 sets in one change.
 */
export function pendingSets(kind: string, list: string, rows: readonly TableRow[], pending: Pending): RowSetJson[] {
  const sets = new Map<string, RowSetJson>();
  const system = ["@id", ...(list ? ["@parent"] : []), "@hash"];
  for (const row of rows) {
    const cells = pending.get(rowKey(row, list));
    if (!cells) continue;
    const columns = Object.keys(cells);
    if (!columns.length) continue;
    const signature = JSON.stringify(columns);
    let set = sets.get(signature);
    if (!set) {
      set = { kind, ...(list ? { list } : {}), columns: [...system, ...columns], rows: [] };
      sets.set(signature, set);
    }
    const r: TableRow = { "@id": row["@id"], ...(list ? { "@parent": row["@parent"] } : {}), "@hash": row["@hash"] };
    for (const c of columns) if (cells[c] !== undefined && cells[c] !== null) r[c] = cells[c];
    set.rows.push(r);
  }
  return [...sets.values()];
}

/** The most row sets one import takes. */
export const MAX_SETS = 100;

/** Rows appended from a page read while the table was in use: the latest state keeps its pending edits; only rows and next change. */
export function appendPage<T extends { rows: TableRow[]; next: string | null }>(
  latest: T,
  page: { rows: TableRow[]; next?: string | null },
  cursor: string,
): T {
  // A page answers the cursor it was asked with; a table that moved on (read again, another kind) ignores it.
  if (latest.next !== cursor) return latest;
  return { ...latest, rows: [...latest.rows, ...page.rows], next: page.next ?? null };
}

/**
 * The rows read again after a refused apply: each row with its new values and hash, and the pending edits kept for the rows that
 * are still there (shown over the new values); edits of rows that are gone are dropped.
 */
export function rereadRows(fresh: readonly TableRow[], pending: Pending, list: string): { rows: TableRow[]; pending: Pending; dropped: number } {
  const keys = new Set(fresh.map((r) => rowKey(r, list)));
  const kept = new Map([...pending].filter(([key]) => keys.has(key)));
  return { rows: [...fresh], pending: kept, dropped: pending.size - kept.size };
}

/** What a column holds, for reading typed text: from the kind's schema for a top-level member, else from a value read. */
export type CellType = "text" | "number" | "boolean" | "json";

export function columnType(column: string, fields: readonly KindField[] | undefined, rows: readonly TableRow[]): CellType | null {
  const field = fields?.find((f) => f.name === column);
  if (field) return field.type === "number" ? "number" : field.type === "boolean" ? "boolean" : "text";
  if (column === "tags" || column === "stereotypes") return "json";
  for (const row of rows) {
    const v = row[column];
    if (v === undefined || v === null) continue;
    return typeof v === "string" ? "text" : typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : "json";
  }
  return null;
}

/** A cell as text: text as it is, anything else as JSON; no value is empty. */
export function formatCell(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;

/**
 * The value typed text stands for. Empty is no value. The column's type decides first (a text column keeps `2024` as text); without
 * one, the cell's own value does. A number, yes or no, a list or an object is read as one when the text is one, else kept as text
 * (the import then says why). Only a column with no type and no value read anywhere reads text as the rows file reads an unquoted
 * cell: a number, true, false, an array or an object when it is one, else text.
 */
export function parseCell(text: string, original: unknown, type: CellType | null = null): unknown {
  if (text === "") return null;
  const kind: CellType | null =
    type ??
    (original === undefined || original === null
      ? null
      : typeof original === "string"
        ? "text"
        : typeof original === "number"
          ? "number"
          : typeof original === "boolean"
            ? "boolean"
            : "json");
  if (kind === "text") return text;
  const trimmed = text.trim();
  if (kind === "number") return NUMBER.test(trimmed) ? Number(trimmed) : text;
  if (kind === "boolean") return /^(true|yes)$/i.test(trimmed) ? true : /^(false|no)$/i.test(trimmed) ? false : text;
  if (kind === "json") {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return text;
    }
  }
  if (NUMBER.test(trimmed)) return Number(trimmed);
  if (trimmed === "true" || trimmed === "false") return trimmed === "true";
  if (/^[[{]/.test(trimmed)) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}

/** One cell edit at (row index, column). */
export interface CellEdit {
  row: number;
  column: string;
  value: unknown;
}

/** Fill down: the first row's value of each column in the range, given to the rows below it. */
export function fillDown(
  rows: readonly TableRow[],
  value: (row: TableRow, column: string) => unknown,
  columns: readonly string[],
  from: number,
  to: number,
): CellEdit[] {
  const top = Math.min(from, to);
  const bottom = Math.min(Math.max(from, to), rows.length - 1);
  const edits: CellEdit[] = [];
  for (const column of columns) {
    const v = value(rows[top], column);
    for (let r = top + 1; r <= bottom; r++) edits.push({ row: r, column, value: v ?? null });
  }
  return edits;
}

/** A pasted block of text at (row, column): cells past the last row or column are dropped; the table never adds rows. */
export function pasteEdits(
  rows: readonly TableRow[],
  columns: readonly string[],
  at: { row: number; col: number },
  matrix: readonly (readonly string[])[],
  parse: (text: string, row: TableRow, column: string) => unknown,
): CellEdit[] {
  const edits: CellEdit[] = [];
  matrix.forEach((cells, r) => {
    const index = at.row + r;
    if (index >= rows.length) return;
    cells.forEach((text, c) => {
      const column = columns[at.col + c];
      if (!column) return;
      edits.push({ row: index, column, value: parse(text, rows[index], column) });
    });
  });
  return edits;
}
