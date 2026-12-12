import { requestQueue, shardTargetOf } from "@/l10n/queueTarget";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Info, RefreshCw, TriangleAlert, X } from "lucide-react";
import { keys, useIndex, useValidation, useValidationRules } from "@/api/queries";
import { EmptyState, Spinner } from "@/components/ui/misc";
import { useEditor } from "@/state/store";
import { indexLookup } from "@/model/index";
import { useServices } from "@/app/context";
import { useEditorNavigation } from "@/app/navigation";
import { countBySeverity, groupProblems } from "./group";
import { applyProblemFilter, onlyElement, setProblemElement, setProblemFilter, useProblemElement, useProblemFilter, type ProblemFilter } from "./filter";
import { hasDraftQuickFix, hasQuickFix } from "./quickFix";
import { QuickFixButton } from "./QuickFixButton";
import { CanonicalFixButton } from "./CanonicalFixButton";
import { canFixAll, ruleTitle } from "./fixAll";
import { FixAllDialog } from "./FixAllDialog";
import { hasCanonicalFix } from "./canonical";
import { Button } from "@/components/ui/button";
import { hasEditor, setView } from "@/editors/tabs";
import { vocabularyProblemTarget, type VocabularyProblemTarget } from "@/model/vocabularies";
import { displayName } from "@/model/model";
import type { Diagnostic, ElementSummary } from "@/api/types";
import { extensionPathOf } from "@/workspaces/generate/extensionsModel";
import { openExtensionsTab } from "@/workspaces/generate/packTabs";

function goToLabel(target: VocabularyProblemTarget, byId: ReadonlyMap<string, ElementSummary>): string {
  if (target.type === "settings") return `the global ${target.tab}`;
  if (target.type === "domain") return `${target.tab} of ${displayName(byId.get(target.domain))}`;
  return displayName(byId.get(target.id));
}

const ICON = { error: CircleAlert, warning: TriangleAlert, info: Info } as const;
const TONE = { error: "text-danger", warning: "text-warning", info: "text-accent" } as const;

export function useProblemGroups() {
  const { store } = useServices();
  const validation = useValidation();
  const index = useIndex();
  const drafts = useEditor(store, (s) => s.drafts);
  const groups = useMemo(
    () => groupProblems(validation.data?.diagnostics ?? [], Object.values(drafts), indexLookup(index.data).byId),
    [validation.data, drafts, index.data],
  );
  return { groups, validation };
}

/** The groups the panel shows after the severity filter, with the counts of every severity and of the hidden ones. */
export function useVisibleProblemGroups(narrow = false) {
  const { groups: every, validation } = useProblemGroups();
  const only = useProblemElement();
  // The panel itself narrows to one element (the line under an editor's title opens it so); the tab's count never does.
  const groups = useMemo(() => (narrow ? onlyElement(every, only) : every), [every, only, narrow]);
  const filter = useProblemFilter();
  const counts = useMemo(() => countBySeverity(groups), [groups]);
  const visible = useMemo(() => applyProblemFilter(groups, filter), [groups, filter]);
  return { groups: visible.groups, hidden: visible.hidden, counts, filter, validation };
}

const CHIPS: { key: keyof ProblemFilter; label: string; count: keyof ReturnType<typeof countBySeverity>; tone: string }[] = [
  { key: "errors", label: "Errors", count: "errors", tone: "text-danger" },
  { key: "warnings", label: "Warnings", count: "warnings", tone: "text-warning" },
  { key: "infos", label: "Information", count: "infos", tone: "text-accent" },
];

/** The filter chips and Validate again, above the list. */
function ProblemsHeader({
  counts,
  filter,
  hidden,
  only,
}: {
  counts: ReturnType<typeof countBySeverity>;
  filter: ProblemFilter;
  hidden: number;
  only: string | null;
}) {
  const qc = useQueryClient();
  const index = useIndex();
  const onlyName = only ? displayName(indexLookup(index.data).byId.get(only) ?? { id: only, kind: "entity", name: only }) : "";
  return (
    <div className="flex h-7 shrink-0 items-center gap-1 border-b border-default px-2" data-testid="problems-header">
      {CHIPS.map((c) => (
        <Button
          key={c.key}
          size="sm"
          variant={filter[c.key] ? "secondary" : "ghost"}
          aria-pressed={filter[c.key]}
          label={filter[c.key] ? `Hide ${c.label.toLowerCase()}` : `Show ${c.label.toLowerCase()}`}
          onClick={() => setProblemFilter({ ...filter, [c.key]: !filter[c.key] })}
          data-testid={`problem-filter-${c.key}`}
        >
          <span className={filter[c.key] ? c.tone : "text-secondary"}>{c.label}</span>
          <span className="text-secondary">{counts[c.count]}</span>
        </Button>
      ))}
      {only ? (
        <Button
          size="sm"
          variant="secondary"
          label="Show the problems of every element again"
          data-testid="problems-only"
          onClick={() => setProblemElement(null)}
        >
          Only {onlyName} <X />
        </Button>
      ) : null}
      {hidden ? (
        <span className="text-11 text-secondary" data-testid="problems-hidden">
          {hidden} hidden
        </span>
      ) : null}
      <Button
        size="sm"
        variant="ghost"
        className="ml-auto"
        label="Validate again: run every rule over the whole model now"
        onClick={() => void qc.invalidateQueries({ queryKey: keys.validation, exact: true })}
        data-testid="problems-validate"
      >
        <RefreshCw /> Validate again
      </Button>
    </div>
  );
}

/** The rules whose shown, saved findings can be fixed all at once (two or more of them), with those findings. */
export function fixAllRules(
  groups: readonly { unsaved?: boolean; diagnostics: readonly Diagnostic[] }[],
  fixes: ReadonlyMap<string, string | null>,
): { rule: string; findings: Diagnostic[] }[] {
  const byRule = new Map<string, Diagnostic[]>();
  for (const g of groups) {
    if (g.unsaved) continue;
    for (const d of g.diagnostics) if (d.elementId && canFixAll(d.rule, fixes.get(d.rule))) byRule.set(d.rule, [...(byRule.get(d.rule) ?? []), d]);
  }
  return [...byRule]
    .filter(([, list]) => list.length > 1)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([rule, findings]) => ({ rule, findings }));
}

/** Fix all: one button per rule with two or more findings whose fix needs no choice. */
function FixAllBar({
  rules,
  fixes,
  descriptions,
}: {
  rules: { rule: string; findings: Diagnostic[] }[];
  fixes: ReadonlyMap<string, string | null>;
  descriptions: ReadonlyMap<string, string>;
}) {
  const [open, setOpen] = useState<{ rule: string; findings: Diagnostic[] } | null>(null);
  if (!rules.length) return null;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-default px-2 py-0.5 text-12" data-testid="fix-all-bar">
      <span className="text-secondary">Fix all:</span>
      {rules.map((r) => (
        <Button
          key={r.rule}
          size="sm"
          variant="ghost"
          label={`${r.rule}: fix its ${r.findings.length} findings in one step, after a preview`}
          onClick={() => setOpen(r)}
          data-testid={`fix-all-${r.rule}`}
        >
          {ruleTitle(descriptions.get(r.rule), r.rule)} <span className="text-secondary">{r.findings.length}</span>
        </Button>
      ))}
      {open ? <FixAllDialog rule={open.rule} findings={open.findings} catalogFix={fixes.get(open.rule)} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

export function ProblemsPanel() {
  const { groups, hidden, counts, filter, validation } = useVisibleProblemGroups(true);
  const only = useProblemElement();
  const index = useIndex();
  const lookup = indexLookup(index.data);
  const { reveal, select, openEditor, openSettings, openWorkspace } = useEditorNavigation();
  const { store } = useServices();
  const rules = useValidationRules();
  const fixes = useMemo(() => new Map((rules.data ?? []).map((r) => [r.id, r.quickFix ?? null])), [rules.data]);
  const drafts = useEditor(store, (s) => s.drafts);
  const fixAll = useMemo(() => fixAllRules(groups, fixes), [groups, fixes]);
  const descriptions = useMemo(() => new Map((rules.data ?? []).map((r) => [r.id, r.description ?? ""])), [rules.data]);
  /** MQ2008 and MQ3021 (explorer-redesign.md 1.11): the element's marks in its editor, or the vocabulary's own tab. */
  const goToVocabulary = (target: NonNullable<ReturnType<typeof vocabularyProblemTarget>>) => {
    if (target.type === "settings") return openSettings(target.tab);
    const id = target.type === "element" ? target.id : target.domain;
    const summary = lookup.byId.get(id);
    if (!summary) return;
    if (target.type === "domain") store.getState().updateEditors((e) => setView(e, "package", target.tab));
    if (hasEditor(summary.kind, summary)) openEditor(summary, false);
    else reveal(summary);
  };
  /** A finding located in an extension file (a rule that does not load, an invalid schema) opens that file on the Extensions tab. */
  const openExtension = (d: Diagnostic): boolean => {
    const path = extensionPathOf(d);
    if (!path) return false;
    store.getState().setGeneration(openExtensionsTab(store.getState().generation, path));
    openWorkspace("generate");
    return true;
  };
  if (validation.isPending) return <Spinner label="Validating" />;
  const total = counts.errors + counts.warnings + counts.infos;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ProblemsHeader counts={counts} filter={filter} hidden={hidden} only={only} />
      <FixAllBar rules={fixAll} fixes={fixes} descriptions={descriptions} />
      {!total ? (
        <EmptyState title="No problems">The model validates cleanly.</EmptyState>
      ) : !groups.length ? (
        <EmptyState title="No problems shown">{`${hidden} ${hidden === 1 ? "finding is" : "findings are"} hidden by the filter above.`}</EmptyState>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col overflow-auto py-1" aria-label="Problems by element" data-testid="problems-list">
          {groups.map((group) => (
            <li key={group.key}>
              <div className="flex h-7 items-center gap-2 px-2 text-12 font-semibold">
                <span>{group.label}</span>
                <span className="font-normal text-secondary">{group.diagnostics.length}</span>
              </div>
              <ul>
                {group.diagnostics.map((d, i) => {
                  const Icon = ICON[d.severity];
                  const target = vocabularyProblemTarget(d.rule, group.elementId, index.data ?? []);
                  return (
                    <li key={i} className="flex items-start" aria-label={`${d.severity} ${d.rule}: ${d.message}`}>
                      <button
                        type="button"
                        data-testid={`problem-${d.rule}`}
                        className="flex min-w-0 flex-1 items-start gap-2 px-2 py-1 text-left text-12 hover:bg-accent-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                        onClick={() => {
                          const summary = group.elementId ? lookup.byId.get(group.elementId) : undefined;
                          if (openExtension(d)) return;
                          const shard = !summary ? shardTargetOf(d) : null;
                          if (shard) {
                            requestQueue(shard);
                            openSettings("locales");
                            return;
                          }
                          if (summary && hasEditor(summary.kind, summary)) openEditor(summary, false, d.jsonPointer);
                          else if (summary) reveal(summary, d.jsonPointer);
                          else if (group.elementId) select([group.elementId], d.jsonPointer);
                        }}
                      >
                        <Icon className={`mt-0.5 size-3.5 shrink-0 ${TONE[d.severity]}`} aria-label={d.severity} />
                        <span className="font-mono text-secondary">{d.rule}</span>
                        <span className="flex-1">{d.message}</span>
                        {d.jsonPointer ? <span className="font-mono text-11 text-secondary">{d.jsonPointer}</span> : null}
                      </button>
                      {(!group.unsaved || hasDraftQuickFix(d.rule)) && hasQuickFix(d.rule, fixes.get(d.rule)) ? (
                        <QuickFixButton
                          diagnostic={d}
                          catalogFix={fixes.get(d.rule)}
                          draft={group.unsaved && group.elementId ? drafts[group.elementId]?.json : undefined}
                        />
                      ) : null}
                      {!group.unsaved && hasCanonicalFix(d) ? <CanonicalFixButton diagnostic={d} /> : null}
                      {target ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="mr-2 shrink-0"
                          data-testid={`problem-goto-${d.rule}`}
                          aria-label={`Go to ${goToLabel(target, lookup.byId)}`}
                          onClick={() => goToVocabulary(target)}
                        >
                          Go to
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
