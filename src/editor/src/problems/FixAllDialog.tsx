// Fix all (bulk-editing-design.md section 6): the findings of one rule fixed together. The documents are read in chunks, the
// fixes derived (fixAll.ts), the batch's dry run shown (elements changed, findings removed and added), then applied as one batch
// and one undo step.
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import * as endpoints from "@/api/endpoints";
import { applyBatchResult, keys, useIndex } from "@/api/queries";
import type { Diagnostic, ElementDocument, ElementSummary, ModelJson, RowImportPreview } from "@/api/types";
import { useServices } from "@/app/context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DryRunView } from "@/bulk/ReviewView";
import { readCurrent } from "@/explorer/rows";
import { clone } from "@/lib/json";
import { batchOf, planFixAll, unreadIds, type FixAllPlan } from "./fixAll";
import { fixDocuments } from "./quickFix";

interface Ready {
  plan: FixAllPlan;
  docs: Map<string, ElementDocument>;
  preview: RowImportPreview | null;
  refusal: string | null;
}

const json = (doc: ElementDocument | undefined) => doc?.json as ModelJson | undefined;

/** The most element names the dialog lists before "and N more". */
const MAX_NAMES = 50;

/** "Customer, Invoice and 3 more": the names of the elements a Fix all changes, A to Z. */
export function changedNames(ids: readonly string[], nameOf: (id: string) => string): string {
  const names = ids.map(nameOf).sort((a, b) => a.localeCompare(b));
  const shown = names.slice(0, MAX_NAMES).join(", ");
  return names.length > MAX_NAMES ? `${shown} and ${names.length - MAX_NAMES} more` : shown;
}

/**
 * The document each finding's id is in: an element's own id, or for a part (a right, a state) the element of the file the finding
 * sits in, from the index.
 */
export function filesOf(findings: readonly Diagnostic[], index: readonly Pick<ElementSummary, "id" | "path">[]): (id: string) => string {
  const ids = new Set(index.map((r) => r.id));
  const byPath = new Map(index.map((r) => [r.path, r.id]));
  const parts = new Map<string, string>();
  for (const d of findings) {
    if (!d.elementId || ids.has(d.elementId)) continue;
    const file = d.filePath ? byPath.get(d.filePath) : undefined;
    if (file) parts.set(d.elementId, file);
  }
  return (id) => parts.get(id) ?? id;
}

/**
 * Reads every document the plan changes that is not read yet (an operation such as set-lifecycle also changes the former lifecycle
 * or the other subjects), after saving their drafts: undo needs each one as it was, or it would delete it.
 */
export async function readUnread(plan: FixAllPlan, docs: Map<string, ElementDocument>, flush: (id: string) => Promise<unknown>): Promise<void> {
  const unread = unreadIds(plan, (id) => docs.has(id));
  for (const id of unread) await flush(id);
  for (const [id, doc] of await readCurrent(unread)) docs.set(id, doc);
}

/** Reads the findings' documents and what their fixes read, in chunks, until nothing new is named. */
async function readFor(findings: readonly Diagnostic[], fileOf: (id: string) => string): Promise<Map<string, ElementDocument>> {
  const docs = await readCurrent([...new Set(findings.map((d) => fileOf(d.elementId ?? "")).filter((x) => !!x))]);
  const have = (x: string) => json(docs.get(fileOf(x)));
  for (let round = 0; round < 3; round++) {
    const missing = new Set<string>();
    for (const d of findings) {
      const element = d.elementId ? have(d.elementId) : undefined;
      for (const id of fixDocuments(d, element, have)) if (!docs.has(fileOf(id))) missing.add(fileOf(id));
    }
    if (!missing.size) break;
    for (const [id, doc] of await readCurrent([...missing])) docs.set(id, doc);
  }
  return docs;
}

export function FixAllDialog({
  rule,
  findings,
  catalogFix,
  onClose,
}: {
  rule: string;
  findings: readonly Diagnostic[];
  catalogFix: string | null | undefined;
  onClose(): void;
}) {
  const services = useServices();
  const { queryClient, store, drafts } = services;
  const index = useIndex();
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const rows = index.data;
  // The plan is worked out once, when the index is there: a later index (after another change) does not start it over.
  const started = useRef(false);
  useEffect(() => {
    if (!rows || started.current) return;
    started.current = true;
    void (async () => {
      try {
        const fileOf = filesOf(findings, rows);
        for (const id of new Set(findings.map((d) => fileOf(d.elementId ?? "")).filter((x) => !!x))) await drafts.flush(id);
        const docs = await readFor(findings, fileOf);
        const plan = planFixAll(findings, catalogFix, (id) => json(docs.get(id)), fileOf);
        await readUnread(plan, docs, (id) => drafts.flush(id));
        let preview: RowImportPreview | null = null;
        let refusal: string | null = null;
        if (plan.ids.length) {
          const answer = await endpoints.previewBatch({ operations: batchOf(plan, (id) => docs.get(id)?.hash) } as never);
          if ("files" in answer) {
            preview = answer;
            if (answer.outcome !== "saved") refusal = answer.items.flatMap((i) => i.diagnostics)[0]?.message ?? `The fixes were refused (${answer.outcome}).`;
          } else refusal = answer.diagnostics[0]?.message ?? "The batch did not parse.";
        }
        setReady({ plan, docs, preview, refusal });
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [findings, catalogFix, drafts, rows]);

  const apply = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const { plan, docs } = ready;
      const result = await endpoints.applyBatch({ operations: batchOf(plan, (id) => docs.get(id)?.hash) } as never);
      if (!endpoints.isBatchResult(result)) return setError(result.diagnostics[0]?.message ?? "The batch did not parse.");
      if (result.outcome !== "saved") {
        const refused = result.items.find((i) => i.outcome !== "saved");
        return setError(
          result.outcome === "conflict"
            ? "An element changed since it was read. Close and try again."
            : (refused?.diagnostics[0]?.message ?? `The fixes were refused (${result.outcome}).`),
        );
      }
      applyBatchResult(queryClient, result);
      const after = await readCurrent(plan.ids);
      const ids = plan.ids.filter((id) => after.has(id));
      for (const id of ids) queryClient.setQueryData(keys.element(id), after.get(id));
      store.getState().pushUndo({
        label: `Fix all ${rule} (${plan.fixed})`,
        ids,
        before: ids.map((id) => {
          const doc = json(docs.get(id));
          return doc ? clone(doc) : null;
        }),
        after: ids.map((id) => clone(json(after.get(id))!)),
        afterHashes: ids.map((id) => after.get(id)!.hash),
      });
      void queryClient.invalidateQueries({ queryKey: keys.index });
      void queryClient.invalidateQueries({ queryKey: keys.validation });
      store.getState().notify(`Fixed ${plan.fixed} ${plan.fixed === 1 ? "finding" : "findings"} in one step.`);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const plan = ready?.plan;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide title={`Fix all ${rule}`} description="Every finding of this rule whose fix needs no choice, in one change you can undo.">
        <div className="flex max-h-[60vh] flex-col gap-1 overflow-auto text-12" data-testid="fix-all">
          {!ready && !error ? (
            <p className="flex items-center gap-1 text-secondary">
              <Loader2 className="size-3.5 animate-spin" aria-hidden /> Reading the elements…
            </p>
          ) : null}
          {plan ? (
            <p className="font-semibold" data-testid="fix-all-summary">
              {plan.fixed} {plan.fixed === 1 ? "finding" : "findings"} fixed in {plan.ids.length} {plan.ids.length === 1 ? "element" : "elements"}.
              {plan.skipped ? ` ${plan.skipped} skipped: their fix needs a choice, or cannot be worked out now.` : ""}
            </p>
          ) : null}
          {ready && plan?.ids.length ? (
            <p className="text-secondary" data-testid="fix-all-elements">
              Changes:{" "}
              {changedNames(plan.ids, (id) => {
                const name = (json(ready.docs.get(id)) as { name?: unknown } | undefined)?.name;
                return typeof name === "string" && name ? name : (rows?.find((r) => r.id === id)?.name ?? id);
              })}
            </p>
          ) : null}
          {ready?.refusal ? (
            <p role="alert" className="text-danger">
              {ready.refusal}
            </p>
          ) : null}
          {ready?.preview ? <DryRunView run={ready.preview} /> : null}
          {error ? (
            <p role="alert" className="text-danger">
              {error}
            </p>
          ) : null}
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!ready?.preview || !!ready.refusal || !plan?.ids.length || busy}
            onClick={() => void apply()}
            data-testid="fix-all-apply"
          >
            Apply
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
