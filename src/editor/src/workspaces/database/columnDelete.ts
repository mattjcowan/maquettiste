// Deleting several columns of a table at once, from the column grid: each column's delete plan (partDelete.ts) is made one after
// the other on the table as the earlier ones leave it, and everything is written in one batch and one undo step. The plans are
// the dialog's: what goes with a column inside the table (its keys, indexes and checks) goes with it, and is listed for the grid to
// confirm first. A delete that would reach beyond the table (another table's foreign key, a query, a view, a routine, a storage
// binding) is not made here: it is said, and each column is deleted alone, where the dialog shows what goes with it.
import type { QueryClient } from "@tanstack/react-query";
import { databaseViewQuery, elementQuery } from "@/api/queries";
import type { TableView } from "@/api/types";
import type { AppServices as Services } from "@/app/context";
import { clone } from "@/lib/json";
import { planDocuments } from "./PartDeleteDialog";
import { planPartDelete } from "./partDelete";
import { commitDocuments } from "./tableBatch";

type Json = Record<string, unknown>;

export interface ColumnsDeletePlan {
  /** What else goes from the table with the columns (keys, indexes, checks, foreign keys). */
  lines: string[];
  /** Places to check by hand afterwards. */
  warnings: string[];
  /** Writes the delete in one batch; resolves to null when done, else why not (said). */
  commit(): Promise<string | null>;
}

/** The plan of deleting `request.columns` of a table, or the sentence saying why it is not made here. */
export async function planColumnsDelete(
  services: Pick<Services, "store" | "drafts">,
  qc: QueryClient,
  request: { database: string; key: string; columns: readonly string[]; label: string },
  resolved: TableView,
): Promise<ColumnsDeletePlan | string> {
  await services.drafts.flushAll();
  const { database, key } = request;
  const view = await qc.fetchQuery({ ...databaseViewQuery(qc, database), staleTime: 0 });
  const tables = view.view?.tables ?? [];
  const table = tables.find((t) => t.key === key) ?? resolved;
  const file = await qc.fetchQuery({ ...elementQuery(key), staleTime: 0 });
  const read = new Map<string, { hash: string; path: string }>([[key, { hash: file.hash, path: file.path }]]);
  const docs = await planDocuments(qc, database, key, tables, read);
  const doc = clone(file.json) as unknown as Json;
  const steps: ((d: Json) => void)[] = [];
  const lines: string[] = [];
  const warnings: string[] = [];
  const again = "delete the columns one at a time to see what goes with each.";
  for (const column of request.columns) {
    const plan = planPartDelete({ table: doc, part: { kind: "column", id: column }, view: table, docs, dialect: view.view?.dialect ?? "postgresql" });
    if (plan.blockers.length) return `${plan.subject} cannot be deleted: ${plan.blockers[0]}`;
    if (plan.others.length || plan.storage.length) {
      const names = plan.others.map((o) => `${o.kind} ${o.name}`);
      const bindings = plan.storage.length ? [`${plan.storage.length} storage ${plan.storage.length === 1 ? "binding" : "bindings"}`] : [];
      return `${plan.subject} reaches beyond this table (${[...names, ...bindings].join(", ")}); ${again}`;
    }
    const edit = plan.edits.get(key);
    if (!edit) return `The table has no column ${column} in its file.`;
    edit(doc);
    steps.push(edit);
    for (const line of plan.table) if (!lines.includes(line)) lines.push(line);
    for (const w of plan.warnings) if (!warnings.includes(w)) warnings.push(w);
  }
  return {
    lines,
    warnings,
    commit: () =>
      commitDocuments(services, qc, request.label, new Map([[key, (d: Json) => steps.forEach((s) => s(d))]]), {
        expected: new Map([...read].map(([id, r]) => [id, r.hash])),
      }),
  };
}
