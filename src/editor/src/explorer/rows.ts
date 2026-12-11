// Export rows… and Import rows… (rows-design.md section 6): the lists a kind has, the export download, and the import applied as
// one change that undo reverses.
import type { AppServices } from "@/app/context";
import type { ElementDocument, ModelJson, RowImportResult } from "@/api/types";
import * as endpoints from "@/api/endpoints";
import { applyBatchResult, keys, loadElement } from "@/api/queries";
import { clone } from "@/lib/json";

/** The top-level lists of each kind whose items carry ids; the server refuses any other. */
export const ROW_LISTS: Record<string, readonly string[]> = {
  entity: ["attributes", "alternateKeys", "checks"],
  "reference-type": ["attributes"],
  "value-object": ["attributes"],
  enum: ["members"],
  table: ["columns", "uniques", "foreignKeys", "checks", "indexes"],
  relation: ["ends", "attributes"],
  database: ["schemas"],
  process: ["states", "transitions", "events", "guards", "actions", "context", "subjects", "gates", "rights", "triggerPoints"],
  operation: ["input", "outcomes", "errors", "guards"],
  scenario: ["steps", "objects", "participants"],
  stereotype: ["attributes", "columns", "uniques", "foreignKeys", "checks", "indexes", "errors"],
  constraint: ["parameters"],
  "category-tree": ["categories"],
  "verb-vocabulary": ["verbs"],
};

export const listsOf = (kind: string): readonly string[] => ROW_LISTS[kind] ?? [];

/** The file a row export is saved as. */
export const rowsFileName = (kind: string, list: string): string => `${kind.replace(/[^A-Za-z0-9_-]+/g, "-")}${list ? `-${list}` : ""}.csv`;

/** Downloads the rows of a kind (or one of its lists), limited to a domain when one is given. */
export async function exportRowsFile(kind: string, list: string, domain: string | null): Promise<void> {
  const text = await endpoints.exportRows(kind, { ...(list ? { list } : {}), ...(domain ? { package: domain } : {}) });
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = rowsFileName(kind, list);
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The most bytes the server reads from one request body; an import sends the file's text inside a JSON body. */
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

/** A file picked for import: its text is kept, never shown. */
export interface PickedFile {
  name: string;
  size: number;
  text: string;
  /** The size of the request that carries the text. */
  bytes: number;
}

/** The bytes of the import request body for this text. */
export const requestBytes = (content: string): number => new TextEncoder().encode(JSON.stringify({ content })).length;

/** "812 bytes", "34 KB", "5.2 MB" */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** What a preview says it will change: the existing elements it updates, read before the import runs. */
export interface RowsPreview {
  answer: RowImportResult;
  /** The ids of the elements that exist before the import and that it changes (not the ones it creates). */
  changing: string[];
}

/**
 * The elements a previewed import changes that exist already, taken from its rows, never from the files it writes (a rename
 * moves the file, so a changed element shows as one file created and one deleted): the element of a changed element row,
 * and the holding element of a changed or added list row. Only an added element row creates an element.
 */
export function existingOf(answer: Pick<RowImportResult, "rows">, list: string): string[] {
  const ids = new Set<string>();
  for (const row of answer.rows) {
    if (list) {
      if ((row.outcome === "changed" || row.outcome === "added") && row.parent) ids.add(String(row.parent));
    } else if (row.outcome === "changed" && row.id) ids.add(String(row.id));
  }
  return [...ids];
}

export async function previewRows(kind: string, list: string, content: string): Promise<RowsPreview> {
  const answer = await endpoints.importRows(kind, list || undefined, content, { dryRun: true });
  return { answer, changing: existingOf(answer, list) };
}

/** The current documents of these elements, read in chunks the element read takes. */
async function readCurrent(ids: readonly string[]): Promise<Map<string, ElementDocument>> {
  const docs = new Map<string, ElementDocument>();
  for (let i = 0; i < ids.length; i += endpoints.MAX_READ_IDS) {
    const read = await endpoints.readElements(ids.slice(i, i + endpoints.MAX_READ_IDS));
    for (const doc of read.elements) docs.set(String((doc.json as { id?: unknown }).id), doc);
  }
  return docs;
}

/**
 * Applies the previewed rows (all or nothing) as one change: undo puts the changed elements back and removes the created ones.
 * The documents before are read just ahead of the import, so a draft in an open editor is saved first.
 */
export async function applyRows(
  services: AppServices,
  kind: string,
  list: string,
  content: string,
  preview: RowsPreview,
): Promise<{ ok: true; summary: string } | { ok: false; reason: string }> {
  const { queryClient, store, drafts } = services;
  for (const id of preview.changing) await drafts.flush(id);
  const before = await readCurrent(preview.changing);
  const answer = await endpoints.importRows(kind, list || undefined, content, { dryRun: false });
  if (answer.status === 409) return { ok: false, reason: "An element changed since the export or the preview. Export again, or preview the rows again." };
  if (answer.outcome !== "saved" || !answer.result) {
    const refused = answer.rows.find((r) => r.outcome === "refused");
    const diagnostic = answer.result?.items.flatMap((i) => i.diagnostics)[0];
    return { ok: false, reason: refused?.message ?? diagnostic?.message ?? "The rows were not applied." };
  }
  applyBatchResult(queryClient, answer.result);
  const ids = answer.result.items.map((i) => String(i.id));
  const after = await Promise.all(ids.map((id) => queryClient.fetchQuery({ queryKey: keys.element(id), queryFn: () => loadElement(id), staleTime: 0 })));
  void queryClient.invalidateQueries({ queryKey: keys.index });
  store.getState().pushUndo({
    label: "Import rows",
    ids,
    before: ids.map((id) => {
      const doc = before.get(id);
      return doc ? clone(doc.json as ModelJson) : null;
    }),
    after: after.map((d) => clone(d.json as ModelJson)),
    afterHashes: after.map((d) => d.hash),
  });
  return { ok: true, summary: countsText(answer) };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "2 changed, 1 added, 3 unchanged" */
export function countsText(a: Pick<RowImportResult, "added" | "changed" | "unchanged" | "refused">): string {
  const parts = [plural(a.changed, "row changed", "rows changed"), `${a.added} added`, `${a.unchanged} unchanged`];
  if (a.refused) parts.push(`${a.refused} refused`);
  return parts.join(", ");
}
