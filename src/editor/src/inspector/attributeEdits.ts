// The attribute grid's edits on an element's JSON, pure (so a test runs them without the grid): one field of one attribute, a
// paste, duplicate, delete, move and the yes/no flags of many rows. Each takes the element the grid's draft hands it and mutates
// it; the grid makes each user action one such call, so each is one save and one undo step.
import type { AttributeDoc, ElementSummary, EntityDoc, ModelJson } from "@/api/types";
import { isBuiltin } from "@/model/model";
import { dragMove, moveSelected, parseYesNo, uniqueName, type MappedPaste } from "@/grids/gridOps";
import { flatItems, pickerGroups } from "./typePicker";

export type AttributeColumnKey =
  "key" | "name" | "type" | "length" | "precision" | "scale" | "required" | "unique" | "indexed" | "default" | "displayName" | "description";

export type AttributeFlag = "required" | "unique" | "indexed" | "key";

type Holder = { attributes?: AttributeDoc[] };
const listOf = (json: ModelJson): AttributeDoc[] => (json as Holder).attributes ?? [];

/** An attribute's description kept in a sidecar file (`{ "file": … }`): shown, not edited, in the grid. */
export const sidecar = (a: AttributeDoc): string | null => {
  const d = (a as { description?: unknown }).description;
  return d && typeof d === "object" && typeof (d as { file?: unknown }).file === "string" ? (d as { file: string }).file : null;
};

const NUMERIC = new Set(["int16", "int32", "int64", "decimal", "float", "double"]);

/** A literal default typed like its attribute: numbers for numeric types, booleans for bool. */
export function parseDefault(a: AttributeDoc, raw: string): unknown {
  if (isBuiltin(a.type) && NUMERIC.has(a.type) && /^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  if (a.type === "bool" && (raw === "true" || raw === "false")) return raw === "true";
  return raw;
}

/** A type name as the type picker takes it: its label or name (any case), `[]` after it for many, `→` before a reference type. */
export function resolveTypeName(text: string, options: readonly ElementSummary[]): { value: string; collection: boolean } | null {
  let t = text.trim();
  const collection = t.endsWith("[]");
  if (collection) t = t.slice(0, -2).trim();
  if (t.startsWith("→")) t = t.slice(1).trim();
  if (!t) return null;
  const term = t.toLowerCase();
  const hits = flatItems(pickerGroups(options, t, [])).filter(
    (i) => i.value === t || i.label.toLowerCase() === term || (i.detail ?? "").toLowerCase() === term,
  );
  const values = [...new Set(hits.map((i) => i.value))];
  return values.length === 1 ? { value: values[0], collection } : null;
}

function setType(a: AttributeDoc, value: string): void {
  a.type = value.startsWith("ref:") ? { ref: value.slice(4) } : (value as AttributeDoc["type"]);
  if (a.type !== "string" && a.type !== "binary") delete a.length;
  if (a.type !== "decimal") {
    delete a.precision;
    delete a.scale;
  }
}

/** Puts an attribute in or out of the entity's key. */
function setKey(json: ModelJson, id: string, on: boolean): void {
  const entity = json as EntityDoc;
  const ids = new Set(entity.key?.attributes ?? []);
  if (on) ids.add(id);
  else ids.delete(id);
  if (ids.size === 0) delete entity.key;
  else entity.key = { ...(entity.key ?? {}), attributes: [...ids] } as EntityDoc["key"];
}

/** A typed value for one field of one attribute (the grid's cell editor); a flag takes a boolean, `key` toggles. */
export function applyAttributeField(json: ModelJson, id: string | undefined, key: AttributeColumnKey, raw: string | boolean): void {
  const a = listOf(json).find((x) => x.id === id);
  if (a) setAttributeField(json, a, key, raw);
}

function setAttributeField(json: ModelJson, a: AttributeDoc, key: AttributeColumnKey, raw: string | boolean): void {
  const record = a as unknown as Record<string, unknown>;
  if (key === "name") a.name = String(raw);
  else if (key === "type") setType(a, String(raw));
  else if (key === "length" || key === "precision" || key === "scale") {
    const n = String(raw).trim();
    if (n === "") delete record[key];
    else if (/^\d+$/.test(n)) record[key] = Number(n);
  } else if (key === "default") {
    const v = String(raw);
    if (v === "") delete a.default;
    else a.default = parseDefault(a, v);
  } else if (key === "displayName" || key === "description") {
    const v = String(raw);
    if (key === "description" && sidecar(a)) return;
    if (v.trim() === "") delete record[key];
    else record[key] = v;
  } else if (key === "required" || key === "unique" || key === "indexed") {
    if (raw) record[key] = true;
    else delete record[key];
  } else if (key === "key") {
    const entity = json as EntityDoc;
    setKey(json, a.id, !(entity.key?.attributes ?? []).includes(a.id));
  }
}

/** A type chosen in the picker: the type, and the Many and Required toggles beside it. */
export function applyAttributeType(json: ModelJson, id: string | undefined, pick: { value: string; collection: boolean; required: boolean }): void {
  const a = listOf(json).find((x) => x.id === id);
  if (!a) return;
  setType(a, pick.value);
  if (pick.collection) a.collection = true;
  else delete a.collection;
  if (pick.required) a.required = true;
  else delete a.required;
}

export interface PasteOutcome {
  changed: number;
  added: number;
  /** Cells whose text did not fit the column (an unknown type, `maybe` in a yes/no column, a description kept in a file). */
  leftOut: number;
  readOnly: number;
}

/** One pasted cell into an attribute; false when the text does not fit. A blank cell leaves a name or a type as it is. */
function pasteCell(json: ModelJson, a: AttributeDoc, key: AttributeColumnKey, text: string, options: readonly ElementSummary[]): boolean {
  if (key === "name" || key === "type") {
    if (text.trim() === "") return true;
    if (key === "name") a.name = text.trim();
    else {
      const t = resolveTypeName(text, options);
      if (!t) return false;
      setType(a, t.value);
      if (t.collection) a.collection = true;
      else delete a.collection;
    }
    return true;
  }
  if (key === "required" || key === "unique" || key === "indexed" || key === "key") {
    const on = parseYesNo(text);
    if (on === undefined) return false;
    if (key === "key") setKey(json, a.id, on);
    else setAttributeField(json, a, key, on);
    return true;
  }
  if (key === "length" || key === "precision" || key === "scale") {
    if (text.trim() !== "" && !/^\d+$/.test(text.trim())) return false;
    setAttributeField(json, a, key, text);
    return true;
  }
  if (key === "description" && sidecar(a)) return false;
  setAttributeField(json, a, key, text);
  return true;
}

/**
 * Ctrl+V: pasted rows over the attributes from row `at` down, then new attributes for the rest (an attribute named after its
 * row when the paste gave no name). `paste.keys` names the column of each cell.
 */
export function pasteAttributes(json: ModelJson, at: number, paste: MappedPaste, options: readonly ElementSummary[], newId: () => string): PasteOutcome {
  const out: PasteOutcome = { changed: 0, added: 0, leftOut: 0, readOnly: 0 };
  const holder = json as Holder;
  const list = [...(holder.attributes ?? [])];
  const taken = new Set(list.map((x) => x.name.toLowerCase()));
  holder.attributes = list;
  paste.rows.forEach((cells, r) => {
    let a = list[at + r];
    if (!a) {
      const name = uniqueName(`attribute${list.length + 1}`, taken);
      a = { id: newId(), name, type: "string" };
      taken.add(name.toLowerCase());
      list.push(a);
      out.added++;
    } else out.changed++;
    cells.forEach((text, c) => {
      const key = paste.keys[c];
      // A cell no column takes (an unknown header name, past the last column) is left out when it holds something.
      if (!key) {
        if (text.trim() !== "") out.leftOut++;
      } else if (!pasteCell(json, a, key as AttributeColumnKey, text, options)) out.leftOut++;
    });
  });
  return out;
}

/** Ctrl+D: a copy of each selected attribute after the last selected one, with a new id and a name not used yet; returns the new ids. */
export function duplicateAttributes(json: ModelJson, ids: ReadonlySet<string>, newId: () => string): string[] {
  const holder = json as Holder;
  const list = holder.attributes ?? [];
  const last = list.reduce((n, a, i) => (ids.has(a.id) ? i : n), -1);
  if (last < 0) return [];
  const taken = list.map((a) => a.name);
  const copies = list
    .filter((a) => ids.has(a.id))
    .map((a) => {
      const copy = structuredClone(a) as AttributeDoc & Record<string, unknown>;
      copy.id = newId();
      // A description kept in a file stays with the original (two attributes would share it), and so does the import's source.
      if (sidecar(a)) delete copy.description;
      delete copy.source;
      copy.name = uniqueName(a.name, taken);
      taken.push(copy.name);
      return copy;
    });
  holder.attributes = [...list.slice(0, last + 1), ...copies, ...list.slice(last + 1)];
  return copies.map((c) => c.id);
}

/** Removes attributes, and them from the entity's key. */
export function deleteAttributes(json: ModelJson, ids: ReadonlySet<string>): void {
  const record = json as EntityDoc;
  record.attributes = (record.attributes ?? []).filter((a) => !ids.has(a.id));
  if (record.key) {
    const kept = record.key.attributes.filter((x) => !ids.has(x));
    if (kept.length) record.key.attributes = kept;
    else delete record.key;
  }
}

/** Alt+Up, Alt+Down: false when the attributes are at the edge already. */
export function moveAttributes(json: ModelJson, ids: ReadonlySet<string>, delta: -1 | 1): boolean {
  const next = moveSelected(listOf(json), (a) => ids.has(a.id), delta);
  if (next) (json as Holder).attributes = next;
  return next !== null;
}

/** A drag: the attributes go to where row `to` is. */
export function dragAttributes(json: ModelJson, ids: ReadonlySet<string>, to: number): boolean {
  const next = dragMove(listOf(json), (a) => ids.has(a.id), to);
  if (next) (json as Holder).attributes = next;
  return next !== null;
}

/** A yes/no flag set on many attributes. */
export function setAttributeFlags(json: ModelJson, ids: ReadonlySet<string>, flag: AttributeFlag, on: boolean): void {
  for (const a of listOf(json)) {
    if (!ids.has(a.id)) continue;
    if (flag === "key") setKey(json, a.id, on);
    else if (on) (a as unknown as Record<string, unknown>)[flag] = true;
    else delete (a as unknown as Record<string, unknown>)[flag];
  }
}
