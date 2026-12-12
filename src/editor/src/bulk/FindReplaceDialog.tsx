// Find and replace (bulk-editing-design.md section 5), from the Domain model root, a domain, or a selection of elements. It reads
// the rows of the chosen kinds (and their lists) in pages, finds the text in the chosen text columns, shows every change (element,
// column, before and after) with the rows import's dry run, and applies them as one batch and one undo step. Ids and references
// are never changed: references between elements are ids, so renaming never breaks them.
import { useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useIndex } from "@/api/queries";
import { useServices } from "@/app/context";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { ROW_KINDS } from "@/explorer/menus";
import { listsOf } from "@/explorer/rows";
import { KIND_LABELS } from "@/model/labels";
import type { ElementSummary } from "@/api/types";
import { findInSet, parseColumns, replacementSets, searchColumns, type FindOptions, type Replacement } from "./findReplace";
import { applySets, canApply, previewSets, readAllRows, readRowsOfIds, rowKindOf, type RowSetJson, type SetsPreview } from "./rows";
import { SetsPreviewView } from "./ReviewView";
import { MAX_SETS } from "./table";

export type FindScope = { scope: "model" } | { scope: "domain"; domain: string } | { scope: "selection"; ids: readonly string[] };

const kindLabel = (kind: string) => (kind.startsWith("custom:") ? kind.slice(7) : (KIND_LABELS[kind as keyof typeof KIND_LABELS] ?? kind));
/** Changes listed in the dialog; the rest are counted. */
const SHOWN = 500;

/** The domain and every domain under it. */
export function domainsUnder(rows: readonly Pick<ElementSummary, "id" | "kind" | "package">[], domain: string): string[] {
  const out = [domain];
  for (let i = 0; i < out.length; i++) for (const r of rows) if (r.kind === "package" && r.package === out[i] && !out.includes(r.id)) out.push(r.id);
  return out;
}

interface Found {
  sets: RowSetJson[];
  replacements: Replacement[];
  skipped: string[];
  preview: SetsPreview | null;
}

export function FindReplaceDialog({ scope, onClose }: { scope: FindScope; onClose(): void }) {
  const services = useServices();
  const index = useIndex();
  const rows = useMemo(() => index.data ?? [], [index.data]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const domains = useMemo(() => (scope.scope === "domain" ? domainsUnder(rows, scope.domain) : null), [rows, scope]);
  const inScope = useMemo(() => {
    if (scope.scope === "selection") return scope.ids.map((id) => byId.get(id)).filter((r): r is ElementSummary => !!r && ROW_KINDS.has(r.kind));
    return rows.filter((r) => ROW_KINDS.has(r.kind) && (!domains || (r.package !== null && domains.includes(r.package))));
  }, [scope, rows, byId, domains]);
  const kinds = useMemo(() => [...new Set(inScope.map(rowKindOf))].sort(), [inScope]);
  const where =
    scope.scope === "model"
      ? "the whole model"
      : scope.scope === "domain"
        ? (byId.get(scope.domain)?.name ?? "the domain")
        : `${scope.ids.length} selected ${scope.ids.length === 1 ? "element" : "elements"}`;

  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [name, setName] = useState(true);
  const [description, setDescription] = useState(true);
  const [others, setOthers] = useState("");
  const [chosen, setChosen] = useState<string[] | null>(null);
  const picked = chosen ?? kinds;
  const [lists, setLists] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const columns = [...(name ? ["name"] : []), ...(description ? ["description"] : []), ...parseColumns(others)];
  const options: FindOptions = { find, replace, matchCase, wholeWord };
  const ready = !!find && columns.length > 0 && picked.length > 0 && !busy;

  /** The row sets to search: per kind (and list), the scope's rows, read in pages or by ids in chunks. */
  const read = async (signal: AbortSignal) => {
    const sets: RowSetJson[] = [];
    const skipped: string[] = [];
    for (const kind of picked) {
      for (const list of ["", ...(lists ? listsOf(kind.startsWith("custom") ? "custom" : kind) : [])]) {
        if (signal.aborted) return { sets, skipped };
        setBusy(`Reading ${kindLabel(kind).toLowerCase()}${list ? ` ${list}` : ""}…`);
        const query = { ...(list ? { list } : {}), fields: columns };
        try {
          if (scope.scope === "selection") {
            const ids = inScope.filter((r) => rowKindOf(r) === kind).map((r) => r.id);
            sets.push(await readRowsOfIds(kind, ids, query));
          } else if (domains) {
            // One set per kind and list, whatever the number of domains: the rows of each domain are read, then put together.
            const all: RowSetJson = { kind, ...(list ? { list } : {}), columns: [], rows: [] };
            for (const d of domains) {
              const part = await readAllRows(kind, { ...query, package: d }, { signal });
              all.columns = [...all.columns, ...part.columns.filter((c) => !all.columns.includes(c))];
              all.rows.push(...part.rows);
            }
            sets.push(all);
          } else sets.push(await readAllRows(kind, query, { signal }));
        } catch (e) {
          skipped.push(`${kindLabel(kind)}${list ? ` ${list}` : ""}: ${(e as Error).message}`);
        }
      }
    }
    return { sets, skipped };
  };

  const search = async () => {
    setError(null);
    setFound(null);
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    try {
      const { sets, skipped } = await read(controller.signal);
      if (controller.signal.aborted) return;
      const replacements: Replacement[] = [];
      const changes: RowSetJson[] = [];
      for (const set of sets) {
        const mine = findInSet(set, searchColumns(set, columns), options);
        replacements.push(...mine);
        changes.push(...replacementSets(set, mine));
      }
      if (changes.length > MAX_SETS) {
        setError(`The changes need ${changes.length} row sets; one change takes ${MAX_SETS}. Choose fewer kinds or columns.`);
        return;
      }
      let preview: SetsPreview | null = null;
      if (changes.length) {
        setBusy("Checking the changes…");
        preview = await previewSets(changes);
      }
      setFound({ sets: changes, replacements, skipped, preview });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!found?.preview) return;
    setBusy("Applying…");
    try {
      const n = found.replacements.length;
      const outcome = await applySets(services, `Replace "${find}" (${n} ${n === 1 ? "change" : "changes"})`, found.sets, found.preview.changing);
      if (!outcome.ok) {
        setError(outcome.reason);
        return;
      }
      services.store.getState().notify(`Replaced: ${outcome.summary}.`);
      onClose();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (open) return;
        abort.current?.abort();
        onClose();
      }}
    >
      <DialogContent wide title="Find and replace" description={`In ${where}. Ids and references never change: renaming an element keeps every link to it.`}>
        <div className="grid grid-cols-2 gap-2" data-testid="find-replace">
          <Field label="Find">
            <Input
              autoFocus
              value={find}
              onChange={(e) => {
                setFind(e.target.value);
                setFound(null);
              }}
              data-testid="find-text"
            />
          </Field>
          <Field label="Replace with">
            <Input
              value={replace}
              onChange={(e) => {
                setReplace(e.target.value);
                setFound(null);
              }}
              data-testid="replace-text"
            />
          </Field>
          <div className="flex flex-col gap-1">
            <CheckboxField id="fr-case" label="Match case" checked={matchCase} onChange={(v) => (setMatchCase(v), setFound(null))} />
            <CheckboxField id="fr-word" label="Whole word" checked={wholeWord} onChange={(v) => (setWholeWord(v), setFound(null))} />
          </div>
          <div className="flex flex-col gap-1">
            <CheckboxField id="fr-name" label="Name" checked={name} onChange={(v) => (setName(v), setFound(null))} />
            <CheckboxField id="fr-description" label="Description" checked={description} onChange={(v) => (setDescription(v), setFound(null))} />
            <Field label="Other text columns (comma separated)">
              <Input value={others} placeholder="label, comment" onChange={(e) => (setOthers(e.target.value), setFound(null))} data-testid="find-columns" />
            </Field>
          </div>
          <fieldset className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <legend className="mb-1 text-12 text-secondary">Kinds</legend>
            {kinds.map((k) => (
              <CheckboxField
                key={k}
                id={`fr-kind-${k}`}
                label={`${kindLabel(k)} (${inScope.filter((r) => rowKindOf(r) === k).length})`}
                checked={picked.includes(k)}
                onChange={(v) => {
                  setChosen(v ? [...picked, k] : picked.filter((x) => x !== k));
                  setFound(null);
                }}
              />
            ))}
            <CheckboxField id="fr-lists" label="Also their lists (attributes, keys, ...)" checked={lists} onChange={(v) => (setLists(v), setFound(null))} />
          </fieldset>
        </div>
        {error ? (
          <p role="alert" className="text-12 text-danger">
            {error}
          </p>
        ) : null}
        {busy ? (
          <p className="flex items-center gap-1 text-12 text-secondary">
            <Loader2 className="size-3.5 animate-spin" aria-hidden /> {busy}
          </p>
        ) : null}
        {found ? <Results found={found} nameOf={(id) => byId.get(id)?.name ?? id} /> : null}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button disabled={!ready} onClick={() => void search()} data-testid="find-run">
            Find
          </Button>
          <Button
            variant="primary"
            disabled={!found?.preview || !canApply(found.preview.answer) || !!busy}
            onClick={() => void apply()}
            data-testid="find-apply"
          >
            Replace all
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Results({ found, nameOf }: { found: Found; nameOf(id: string): string }) {
  const { replacements, skipped, preview } = found;
  return (
    <div className="flex max-h-[45vh] flex-col gap-2 overflow-auto text-12" data-testid="find-results">
      <p className="font-semibold" data-testid="find-count">
        {replacements.length ? `${replacements.length} ${replacements.length === 1 ? "change" : "changes"}` : "No match."}
      </p>
      {skipped.map((s, i) => (
        <p key={i} className="text-secondary">
          Not searched: {s}
        </p>
      ))}
      {replacements.length ? (
        <table className="w-full text-left">
          <thead>
            <tr className="text-secondary">
              <th className="pr-2 font-medium">Element</th>
              <th className="pr-2 font-medium">Column</th>
              <th className="pr-2 font-medium">Before</th>
              <th className="font-medium">After</th>
            </tr>
          </thead>
          <tbody>
            {replacements.slice(0, SHOWN).map((r, i) => (
              <tr key={i} data-testid="find-change">
                <td className="pr-2 align-top" title={kindLabel(r.kind)}>
                  {r.parent ? `${nameOf(r.parent)} (${r.list})` : nameOf(r.id)}
                </td>
                <td className="pr-2 align-top font-mono text-11">{r.column}</td>
                <td className="pr-2 align-top text-secondary line-through">{r.before}</td>
                <td className="align-top">{r.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {replacements.length > SHOWN ? <p className="text-secondary">And {replacements.length - SHOWN} more.</p> : null}
      {preview ? <SetsPreviewView preview={preview} /> : null}
    </div>
  );
}
