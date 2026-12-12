// The bulk screens' one path for reading and changing many elements (bulk-editing-design.md): rows read in pages (or by ids in
// chunks), changes sent back as row sets through the rows import, previewed, then applied as one batch that undo reverts.
import type { AppServices } from "@/app/context";
import type { RowImportResult } from "@/api/types";
import * as endpoints from "@/api/endpoints";
import type { RowReadQuery, RowSetJson } from "@/api/endpoints";
import { commitImport, type ApplyOutcome } from "@/explorer/rows";

export type { RowSetJson };

/** Elements per page of a row read. */
export const PAGE_SIZE = 200;

/** Ids per row read by ids: they travel in the address, so a chunk stays short. */
export const IDS_PER_READ = 200;

/** The row-set kind of an index row: `custom:<type>` for a custom element. */
export function rowKindOf(summary: { kind: string; type?: string | null }): string {
  return summary.kind === "custom" && summary.type ? `custom:${summary.type}` : summary.kind;
}

/** Every row of a query, read page after page (`onPage` sees each one); stops early when `signal` aborts. */
export async function readAllRows(
  kind: string,
  query: RowReadQuery,
  options: { pageSize?: number; signal?: AbortSignal; onPage?: (page: RowSetJson) => void } = {},
): Promise<RowSetJson> {
  let cursor: string | null = null;
  const all: RowSetJson = { kind, ...(query.list ? { list: query.list } : {}), columns: [], rows: [] };
  do {
    if (options.signal?.aborted) break;
    const page: RowSetJson = await endpoints.exportRowsPage(kind, query, cursor, options.pageSize ?? PAGE_SIZE);
    options.onPage?.(page);
    if (!all.columns.length) all.columns = page.columns;
    all.rows.push(...page.rows);
    cursor = page.next ?? null;
  } while (cursor);
  return all;
}

/** The rows of these elements of one kind, read by ids in chunks; the columns are the union of the chunks' columns. */
export async function readRowsOfIds(kind: string, ids: readonly string[], query: Omit<RowReadQuery, "ids"> = {}): Promise<RowSetJson> {
  let all: RowSetJson = { kind, ...(query.list ? { list: query.list } : {}), columns: [], rows: [] };
  for (let i = 0; i < ids.length; i += IDS_PER_READ) {
    const part = await readAllRows(kind, { ...query, ids: ids.slice(i, i + IDS_PER_READ) });
    const columns = [...all.columns, ...part.columns.filter((c) => !all.columns.includes(c))];
    all = { ...all, columns, rows: [...all.rows, ...part.rows] };
  }
  return all;
}

/**
 * The CSV rows of these elements of one kind (Export rows of these). Up to one chunk of ids is one export; more are exported in
 * chunks under the columns of all of them (read first as JSON), each chunk's header line dropped but the first.
 */
export async function exportRowsOfIds(kind: string, ids: readonly string[]): Promise<string> {
  if (ids.length <= IDS_PER_READ) return endpoints.exportRows(kind, { ids });
  const columns = (await readRowsOfIds(kind, ids)).columns.filter((c) => !c.startsWith("@"));
  let text = "";
  for (let i = 0; i < ids.length; i += IDS_PER_READ) {
    const part = await endpoints.exportRows(kind, { ids: ids.slice(i, i + IDS_PER_READ), fields: columns });
    text += i === 0 ? part : part.slice(part.indexOf("\n") + 1);
  }
  return text;
}

/**
 * The elements a previewed import of several sets changes that exist already, from its rows (as `existingOf` for one set): the
 * element of a changed element row, the holding element of a changed or added list row.
 */
export function existingOfSets(answer: Pick<RowImportResult, "rows">, sets: readonly Pick<RowSetJson, "list">[]): string[] {
  const ids = new Set<string>();
  for (const row of answer.rows) {
    const set = (row as { set?: number | null }).set ?? 0;
    if (sets[set]?.list) {
      if ((row.outcome === "changed" || row.outcome === "added") && row.parent) ids.add(String(row.parent));
    } else if (row.outcome === "changed" && row.id) ids.add(String(row.id));
  }
  return [...ids];
}

/** A preview of row sets: the import's dry run and the existing elements it changes. */
export interface SetsPreview {
  answer: RowImportResult & { status: number };
  changing: string[];
}

export async function previewSets(sets: readonly RowSetJson[]): Promise<SetsPreview> {
  const answer = await endpoints.importRowSets(sets, { dryRun: true });
  return { answer, changing: existingOfSets(answer, sets) };
}

/** Applies row sets as one batch and one undo step; `changing` comes from their preview (or from the rows themselves). */
export function applySets(services: AppServices, label: string, sets: readonly RowSetJson[], changing: readonly string[]): Promise<ApplyOutcome> {
  return commitImport(services, label, changing, () => endpoints.importRowSets(sets, { dryRun: false }));
}

/** Whether a previewed import can be applied: every row accepted and something changes. */
export const canApply = (answer: Pick<RowImportResult, "outcome" | "refused" | "added" | "changed"> | null | undefined): boolean =>
  !!answer && answer.outcome === "saved" && answer.refused === 0 && answer.added + answer.changed > 0;
