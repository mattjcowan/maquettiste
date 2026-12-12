// Fix all (bulk-editing-design.md section 6): every finding of one rule fixed in one batch and one undo step, when its quick fix
// needs no choice and no dialog (a plain update, or a batch operation with nothing to pick). Pure: the plan is derived from the
// documents read; a second finding on one document is derived from the first one's result, so the fixes add up; a finding whose
// fix cannot be derived is skipped and counted.
import type { Diagnostic, ModelJson } from "@/api/types";
import { deriveQuickFix, hasQuickFix, type QuickFix } from "./quickFix";
import { STORAGE_FIX_RULES } from "./storageFix";

/** Whether a rule's findings can be fixed all at once: its quick fix never asks, never opens a dialog and never leaves the model. */
export function canFixAll(rule: string, catalogFix: string | null | undefined): boolean {
  if (!hasQuickFix(rule, catalogFix)) return false;
  // Sync enum and sync codes show their dry run in a dialog; the verbs' fixes may ask for a name; storage fixes offer several
  // ways; MQ9026 opens a tab.
  if (catalogFix === "sync-enum" || catalogFix === "sync-codes") return false;
  if (rule.startsWith("MQ97") || (STORAGE_FIX_RULES as readonly string[]).includes(rule) || rule === "MQ9026" || rule === "MQ9206") return false;
  return true;
}

type Operation = Extract<QuickFix, { kind: "operation" }>;

/** One batch: the documents to update (as changed by every fix on them) and the operations to run. */
export interface FixAllPlan {
  /** The new document per element id, after every update fix on it. */
  updates: Map<string, ModelJson>;
  operations: Operation[];
  /** Every document the batch may change: the undo step's before and after. */
  ids: string[];
  fixed: number;
  skipped: number;
}

/** Pointers of one document, last first: removing `/a/3` before `/a/1` keeps `/a/1` where it was. */
const byPointerDesc = (a: Diagnostic, b: Diagnostic) =>
  (b.jsonPointer ?? "").localeCompare(a.jsonPointer ?? "", "en", { numeric: true }) || a.message.localeCompare(b.message);

/**
 * The plan of a rule's findings. `doc` answers the documents read (the findings' elements and what their fixes read). Each update
 * is derived from the document as the fixes before it left it. An operation is kept once; one on a document another fix updates
 * is skipped (the next Fix all finds it again), as is any fix with a choice or of another kind. `fileOf` names the document an id
 * is in: a finding of a part (a right, a state) carries the part's id, and its document is the file it sits in.
 */
export function planFixAll(
  findings: readonly Diagnostic[],
  catalogFix: string | null | undefined,
  doc: (id: string) => ModelJson | undefined,
  fileOf: (id: string) => string = (id) => id,
  derive: typeof deriveQuickFix = deriveQuickFix,
): FixAllPlan {
  const working = new Map<string, ModelJson>();
  const current = (id: string) => working.get(fileOf(id)) ?? doc(fileOf(id));
  const owner = (d: Diagnostic) => fileOf(d.elementId ?? "");
  const operations: Operation[] = [];
  /** The findings each kept operation fixes (several findings can share one operation). */
  const opFindings = new Map<string, number>();
  const keyOf = (o: Operation) => `${o.op}|${o.id}|${o.target ?? ""}`;
  let fixed = 0;
  let skipped = 0;
  const ordered = [...findings].sort((a, b) => owner(a).localeCompare(owner(b)) || byPointerDesc(a, b));
  // Two findings at one place are one fix: the second would change what the first left there.
  const places = new Map<string, boolean>();
  for (const d of ordered) {
    const place = `${owner(d)}#${d.jsonPointer ?? ""}`;
    const done = places.get(place);
    if (done !== undefined) {
      if (done) fixed++;
      else skipped++;
      continue;
    }
    let fix: QuickFix | null = null;
    try {
      fix = d.elementId ? derive(d, catalogFix, current) : null;
    } catch {
      fix = null;
    }
    if (fix?.kind === "update") {
      working.set(fix.id, fix.json);
      fixed++;
    } else if (fix?.kind === "operation" && !fix.choices?.length) {
      const key = keyOf(fix);
      if (!opFindings.has(key)) operations.push(fix);
      opFindings.set(key, (opFindings.get(key) ?? 0) + 1);
      fixed++;
    } else skipped++;
    places.set(place, fix?.kind === "update" || (fix?.kind === "operation" && !fix.choices?.length));
  }
  // An operation on a document an update changes would not see the update's hash: it waits for the next Fix all.
  const kept = operations.filter((o) => !o.ids.some((id) => working.has(id)));
  // Every finding a dropped operation would have fixed is skipped, not one per operation.
  for (const o of operations) {
    if (kept.includes(o)) continue;
    const n = opFindings.get(keyOf(o)) ?? 0;
    fixed -= n;
    skipped += n;
  }
  const ids = [...new Set([...working.keys(), ...kept.flatMap((o) => o.ids)])];
  return { updates: working, operations: kept, ids, fixed, skipped };
}

/** The documents the plan changes that were not read yet: an operation may change more than its finding names (set-lifecycle). */
export const unreadIds = (plan: Pick<FixAllPlan, "ids">, have: (id: string) => boolean): string[] => plan.ids.filter((id) => !have(id));

/**
 * A rule's short title for a button, from its description: the text before the first colon, semicolon or full stop, at most
 * 60 characters. "An allow right in a lifecycle that allows by default: …" gives "An allow right in a lifecycle that allows by default".
 */
export function ruleTitle(description: string | null | undefined, rule: string): string {
  const text = (description ?? "").split(/[:;]|\.(\s|$)/)[0]?.trim() ?? "";
  if (!text) return rule;
  return text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text;
}

/** The batch's operations: each update with the hash of the document read, then the named operations. */
export function batchOf(plan: FixAllPlan, hashOf: (id: string) => string | undefined): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const [id, element] of plan.updates) out.push({ op: "update", id, expectedHash: hashOf(id), element });
  for (const o of plan.operations)
    out.push(
      o.op === "text-to-trees" || o.op === "use-subjects"
        ? { op: o.op, elementIds: [o.id] }
        : { op: o.op, id: o.id, ...(o.target ? { target: o.target } : {}) },
    );
  return out;
}
