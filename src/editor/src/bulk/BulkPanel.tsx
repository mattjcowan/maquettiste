// The inspector for many selected elements, of one kind or several (bulk-editing-design.md section 3): the count per kind,
// stereotypes and tags on all, some or none of them (add to all, remove from all), the plain fields every selected kind has
// (a value when all agree, "Mixed" otherwise; setting one sets it on all), Export rows of these and Delete. Every change reads the
// picked elements' rows just before, then goes through the rows import as one batch and one undo step.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Minus, Plus, Trash2, X } from "lucide-react";
import { useIndex } from "@/api/queries";
import type { ElementSummary } from "@/api/types";
import { useServices } from "@/app/context";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { SectionTitle } from "@/components/ui/misc";
import { useVocabularies } from "@/inspector/fields";
import { indexLookup } from "@/model/index";
import { commonDomain } from "@/model/vocabularies";
import { requestDelete } from "@/explorer/deleteRequest";
import { downloadCsv, rowsFileName } from "@/explorer/rows";
import { displayName } from "@/model/model";
import { fieldWords } from "@/model/labels";
import type { KindField } from "./kindFields";
import {
  byRowKind,
  fieldSets,
  fieldState,
  idsOfSets,
  kindCounts,
  leftOut,
  markChips,
  markSets,
  parseFieldInput,
  typedFieldChange,
  canClearField,
  sharedFields,
  stereotypeBlock,
  supports,
  valueText,
  type MarkField,
} from "./panel";
import { applySets, exportRowsOfIds, readRowsOfIds, type RowSetJson } from "./rows";

/** The most elements one delete plan takes. */
const MAX_DELETE = 200;

type Row = ElementSummary & { type?: string | null };

/** A short hash of the selection's hashes: the field values are read again whenever a selected element changes. */
function signature(rows: readonly Row[]): string {
  let h = 2166136261;
  for (const r of rows) for (const c of r.id + r.hash) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return `${rows.length}:${(h >>> 0).toString(36)}`;
}

export function BulkPanel({ ids }: { ids: string[] }) {
  const services = useServices();
  const { store, drafts } = services;
  const index = useIndex();
  const lookup = indexLookup(index.data);
  const rows = useMemo(() => ids.map((id) => lookup.byId.get(id) as Row | undefined).filter((r): r is Row => !!r), [ids, lookup]);
  const kinds = useMemo(() => [...new Set(rows.map((r) => r.kind))], [rows]);
  const groups = useMemo(() => byRowKind(rows), [rows]);
  const domain = commonDomain(
    rows.map((r) => (r.kind === "package" ? r.id : r.package)),
    index.data ?? [],
  );
  const vocab = useVocabularies(kinds.length === 1 ? kinds[0] : "entity", domain);
  const shared = useMemo(() => sharedFields(kinds), [kinds]);
  const [busy, setBusy] = useState(false);

  // The shared fields' values: the picked elements' rows, trimmed to those fields, read by ids in chunks.
  const values = useQuery({
    queryKey: ["bulk-fields", signature(rows), shared.map((f) => f.name).join(",")],
    enabled: shared.length > 0 && rows.length > 0,
    staleTime: Infinity,
    queryFn: async () => {
      const read: RowSetJson[] = [];
      for (const [kind, members] of groups)
        read.push(
          await readRowsOfIds(
            kind,
            members.map((m) => m.id),
            { fields: shared.map((f) => f.name) },
          ),
        );
      return read.flatMap((s) => s.rows);
    },
  });

  /** Reads the rows of the kinds `able` keeps (after saving drafts), builds the sets, and applies them as one change. */
  const change = async (label: string, fields: string[], able: (kind: string) => boolean, build: (current: RowSetJson[]) => RowSetJson[]) => {
    setBusy(true);
    try {
      await drafts.flushAll();
      const current: RowSetJson[] = [];
      for (const [kind, members] of groups)
        if (able(kind.startsWith("custom") ? "custom" : kind))
          current.push(
            await readRowsOfIds(
              kind,
              members.map((m) => m.id),
              { fields },
            ),
          );
      const sets = build(current);
      if (!sets.length) {
        store.getState().notify(`${label}: nothing to change.`);
        return;
      }
      const outcome = await applySets(services, label, sets, idsOfSets(sets));
      if (!outcome.ok) store.getState().notify(`${label} failed: ${outcome.reason}`, "error");
      else {
        const n = idsOfSets(sets).length;
        store.getState().notify(`${label}: ${n} ${n === 1 ? "element" : "elements"} changed in one step.`);
      }
    } catch (e) {
      store.getState().notify(`${label} failed: ${(e as Error).message}`, "error");
    } finally {
      setBusy(false);
    }
  };
  const mark = (field: MarkField, key: string, add: boolean) => {
    const what = field === "tags" ? `tag ${key}` : `«${key}»`;
    void change(
      add ? `Add ${what}` : `Remove ${what}`,
      [field],
      (k) => supports(k, field),
      (current) => markSets(current, field, key, add),
    );
  };
  const setField = (field: KindField, value: unknown, shown: string) =>
    void change(
      `Set ${fieldWords(field.name)}${shown ? ` to ${shown}` : " to no value"}`,
      [field.name],
      () => true,
      (current) => fieldSets(current, field.name, value),
    );

  const stereotypeOptions = vocab.allStereotypes
    .filter((s) => !s.appliesTo?.length || kinds.every((k) => (s.appliesTo as string[]).includes(k)))
    .map((s) => ({ value: s.key, label: `«${s.key}»` }));
  const tagOptions = vocab.tags.map((t) => ({ value: t.value, label: t.label }));
  const stereotypeBlocked = (key: string) => stereotypeBlock(key, vocab.allStereotypes.find((s) => s.key === key)?.appliesTo as string[] | undefined, kinds);

  const exportThese = async () => {
    setBusy(true);
    try {
      for (const [kind, members] of groups)
        downloadCsv(
          await exportRowsOfIds(
            kind,
            members.map((m) => m.id),
          ),
          rowsFileName(kind, ""),
        );
      const files = [...groups.keys()].map((kind) => rowsFileName(kind, ""));
      store
        .getState()
        .notify(
          files.length > 1
            ? `Exported the rows of ${rows.length} elements as ${files.length} files, one per kind: ${files.join(", ")}.`
            : `Exported the rows of ${rows.length} elements.`,
        );
    } catch (e) {
      store.getState().notify(`Export failed: ${(e as Error).message}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Inspector: many elements" className="flex h-full flex-col gap-2 overflow-auto bg-surface p-2" data-testid="bulk-inspector">
      <div>
        <h2 className="text-14 font-semibold">{rows.length} elements selected</h2>
        <p className="text-12 text-secondary" data-testid="bulk-kinds">
          {kindCounts(rows)
            .map((k) => `${k.label} ${k.count}`)
            .join(" · ")}
        </p>
      </div>
      <MarkSection
        title="Stereotypes"
        field="stereotypes"
        rows={rows}
        options={stereotypeOptions}
        format={(k) => `«${k}»`}
        busy={busy}
        blocked={stereotypeBlocked}
        onChange={(key, add) => mark("stereotypes", key, add)}
      />
      <MarkSection title="Tags" field="tags" rows={rows} options={tagOptions} format={(k) => k} busy={busy} onChange={(key, add) => mark("tags", key, add)} />
      {shared.length ? (
        <div className="flex flex-col gap-1" data-testid="bulk-fields">
          <SectionTitle>Shared fields</SectionTitle>
          {shared.map((f) => {
            const state = values.data ? fieldState(values.data.map((r) => r[f.name])) : null;
            return (
              <FieldRow key={f.name} field={f} state={state} busy={busy} categories={vocab.categories} onSet={(value, shown) => setField(f, value, shown)} />
            );
          })}
        </div>
      ) : (
        <p className="text-12 text-secondary">These kinds share no plain field besides their names.</p>
      )}
      <div className="mt-auto flex flex-wrap gap-2 border-t border-default pt-2">
        <Button size="sm" disabled={busy} onClick={() => void exportThese()} data-testid="bulk-export">
          <Download /> Export rows of these
        </Button>
        <Button
          size="sm"
          variant="danger"
          disabled={busy || rows.length > MAX_DELETE}
          title={rows.length > MAX_DELETE ? `Delete takes up to ${MAX_DELETE} elements at once.` : undefined}
          onClick={() => requestDelete({ ids: rows.map((r) => r.id), names: new Map(rows.map((r) => [r.id, displayName(r)])) })}
          data-testid="bulk-delete"
        >
          <Trash2 /> Delete {rows.length}
        </Button>
      </div>
    </section>
  );
}

function MarkSection({
  title,
  field,
  rows,
  options,
  format,
  busy,
  blocked = () => null,
  onChange,
}: {
  title: string;
  field: MarkField;
  rows: readonly Row[];
  options: { value: string; label: string }[];
  format: (key: string) => string;
  busy: boolean;
  /** Why the key cannot be added to all of them (a stereotype that does not apply to a selected kind), or null. */
  blocked?: (key: string) => string | null;
  onChange: (key: string, add: boolean) => void;
}) {
  const [picked, setPicked] = useState("");
  const chips = markChips(rows, field);
  const out = leftOut(rows, field);
  const noun = field === "tags" ? "tag" : "stereotype";
  return (
    <div className="flex flex-col gap-1" data-testid={`bulk-${field}`}>
      <SectionTitle>{title}</SectionTitle>
      <div className="flex flex-wrap gap-1">
        {chips.length ? null : <span className="text-12 text-secondary">None of them has a {noun}.</span>}
        {chips.map((c) => {
          const block = c.state === "some" ? blocked(c.key) : null;
          return (
            <span
              key={c.key}
              className={
                c.state === "all"
                  ? "inline-flex h-6 items-center gap-1 rounded-control border border-default bg-accent-subtle pl-1.5 text-12"
                  : "inline-flex h-6 items-center gap-1 rounded-control border border-dashed border-default pl-1.5 text-12 text-secondary"
              }
              data-testid={`bulk-chip-${c.key}`}
              data-state={c.state}
            >
              {format(c.key)}
              {c.state === "some" ? (
                <>
                  <span className="text-11">
                    {c.count}/{c.of}
                  </span>
                  {/* A disabled button shows no tooltip: the span around it says why it is off. */}
                  <span title={block ?? undefined} className="inline-flex">
                    <Button
                      size="icon-row"
                      variant="ghost"
                      disabled={busy || !!block}
                      label={block ?? `Add ${format(c.key)} to all`}
                      onClick={() => onChange(c.key, true)}
                    >
                      <Plus />
                    </Button>
                  </span>
                </>
              ) : null}
              <Button size="icon-row" variant="ghost" disabled={busy} label={`Remove ${format(c.key)} from all`} onClick={() => onChange(c.key, false)}>
                {c.state === "some" ? <Minus /> : <X />}
              </Button>
            </span>
          );
        })}
      </div>
      <div className="flex gap-1">
        <Select
          aria-label={`A ${noun} to add to all`}
          value={picked}
          onChange={(e) => setPicked(e.target.value)}
          className="flex-1"
          data-testid={`bulk-${field}-pick`}
        >
          <option value="">Add a {noun} to all…</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        <Button
          size="sm"
          disabled={!picked || busy}
          onClick={() => {
            onChange(picked, true);
            setPicked("");
          }}
          data-testid={`bulk-${field}-add`}
        >
          Add
        </Button>
      </div>
      {out ? (
        <p className="text-11 text-secondary">
          {out} of the selected {out === 1 ? "element has" : "elements have"} no {title.toLowerCase()}: left out of these changes.
        </p>
      ) : null}
    </div>
  );
}

function FieldRow({
  field,
  state,
  busy,
  categories,
  onSet,
}: {
  field: KindField;
  state: { mixed: boolean; value: unknown } | null;
  busy: boolean;
  categories: { value: string; label: string }[];
  onSet: (value: unknown, shown: string) => void;
}) {
  const current = state && !state.mixed ? valueText(state.value) : "";
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? current;
  const placeholder = !state ? "Reading…" : state.mixed ? "Mixed" : "";
  const id = `bulk-field-${field.name}`;
  const commit = (value: string) => {
    setText(null);
    if (typedFieldChange(state, current, value) === null) return;
    const label = field.type === "ref" ? (categories.find((c) => c.value === value)?.label ?? value) : value;
    onSet(parseFieldInput(field, value), label);
  };
  const choices =
    field.type === "boolean"
      ? [
          { value: "true", label: "Yes" },
          { value: "false", label: "No" },
        ]
      : field.type === "choice"
        ? (field.values ?? []).map((v) => ({ value: v, label: v }))
        : field.type === "ref"
          ? categories
          : null;
  return (
    <div className="grid grid-cols-[7rem_1fr_auto] items-center gap-1 text-12" data-testid={id}>
      <label htmlFor={id} className="truncate text-secondary" title={field.name}>
        {fieldWords(field.name)}
      </label>
      {choices ? (
        <Select
          id={id}
          value={state?.mixed ? "\u0000" : shown}
          disabled={busy || !state}
          onChange={(e) => {
            // Choosing (no value) is explicit; the Mixed entry itself changes nothing.
            setText(null);
            if (e.target.value === "\u0000") return;
            const label = field.type === "ref" ? (categories.find((c) => c.value === e.target.value)?.label ?? e.target.value) : e.target.value;
            onSet(parseFieldInput(field, e.target.value), label);
          }}
        >
          {state?.mixed ? <option value={"\u0000"}>Mixed</option> : null}
          <option value="">(no value)</option>
          {choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          id={id}
          type={field.type === "number" ? "number" : "text"}
          value={shown}
          placeholder={placeholder}
          disabled={busy || !state}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== null && commit(text)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit(e.currentTarget.value);
            if (e.key === "Escape") setText(null);
          }}
        />
      )}
      <Button
        size="icon-row"
        variant="ghost"
        disabled={busy || !canClearField(state)}
        label={`Clear ${fieldWords(field.name)} on all of them`}
        onClick={() => onSet(undefined, "")}
        data-testid={`${id}-clear`}
      >
        <X />
      </Button>
    </div>
  );
}
