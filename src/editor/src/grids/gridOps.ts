// The row operations the attribute grid and the column grid share (docs/engineering/bulk-editing-design.md, "Grids"), pure:
// reading pasted text (tab-separated, else comma-separated) and mapping it to columns by name or by position, yes/no text,
// unique names for copies, moving rows up and down (by key or by drag), the rule for a yes/no key on many rows, the range
// selection, and the sentences of the notices. The cell reading and the writing into the document stay with each grid.
import { parseDelimited, toTsv } from "@/workspaces/reference-data/rowsModel";

export interface PasteColumn {
  /** The field name (`displayName`). */
  key: string;
  /** The label in the header (`Display name`). */
  label: string;
}

export interface MappedPaste {
  /** The data rows (the header line is not among them). */
  rows: string[][];
  /** The column each cell of a row goes to, by key; null when no column takes it (an unknown header name, or past the last column). */
  keys: (string | null)[];
  /** Whether the first line named columns. */
  header: boolean;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Whether a line is a header: every filled cell is a column's label or field name, none names the same column twice, and there are at
 * least two of them (a line of one cell counts only when the whole paste is one column wide). A data row that has one cell naming a
 * column and others that do not is data.
 */
function namesColumns(line: readonly string[], columns: readonly PasteColumn[], oneColumn = false): boolean {
  const byName = new Map<string, string>();
  for (const c of columns) {
    byName.set(norm(c.key), c.key);
    byName.set(norm(c.label), c.key);
  }
  const filled = line.filter((c) => c.trim() !== "");
  if (filled.length < (oneColumn ? 1 : 2)) return false;
  const keys = filled.map((c) => byName.get(norm(c)));
  return keys.every((k) => k !== undefined) && new Set(keys).size === keys.length;
}

/** The rows with a filled cell: a blank line in the middle of a paste adds no row. */
const withoutBlankLines = (matrix: string[][]): string[][] => matrix.filter((row) => row.some((c) => c.trim() !== ""));

/**
 * Pasted text as rows of cells: tab-separated when any line has a tab (what a spreadsheet and this grid copy). Without tabs it is
 * comma-separated only when the first line names columns or there are several lines with the same number of cells (a column copied from a spreadsheet is several one-cell lines); else it is
 * one cell (a text with commas in it pasted into one cell stays one cell). Blank lines are skipped.
 */
export function parsePasteText(text: string, columns: readonly PasteColumn[]): string[][] {
  if (text.includes("\t")) return withoutBlankLines(parseDelimited(text, "\t"));
  const csv = withoutBlankLines(parseDelimited(text, ","));
  const same = csv.length > 1 && csv.every((r) => r.length === csv[0].length);
  if (csv.length > 0 && (same || (csv[0].length > 1 && namesColumns(csv[0], columns)))) return csv;
  return text.trim() === "" ? [] : [[text.replace(/\r?\n$/, "")]];
}

/**
 * Reads pasted text for `columns` (the visible ones, in order). A first line that names the columns (by label or field name, any
 * case) maps by name and is not a row; otherwise the cells go by position from column `from` (the focused one).
 */
export function mapPaste(text: string, columns: readonly PasteColumn[], from: number): MappedPaste {
  const matrix = parsePasteText(text, columns);
  const oneColumn = matrix.every((r) => r.length === 1);
  if (matrix.length > 1 && namesColumns(matrix[0], columns, oneColumn)) {
    const byName = new Map<string, string>();
    for (const c of columns) {
      byName.set(norm(c.key), c.key);
      byName.set(norm(c.label), c.key);
    }
    return { rows: matrix.slice(1), keys: matrix[0].map((h) => byName.get(norm(h)) ?? null), header: true };
  }
  const width = matrix.reduce((n, r) => Math.max(n, r.length), 0);
  return { rows: matrix, keys: Array.from({ length: width }, (_, i) => columns[from + i]?.key ?? null), header: false };
}

/** The selected rows as tab-separated text with a header line of the columns' names (Ctrl+C). */
export function copyText(labels: readonly string[], rows: readonly (readonly string[])[]): string {
  return toTsv([labels, ...rows]);
}

/** Yes/no text: true, false, or undefined for text that is neither (a cell left out). Empty is no. */
export function parseYesNo(text: string): boolean | undefined {
  const t = text.trim().toLowerCase();
  if (["yes", "y", "true", "1", "x", "t"].includes(t)) return true;
  if (["no", "n", "false", "0", "f", ""].includes(t)) return false;
  return undefined;
}

export const yesNo = (value: boolean): string => (value ? "yes" : "no");

/** `name` when free, else `name2`, `name3`, ... (case-insensitive against `taken`). */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((n) => n.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const base = name.replace(/\d+$/, "") || name;
  for (let n = 2; ; n++) if (!used.has(`${base}${n}`.toLowerCase())) return `${base}${n}`;
}

/** Space on a yes/no column over many rows: all yes, unless every one is yes already (then all no). */
export function toggleTarget(values: readonly boolean[]): boolean {
  return !values.every(Boolean);
}

/**
 * Alt+Up and Alt+Down: the selected items move one place, stopping at the edge. Returns the new list, or null when nothing moves.
 */
export function moveSelected<T>(list: readonly T[], isSelected: (item: T) => boolean, delta: -1 | 1): T[] | null {
  const out = [...list];
  let moved = false;
  const order = delta < 0 ? out.map((_, i) => i) : out.map((_, i) => out.length - 1 - i);
  for (const i of order) {
    const j = i + delta;
    if (!isSelected(out[i]) || j < 0 || j >= out.length || isSelected(out[j])) continue;
    [out[i], out[j]] = [out[j], out[i]];
    moved = true;
  }
  return moved ? out : null;
}

/** A drag: the selected items go to where row `to` is (after it when they came from above it). Null when nothing moves. */
export function dragMove<T>(list: readonly T[], isSelected: (item: T) => boolean, to: number): T[] | null {
  const target = list[to];
  if (target === undefined || isSelected(target)) return null;
  const moving = list.filter(isSelected);
  if (!moving.length) return null;
  const firstFrom = list.findIndex(isSelected);
  const rest = list.filter((x) => !isSelected(x));
  const at = rest.indexOf(target) + (firstFrom < to ? 1 : 0);
  const out = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  return out.every((x, i) => x === list[i]) ? null : out;
}

/** The range selection of rows: one anchor, and the rows picked by a click, Shift, Ctrl/Cmd or the arrows. */
export interface RowSelection {
  anchor: number;
  rows: ReadonlySet<number>;
}

export const selectOne = (row: number): RowSelection => ({ anchor: row, rows: new Set([row]) });

export function selectRange(sel: RowSelection, to: number): RowSelection {
  const [a, b] = sel.anchor <= to ? [sel.anchor, to] : [to, sel.anchor];
  return { anchor: sel.anchor, rows: new Set(Array.from({ length: b - a + 1 }, (_, i) => a + i)) };
}

export function toggleRow(sel: RowSelection, row: number): RowSelection {
  const rows = new Set(sel.rows);
  if (rows.has(row) && rows.size > 1) rows.delete(row);
  else rows.add(row);
  return { anchor: row, rows };
}

/** The selected rows in order, only those that exist; the active row when none is left. */
export function selectedRows(sel: RowSelection, count: number, active: number): number[] {
  const rows = [...sel.rows].filter((r) => r >= 0 && r < count).sort((a, b) => a - b);
  return rows.length ? rows : count > active && active >= 0 ? [active] : [];
}

const rowsText = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;

/** The notice after a paste: what changed, what was left out, and what is read-only. */
export function pasteNotice(r: { changed: number; added: number; leftOut: number; readOnly: number }): { text: string; error: boolean } {
  const parts = [`Pasted ${rowsText(r.changed + r.added)}${r.added ? `, ${r.added} new` : ""}.`];
  if (r.leftOut) parts.push(`${r.leftOut} ${r.leftOut === 1 ? "cell was" : "cells were"} left out.`);
  if (r.readOnly) parts.push(`${rowsText(r.readOnly)} could not change (read-only).`);
  return { text: parts.join(" "), error: r.leftOut > 0 || r.readOnly > 0 };
}

/** The notice when some selected rows are read-only and an action left them as they were. */
export const readOnlyNotice = (action: string, n: number): string => `${action}: ${rowsText(n)} read-only, left as ${n === 1 ? "it was" : "they were"}.`;
