// The column grid's edits on many rows, pure (each mutates the table's file document the way the grid's one write hands it, so each
// user action is one save and one undo step): a paste, duplicate, move, drag and the Null flag on many columns. A column is its
// entry in the file by id (columnEdits.ts); a column the file has no entry for is read-only here and left as it is.
import type { ColumnView } from "@/api/types";
import { BUILTIN_TYPES } from "@/model/model";
import { dragMove, moveSelected, parseYesNo, uniqueName, yesNo, type MappedPaste } from "@/grids/gridOps";
import { columnFieldProblem, columnText, setColumnField, type ColumnField } from "./columnEdits";

type Json = Record<string, unknown>;

const entriesOf = (doc: Json): Json[] => (Array.isArray(doc.columns) ? (doc.columns as Json[]) : []);

export interface ColumnPasteOutcome {
  changed: number;
  added: number;
  leftOut: number;
  /** Pasted rows over a column the file has no entry for. */
  readOnly: number;
  /** The keys of the columns the paste wrote to or added, in order. */
  touched: string[];
}

/** A type name as the type list takes it: any case. */
export function resolveColumnType(text: string): string | null {
  const t = text.trim().toLowerCase();
  return (BUILTIN_TYPES as string[]).find((b) => b.toLowerCase() === t) ?? null;
}

/** A column's cell as the grid shows it and Ctrl+C copies it: Null as yes/no. */
export const cellOf = (column: ColumnView, field: ColumnField): string => (field === "nullable" ? yesNo(column.nullable) : columnText(column, field));

/**
 * What Ctrl+C copies for a cell: the grid's text, except that Native and Comment copy only what the file holds (the grid shows the
 * type map's native type and the description fallback; copied and pasted back, they would pin themselves in the file).
 */
export function copiedCell(column: ColumnView, field: ColumnField, entry: Json | undefined): string {
  if (field === "nativeType" || field === "comment") return typeof entry?.[field] === "string" ? (entry[field] as string) : "";
  return cellOf(column, field);
}

/** What a column Add column makes: a nullable string column (the Null flag is the file's default, so none is written). */
const view = (key: string, name: string): ColumnView => ({ key, name, type: "string", nullable: true, default: null }) as ColumnView;

/** Whether pasted text says what the cell already shows (nothing to write, and nothing to pin in the file). */
function sameAsShown(column: ColumnView, field: ColumnField, text: string): boolean {
  if (field === "nullable") return parseYesNo(text) === column.nullable;
  if (field === "type") return resolveColumnType(text) === column.type;
  const shown = cellOf(column, field);
  return field === "description" || field === "comment" || field === "default" ? text === shown : text.trim() === shown.trim();
}

/** One pasted cell into a column; false when the text does not fit. `isNew`: a name is taken (an existing column's name is renamed one at a time). */
function pasteCell(doc: Json, column: ColumnView, field: ColumnField, text: string, isNew: boolean): boolean {
  if (field === "name") {
    if (text.trim() === "" || text.trim() === column.name) return true;
    return isNew ? setColumnField(doc, column, "name", text.trim()) : false;
  }
  if (field === "type") {
    if (text.trim() === "") return true;
    const type = resolveColumnType(text);
    if (type === null) return false;
    return type === column.type || setColumnField(doc, column, "type", type);
  }
  if (field === "nullable") {
    const on = parseYesNo(text);
    if (on === undefined) return false;
    return on === column.nullable || setColumnField(doc, column, "nullable", on);
  }
  if (columnFieldProblem(field, text)) return false;
  // A cell that says what the row shows writes nothing: copied and pasted onto itself, a grid changes no file.
  if (sameAsShown(column, field, text)) return true;
  return setColumnField(doc, column, field, text);
}

/**
 * Ctrl+V: pasted rows over the columns from row `at` down (`columns` as the grid shows them), then new columns for the rest. A name
 * over an existing column is left out (a rename rewrites what uses the name; it is done one at a time). `paste.keys` names each cell's column.
 */
export function pasteColumns(doc: Json, columns: readonly ColumnView[], at: number, paste: MappedPaste, newId: () => string): ColumnPasteOutcome {
  const out: ColumnPasteOutcome = { changed: 0, added: 0, leftOut: 0, readOnly: 0, touched: [] };
  const list = [...entriesOf(doc)];
  const byId = new Map(list.map((c) => [String(c.id), c]));
  const names = new Set(list.map((c) => String(c.name ?? "").toLowerCase()));
  doc.columns = list;
  let counter = 0;
  paste.rows.forEach((cells, r) => {
    let column = columns[at + r];
    let isNew = false;
    if (column && !byId.has(column.key)) {
      out.readOnly++;
      return;
    }
    if (!column) {
      const id = newId();
      let name = "";
      do name = `column_${++counter}`;
      while (names.has(name));
      names.add(name);
      const entry = { id, name, type: "string" };
      list.push(entry);
      byId.set(id, entry);
      column = view(id, name);
      isNew = true;
      out.added++;
    } else out.changed++;
    out.touched.push(column.key);
    // The type goes first, so a default after it is read as that type.
    const order = cells.map((text, c) => ({ text, field: paste.keys[c] as ColumnField | null }));
    order.sort((a, b) => Number(b.field === "type") - Number(a.field === "type"));
    let current = column;
    for (const { text, field } of order) {
      // A cell no column takes (an unknown header name, past the last column) is left out when it holds something.
      if (!field) {
        if (text.trim() !== "") out.leftOut++;
        continue;
      }
      if (!pasteCell(doc, current, field, text, isNew)) out.leftOut++;
      else if (field === "type" && text.trim()) current = { ...current, type: resolveColumnType(text) ?? current.type };
    }
  });
  return out;
}

/** Ctrl+D: a copy of each selected column after the last selected one, with a new id and a name not used yet; returns the new ids. */
export function duplicateColumns(doc: Json, ids: ReadonlySet<string>, newId: () => string): string[] {
  const list = entriesOf(doc);
  const last = list.reduce((n, c, i) => (ids.has(String(c.id)) ? i : n), -1);
  if (last < 0) return [];
  const taken = list.map((c) => String(c.name ?? ""));
  const copies = list
    .filter((c) => ids.has(String(c.id)))
    .map((c) => {
      const copy = structuredClone(c);
      copy.id = newId();
      copy.name = uniqueName(String(c.name ?? "column"), taken);
      taken.push(String(copy.name));
      // A default constraint's name is the original's, a description kept in a file stays with the original, and so does the
      // import's source.
      delete copy.defaultName;
      delete copy.source;
      if (copy.description && typeof copy.description === "object") delete copy.description;
      return copy;
    });
  doc.columns = [...list.slice(0, last + 1), ...copies, ...list.slice(last + 1)];
  return copies.map((c) => String(c.id));
}

/** Alt+Up, Alt+Down: false when the columns are at the edge already. */
export function moveColumns(doc: Json, ids: ReadonlySet<string>, delta: -1 | 1): boolean {
  const next = moveSelected(entriesOf(doc), (c) => ids.has(String(c.id)), delta);
  if (next) doc.columns = next;
  return next !== null;
}

/** A drag: the columns go to where the column with id `target` is. */
export function dragColumns(doc: Json, ids: ReadonlySet<string>, target: string): boolean {
  const list = entriesOf(doc);
  const next = dragMove(
    list,
    (c) => ids.has(String(c.id)),
    list.findIndex((c) => c.id === target),
  );
  if (next) doc.columns = next;
  return next !== null;
}

/** The Null flag set on many columns; returns how many have no entry in the file (left as they were). */
export function setNullable(doc: Json, columns: readonly ColumnView[], on: boolean): number {
  let readOnly = 0;
  // A column that already has the value is left as it is (nothing to pin in the file).
  for (const column of columns) if (column.nullable !== on && !setColumnField(doc, column, "nullable", on)) readOnly++;
  return readOnly;
}
