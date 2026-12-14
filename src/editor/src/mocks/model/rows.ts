// The mock backend's rows (docs/engineering/rows-design.md): GET and POST /api/model/rows, a smaller version of the
// engine's ModelRows. Element rows and list rows, the default columns (leaves of the documents), the seed CSV's cell
// rules, and an import that compares each row with the model and runs the changes as one batch.
import { newId } from "@/lib/ids";
import type { ElementSummary } from "@/api/types";
import { isUlid } from "../wire";
import { BAD_CURSOR, filterRows, page, type Filter } from "./bulk";
import { unifiedDiff } from "./diff";
import type { MockModel } from "./store";
import { serialize } from "./store";

type Json = Record<string, unknown>;

/** A refusal of the whole request: 400 with a message. */
export class RowsError extends Error {}

export interface RowsQuery {
  kind: string;
  list?: string | null;
  fields?: string | null;
  ids?: string | null;
  filter: Filter;
  /** With the filter's package, the packages under it too (at any depth). */
  nested?: boolean;
}

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const hasId = (v: unknown) => isObject(v) && typeof v.id === "string";
const SYSTEM = ["@id", "@parent", "@hash"];

// ------------------------------------------------------------------ cells

const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;

/** What an unquoted cell reads as: a number, true, false, an array or an object when it parses as one, else text. */
function readUnquoted(raw: string): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (NUMBER.test(raw)) return Number(raw);
  if (raw.startsWith("[") || raw.startsWith("{")) {
    try {
      const v: unknown = JSON.parse(raw);
      if (typeof v === "object" && v !== null) return v;
    } catch {
      /* text */
    }
  }
  return raw;
}

/** The cell text of a value: text is quoted whenever its unquoted form would read back as something else. */
function writeCell(value: unknown): string {
  if (value === undefined || value === null) return "";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const needsQuote = /[",\r\n]/.test(text) || (typeof value === "string" && (value === "" || readUnquoted(value) !== value));
  return needsQuote ? `"${text.replace(/"/g, '""')}"` : text;
}

interface Cell {
  raw: string;
  quoted: boolean;
}

/** RFC 4180 with the quoting remembered (a quoted cell is always text). */
function readCells(text: string): Cell[][] {
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let cell = "";
  let quoted = false;
  let inQuotes = false;
  const endCell = () => {
    row.push({ raw: cell, quoted });
    cell = "";
    quoted = false;
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  for (let i = text.startsWith("﻿") ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') inQuotes = false;
      else cell += c;
    } else if (c === '"' && cell === "" && !quoted) {
      inQuotes = true;
      quoted = true;
    } else if (c === ",") endCell();
    else if (c === "\r" && text[i + 1] === "\n") continue;
    else if (c === "\n" || c === "\r") endRow();
    else cell += c;
  }
  if (inQuotes) throw new RowsError("The file ends inside a quoted cell.");
  if (cell !== "" || quoted || row.length > 0) endRow();
  return rows;
}

// ------------------------------------------------------------------ paths

const getPath = (obj: Json, path: string): unknown => {
  let at: unknown = obj;
  for (const seg of path.split(".")) {
    if (!isObject(at)) return undefined;
    at = at[seg];
  }
  return at;
};

function setPath(obj: Json, path: string, value: unknown): void {
  const segs = path.split(".");
  let at = obj;
  for (const seg of segs.slice(0, -1)) {
    if (!isObject(at[seg])) at[seg] = {};
    at = at[seg] as Json;
  }
  at[segs[segs.length - 1]] = value;
}

/** Removes a member and any object it leaves empty (decision 4). */
function removePath(obj: Json, path: string): void {
  const segs = path.split(".");
  const chain: Json[] = [obj];
  for (const seg of segs.slice(0, -1)) {
    const next = chain[chain.length - 1][seg];
    if (!isObject(next)) return;
    chain.push(next);
  }
  delete chain[chain.length - 1][segs[segs.length - 1]];
  for (let i = chain.length - 1; i > 0; i--) if (Object.keys(chain[i]).length === 0) delete chain[i - 1][segs[i - 1]];
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && same(a[k], b[k]));
  }
  return false;
};

// ------------------------------------------------------------------ the row set

interface Source {
  element: Json;
  hash: string;
  /** The row's own object: the element, or one list item. */
  doc: Json;
  parent: string | null;
}

const kindMatches = (json: Json, kind: string) =>
  kind === "custom" ? json.kind === "custom" : kind.startsWith("custom:") ? json.kind === "custom" && json.type === kind.slice(7) : json.kind === kind;

const sortKey = (r: ElementSummary) => [r.kind, r.name, r.id];
const ordinal = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The top-level lists of a kind, from the documents loaded: arrays of objects that each carry an id. */
function listsOf(docs: Json[]): string[] {
  const out: string[] = [];
  for (const d of docs)
    for (const [k, v] of Object.entries(d)) if (Array.isArray(v) && v.length > 0 && v.every(hasId) && !out.includes(k) && k !== "kind") out.push(k);
  return out;
}

function leaves(obj: Json, prefix: string, top: boolean, out: string[]): void {
  for (const [key, value] of Object.entries(obj)) {
    if (key === "id" || (top && (key === "kind" || key === "$schema"))) continue;
    const path = prefix + key;
    if (isObject(value)) {
      if (!Object.keys(value).length) continue;
      leaves(value, `${path}.`, false, out);
    } else if (Array.isArray(value) && value.length > 0 && value.every(hasId)) continue;
    else if (!out.includes(path)) out.push(path);
  }
}

function selected(model: MockModel, query: RowsQuery): { sources: Source[]; kindDocs: Json[] } {
  const index = model.index().filter((r) => {
    const json = model.entries.get(r.id)?.json;
    return !!json && kindMatches(json, query.kind);
  });
  const wanted = query.ids ? new Set(query.ids.split(",").filter(Boolean)) : null;
  // The package (by id or name) is looked up in the whole model, as the engine does, not among the rows of the kind.
  const within = query.filter.package ? packagesOf(model.index(), query.filter.package, !!query.nested) : null;
  const rows = filterRows(index, { ...query.filter, kind: null, package: null })
    .filter((r) => !within || (r.package !== null && within.has(r.package)))
    .filter((r) => !wanted || wanted.has(r.id))
    .sort((a, b) => {
      const ka = sortKey(a);
      const kb = sortKey(b);
      return ordinal(ka[0], kb[0]) || ordinal(ka[1], kb[1]) || ordinal(ka[2], kb[2]);
    });
  const sources: Source[] = [];
  for (const r of rows) {
    const entry = model.entries.get(r.id)!;
    sources.push({ element: entry.json, hash: entry.hash, doc: entry.json, parent: null });
  }
  return { sources, kindDocs: index.map((r) => model.entries.get(r.id)!.json) };
}

/** The package (by id, or by name ignoring case), and with `nested` every package under it. */
function packagesOf(index: readonly { id: string; kind: string; name: string; package: string | null }[], wanted: string, nested: boolean): Set<string> {
  const out = new Set([wanted]);
  for (const r of index) if (r.kind === "package" && r.name.toLowerCase() === wanted.toLowerCase()) out.add(r.id);
  for (let grew = nested; grew;) {
    grew = false;
    for (const r of index)
      if (r.kind === "package" && r.package !== null && out.has(r.package) && !out.has(r.id)) {
        out.add(r.id);
        grew = true;
      }
  }
  return out;
}

function checkKind(query: RowsQuery): void {
  if (!query.kind) throw new RowsError("kind is required.");
  if (query.kind === "seed") throw new RowsError("Seeds have their own CSV, one file per seed: use Export CSV and Import CSV on the reference type.");
}

function checkList(query: RowsQuery, kindDocs: Json[]): void {
  if (!query.list) return;
  const lists = listsOf(kindDocs);
  if (!lists.includes(query.list))
    throw new RowsError(
      lists.length === 0
        ? `'${query.list}' is not a list of ${query.kind}: ${query.kind} has no lists, so it has element rows only.`
        : `'${query.list}' is not a list of ${query.kind}. Its lists: ${lists.join(", ")}.`,
    );
}

/** A page of a row set (bulk-editing-design.md): `limit` elements after `cursor`, in the row order. */
export interface RowsPage {
  cursor: string | null;
  limit: number;
}

/** GET /api/model/rows: the CSV text, or the JSON row set (with `next` when paged). */
export function exportRows(
  model: MockModel,
  query: RowsQuery,
  format: "csv" | "json",
  paging: RowsPage | null = null,
): string | { kind: string; list?: string; columns: string[]; rows: Json[]; next?: string | null } {
  checkKind(query);
  if (paging && format !== "json") throw new RowsError("Paging (limit, cursor) needs format=json; a CSV export is whole.");
  const { sources, kindDocs } = selected(model, query);
  checkList(query, kindDocs);
  const itemsOf = (list: Source[]): Source[] =>
    query.list
      ? list.flatMap((s) => ((s.element[query.list!] as Json[] | undefined) ?? []).map((item) => ({ ...s, doc: item, parent: String(s.element.id) })))
      : list;
  const all = itemsOf(sources);
  let next: string | null = null;
  let rows = all;
  if (paging) {
    const keyOf = (s: Source): [string, string, string] => [String(s.element.kind), String(s.element.name ?? ""), String(s.element.id)];
    const paged = page(sources, keyOf, paging.cursor, paging.limit);
    if (!paged) throw new RowsError(BAD_CURSOR);
    rows = itemsOf(paged.items);
    next = paged.next;
  }
  const fields = query.fields ? query.fields.split(",").filter(Boolean) : null;
  const paths: string[] = [];
  if (fields) paths.push(...fields);
  // The default columns are those of the whole row set, so every page has the same columns.
  else for (const r of all) leaves(r.doc, "", !query.list, paths);
  if (!fields && !query.list) for (const l of listsOf(kindDocs)) if (paths.includes(l)) paths.splice(paths.indexOf(l), 1);
  const columns = [...(query.list ? SYSTEM : ["@id", "@hash"]), ...paths];
  const cellOf = (r: Source, c: string): unknown => {
    if (c === "@id") return r.doc.id;
    if (c === "@parent") return r.parent;
    if (c === "@hash") return r.hash;
    const v = getPath(r.doc, c);
    return isObject(v) && paths.some((p) => p.startsWith(`${c}.`)) ? undefined : v;
  };
  if (format === "json")
    return {
      kind: query.kind,
      ...(query.list ? { list: query.list } : {}),
      columns,
      rows: rows.map((r) => Object.fromEntries(columns.map((c) => [c, cellOf(r, c)]).filter(([, v]) => v !== undefined && v !== null))),
      ...(paging ? { next } : {}),
    };
  return [columns.map(writeCell).join(","), ...rows.map((r) => columns.map((c) => writeCell(cellOf(r, c))).join(","))].map((l) => `${l}\n`).join("");
}

// ------------------------------------------------------------------ import

interface RowAnswer {
  row: number;
  id: string | null;
  outcome: "added" | "changed" | "refused";
  paths: string[];
  parent?: string;
  name?: string;
  code?: "conflict" | "not-found" | "invalid" | "duplicate";
  message?: string;
  /** The 0-based set of a sets import. */
  set?: number;
}

export interface RowsImportBody {
  status: number;
  body: Record<string, unknown>;
}

interface Parsed {
  columns: string[];
  rows: { number?: number; cells: Map<string, { present: boolean; value: unknown; quoted: boolean; text?: string }> }[];
}

function parseBody(body: Json, query: RowsQuery): Parsed {
  if (typeof body.content === "string") {
    const [header, ...lines] = readCells(body.content);
    if (!header) throw new RowsError("The file has no header line.");
    const columns = header.map((h) => h.raw.trim());
    const rows = lines
      .map((line, i) => ({ line, i }))
      .filter(({ line }) => !line.every((c) => c.raw === ""))
      .map(({ line, i }) => {
        if (line.length !== columns.length) throw new RowsError(`Row ${i + 1} has ${line.length} cells; the header has ${columns.length}.`);
        return { number: i + 1, cells: line };
      });
    return {
      columns,
      rows: rows.map((r) => ({
        number: r.number,
        cells: new Map(
          columns.map((c, i) => {
            const cell = r.cells[i];
            const empty = cell.raw === "" && !cell.quoted;
            // A quoted cell is text, but one that holds a JSON array or object reads as it (the writer quotes them for their commas);
            // when the member already holds that same text, the text is what it keeps.
            const json = cell.quoted && /^[[{]/.test(cell.raw) ? readUnquoted(cell.raw) : cell.raw;
            const value = empty ? null : cell.quoted ? json : readUnquoted(cell.raw);
            return [c, { present: !empty, value, quoted: cell.quoted, ...(cell.quoted && json !== cell.raw ? { text: cell.raw } : {}) }];
          }),
        ),
      })),
    };
  }
  if (Array.isArray(body.columns) && Array.isArray(body.rows)) {
    if (body.kind !== undefined && body.kind !== query.kind) throw new RowsError("The row set's kind differs from the request's.");
    if ((body.list ?? null) !== (query.list ?? null)) throw new RowsError("The row set's list differs from the request's.");
    const columns = (body.columns as unknown[]).map(String);
    return {
      columns,
      rows: (body.rows as Json[]).map((r) => ({
        cells: new Map(columns.map((c) => [c, { present: r[c] !== undefined && r[c] !== null, value: r[c] ?? null, quoted: false }])),
      })),
    };
  }
  throw new RowsError("The body needs content (the CSV text) or the row set's columns and rows.");
}

/** What the sets of one import share: the answers, the working documents and the unchanged count. */
interface ImportState {
  answers: RowAnswer[];
  touched: Map<string, { before: Json | null; after: Json; hash: string | null }>;
  unchanged: number;
}

/** POST /api/model/rows: compares the rows with the model and previews or applies them as one batch. */
export function importRows(model: MockModel, body: Json, query: RowsQuery, dryRun: boolean): RowsImportBody {
  const state: ImportState = { answers: [], touched: new Map(), unchanged: 0 };
  planRows(model, body, query, state, undefined);
  return finish(model, state, dryRun);
}

/**
 * POST /api/model/rows with `{ sets }` (bulk-editing-design.md): the sets are compared in order against one working copy (a
 * later set sees what earlier ones changed), every @hash against the model before the import, and the changes run as one batch.
 */
export function importRowSets(model: MockModel, sets: unknown, dryRun: boolean): RowsImportBody {
  if (!Array.isArray(sets) || sets.length === 0 || sets.length > 100) throw new RowsError("sets must list 1 to 100 row sets.");
  const state: ImportState = { answers: [], touched: new Map(), unchanged: 0 };
  sets.forEach((set, i) => {
    if (!isObject(set) || typeof set.kind !== "string") throw new RowsError(`sets[${i}]: kind is text, such as entity.`);
    const list = typeof set.list === "string" && set.list ? set.list : null;
    try {
      planRows(model, set, { kind: set.kind, list, filter: {} }, state, i);
    } catch (error) {
      throw new RowsError(`sets[${i}]: ${(error as Error).message}`);
    }
  });
  return finish(model, state, dryRun);
}

function planRows(model: MockModel, body: Json, query: RowsQuery, state: ImportState, set: number | undefined): void {
  checkKind(query);
  const { kindDocs } = selected(model, { ...query, filter: {} });
  checkList(query, kindDocs);
  const parsed = parseBody(body, query);
  const { columns } = parsed;
  if (!columns.includes("@id")) throw new RowsError("The header needs an @id column.");
  if (query.list && !columns.includes("@parent")) throw new RowsError("List rows need a @parent column.");
  const lists = listsOf(kindDocs);
  const fields = columns.filter((c) => !c.startsWith("@"));
  const seen = new Set<string>();
  for (const c of columns) {
    if (seen.has(c)) throw new RowsError(`The column ${c} is repeated.`);
    seen.add(c);
  }
  for (const f of fields) {
    if (f === "id" || f === "kind" || f === "$schema" || f.endsWith(".id")) throw new RowsError(`The column ${f} cannot be imported: ids are not columns.`);
    if (!query.list && lists.includes(f)) throw new RowsError(`${f} is a list of ${query.kind}: it has its own rows (list=${f}).`);
  }

  const { touched } = state;
  const answers = { push: (a: RowAnswer) => state.answers.push(set === undefined ? a : { ...a, set }) };
  const named = new Set<string>();
  const cellOf = (row: Parsed["rows"][number], c: string) => row.cells.get(c) ?? { present: false, value: null, quoted: false, text: undefined };

  parsed.rows.forEach((row, at) => {
    const number = row.number ?? at + 1;
    const idCell = cellOf(row, "@id");
    let id = idCell.present ? String(idCell.value).trim() : "";
    const refuse = (code: RowAnswer["code"], message: string, extra: Partial<RowAnswer> = {}) =>
      answers.push({ row: number, id: id || null, outcome: "refused", paths: [], code, message, ...extra });
    const parentId = query.list ? String(cellOf(row, "@parent").value ?? "").trim() : id;
    const holder = model.entries.get(parentId);
    if (query.list) {
      if (!holder || !kindMatches(holder.json, query.kind))
        return refuse("not-found", `@parent ${parentId || "(empty)"} is not a ${query.kind}.`, { parent: parentId });
    } else if (id) {
      if (holder && !kindMatches(holder.json, query.kind)) return refuse("invalid", `${id} is an element of another kind (${String(holder.json.kind)}).`);
      if (!holder && !isUlid(id)) return refuse("invalid", `${id} is not an id.`);
    }
    const hashCell = cellOf(row, "@hash");
    if (!query.list && id && !holder && hashCell.present && String(hashCell.value ?? ""))
      return refuse("not-found", `No element has the id ${id}: it was deleted after the export. To add it again with this id, empty its @hash.`);
    if (holder && hashCell.present && String(hashCell.value) !== holder.hash)
      return refuse("conflict", "The element changed after the export (its @hash differs); export it again.", {
        name: String(holder.json.name ?? ""),
        ...(query.list ? { parent: parentId } : {}),
      });
    const working = touched.get(parentId)?.after ?? (holder ? structuredClone(holder.json) : null);
    // The object the cells go to, and whether it is new.
    let target: Json;
    let isNew = false;
    let element: Json;
    if (query.list) {
      element = working!;
      const items = ((element[query.list!] as Json[] | undefined) ?? []) as Json[];
      const found = id ? items.find((i) => i.id === id) : undefined;
      if (id && !found && !isUlid(id)) return refuse("invalid", `${id} is not an id.`, { parent: parentId });
      if (found) target = found;
      else {
        isNew = true;
        id ||= newId();
        target = { id };
        element[query.list!] = [...items, target];
      }
    } else if (holder) {
      element = working!;
      target = element;
    } else {
      isNew = true;
      id ||= newId();
      const custom = query.kind.startsWith("custom");
      element = { kind: custom ? "custom" : query.kind, id };
      const typed = custom ? (query.kind.startsWith("custom:") ? query.kind.slice(7) : String(cellOf(row, "type").value ?? "")) : "";
      if (custom) {
        if (!typed) return refuse("invalid", "A new custom element needs its type cell.");
        element.type = typed;
      }
      target = element;
    }
    const key = `${query.list ? parentId : id}/${query.list ? id : ""}`;
    if (named.has(key)) return refuse("duplicate", `${id} is named by an earlier row.`, query.list ? { parent: parentId } : {});
    named.add(key);

    const changed: string[] = [];
    // Parents before children; a removal does not drop an object while a cell below it holds a value.
    for (const f of [...fields].sort((a, b) => a.split(".").length - b.split(".").length)) {
      const cell = cellOf(row, f);
      const current = getPath(target, f);
      if (!cell.present) {
        if (current === undefined || (isObject(current) && fields.some((o) => o.startsWith(`${f}.`) && cellOf(row, o).present))) continue;
        removePath(target, f);
        changed.push(f);
      } else if (!same(current, cell.value) && !(cell.text !== undefined && current === cell.text)) {
        setPath(target, f, cell.value);
        changed.push(f);
      }
    }
    const name = String(target.name ?? element.name ?? "");
    const base: Partial<RowAnswer> = { name, ...(query.list ? { parent: parentId } : {}) };
    if (!isNew && changed.length === 0) {
      state.unchanged++;
      return;
    }
    const entry = touched.get(parentId);
    touched.set(parentId, { before: entry ? entry.before : (holder?.json ?? null), after: element, hash: holder?.hash ?? null });
    answers.push({ row: number, id, outcome: isNew ? "added" : "changed", paths: isNew ? fields.filter((f) => cellOf(row, f).present) : changed, ...base });
  });
}

/** The answer of an import: refused rows stop it; otherwise one batch, previewed or applied. */
function finish(model: MockModel, state: ImportState, dryRun: boolean): RowsImportBody {
  const { answers, touched, unchanged } = state;
  const count = (o: RowAnswer["outcome"]) => answers.filter((a) => a.outcome === o).length;
  const head = { added: count("added"), changed: count("changed"), unchanged, refused: count("refused"), rows: answers };
  if (head.refused) {
    const stale = answers.some((a) => a.code === "conflict");
    return { status: stale ? 409 : 422, body: { outcome: stale ? "conflict" : "invalid", ...head } };
  }
  if (!touched.size) return { status: 200, body: { outcome: "saved", ...head } };

  const operations = [...touched].map(([id, t]) =>
    t.before ? { op: "update", id, expectedHash: t.hash, element: t.after } : { op: "create", element: t.after },
  );
  if (!dryRun) {
    const result = model.batch({ operations });
    const outcome = result.body && "outcome" in result.body ? result.body.outcome : "invalid";
    return { status: result.status, body: { outcome, ...head, result: result.body } };
  }
  const items = [...touched.keys()].map((id) => ({ outcome: "saved", id, hash: null, current: null, diagnostics: [], referrers: [], changes: null }));
  const files = [...touched].flatMap(([id, t]) => {
    const entry = model.entries.get(id);
    const path = entry?.path ?? `.maquettiste/model/${String(t.after.kind)}/${id}.json`;
    const after = serialize(t.after);
    const name = typeof t.after.name === "string" ? t.after.name : null;
    const file = { path, action: t.before ? "changed" : "created", id, kind: String(t.after.kind), name, beforeHash: t.hash, before: null, after: null };
    // As on the server, a rename moves the file: the preview shows the new file created and the old one deleted.
    const oldName = t.before && typeof t.before.name === "string" ? t.before.name : null;
    const fileOf = (n: string) => `/${n.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()}.json`;
    if (entry && oldName && name && name !== oldName && path.endsWith(fileOf(oldName))) {
      const moved = path.slice(0, -fileOf(oldName).length) + fileOf(name);
      return [
        { ...file, path: moved, action: "created", beforeHash: null, diff: unifiedDiff(moved, "", after) },
        { ...file, action: "deleted", diff: unifiedDiff(path, entry.text, "") },
      ];
    }
    return [{ ...file, diff: unifiedDiff(path, entry?.text ?? "", after) }];
  });
  return {
    status: 200,
    body: {
      outcome: "saved",
      ...head,
      preview: { outcome: "saved", items, files, ids: { names: {}, minted: [] }, diagnosticsAdded: [], diagnosticsRemoved: [], facts: [] },
    },
  };
}
