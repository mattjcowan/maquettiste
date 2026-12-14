// The frame every element editor shares (explorer-redesign.md 3.6): a header with the name, the save status, the
// display names and the description, a band of top controls, and sub-tabs. The sub-tab shown is kept per kind in the
// editor store, so moving to another element of the kind keeps it.
import { TranslationsSection } from "@/l10n/TranslationsSection";
import { HeaderTextFields } from "@/l10n/HeaderTextFields";
import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { useIndex, useProject } from "@/api/queries";
import type { ElementSummary, StereotypeDoc } from "@/api/types";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useScrollStrip } from "@/components/ui/scrollStrip";
import { EmptyState, Spinner } from "@/components/ui/misc";
import { Field, Input, Select } from "@/components/ui/input";
import { SectionTitle } from "@/components/ui/misc";
import { KindIcon } from "@/app/icons";
import { useServices } from "@/app/context";
import { useEditor, type Draft } from "@/state/store";
import { displayName, KIND_LABELS } from "@/model/model";
import { EDITOR_LABELS, EDITOR_TAB_LABELS, GROUP_LABELS, RIGHT_LABELS, TRIGGER_LABELS } from "@/model/labels";
import { local } from "@/lib/storage";
import { FindingsSummary } from "@/problems/findings";
import { entryIdsOf, useProblems } from "./process/shared";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { indexLookup } from "@/model/index";
import { useDefinition } from "@/inspector/definition";
import { useDraftDocument } from "@/inspector/useDraft";
import { markDomainOf } from "@/model/vocabularies";
import { ChipsEditor, setOptional, TextField, useVocabularies, type FormProps } from "@/inspector/fields";
import { applicableExtensions, SchemaForm } from "@/inspector/SchemaForm";
import { ElementPropertyBag } from "@/inspector/PropertyBag";
import { declaredKeys } from "@/inspector/propertyBag";
import { statusBadge, useInspectorContext } from "@/inspector/Inspector";
import { showsElement } from "@/inspector/context";
import { setView, type EditorKind } from "./tabs";

type Rec = Record<string, unknown>;

export interface EditorSubTab {
  value: string;
  label: string;
  content: ReactNode;
  /** Shown but not selectable (the entity editor's Inheritance tab outside a hierarchy); the frame falls back to the first tab. */
  disabled?: boolean;
  /** The trigger's tooltip, such as why the tab is disabled. */
  title?: string;
  /** The content fills the tab and scrolls itself (the Seed data grid): no padding, no outer scroll. */
  fill?: boolean;
  /** The tab needs the room: the header fields and the top controls fold away while it is open (the Revisions tab). */
  compact?: boolean;
}

/** The DOM id prefix of an editor's fields: distinct from the inspector's when both show one element. */
export const domIdOf = (id: string) => `editor-${id}`;

export interface EditorContext extends FormProps {
  kind: EditorKind;
  summary: ElementSummary | undefined;
  name: string;
}

/** Loads an element for an editor: its context once loaded, else the loading or error state to render. */
export function useEditorContext(id: string, kind: EditorKind): { ctx: EditorContext | null; fallback: ReactNode; draft: Draft | undefined } {
  const { element, draft, json, edit, flush } = useDraftDocument(id);
  const index = useIndex();
  const summary = indexLookup(index.data).byId.get(id);
  if (element.isPending && !json) return { ctx: null, fallback: <Spinner label="Loading element" />, draft };
  if (element.error && !json)
    return { ctx: null, fallback: <EmptyState title="This element could not be loaded">{String((element.error as Error).message)}</EmptyState>, draft };
  if (!json) return { ctx: null, fallback: null, draft };
  const name = String((json as Rec).name ?? "") || displayName(summary);
  return {
    ctx: { id, kind, json, doc: element.data, edit, flush: () => void flush(), diagnostics: draft?.diagnostics ?? [], summary, name },
    fallback: null,
    draft,
  };
}

/** The editor's layout: header, top controls and sub-tabs. */
/**
 * Whether a finding belongs to the rights or the trigger points (the rules MQ9901 to MQ9906 and MQ8101 to MQ8107, or a finding on
 * a row of either grid): it shows on its row and in Problems, so the summary here does not count it again.
 */
export function isRightsFinding(d: { rule: string; jsonPointer?: string | null }): boolean {
  return /^MQ99\d\d$/.test(d.rule) || /^MQ81\d\d$/.test(d.rule) || /^\/(rights|triggerPoints)\/\d+(\/|$)/.test(d.jsonPointer ?? "");
}

export function EditorLayout({
  ctx,
  draft,
  controls,
  tabs,
  translations = true,
}: {
  ctx: EditorContext;
  draft: Draft | undefined;
  controls: ReactNode;
  tabs: (EditorSubTab | null)[];
  /** The Translations section under the header (an element that is not a file yet has none). */
  translations?: boolean;
}) {
  const { store } = useServices();
  const { id, kind, name } = ctx;
  const view = useEditor(store, (s) => s.editors.view[kind]);
  const list = tabs.filter((t): t is EditorSubTab => !!t);
  const current = list.some((t) => t.value === view && !t.disabled) ? view! : list[0]?.value;
  // A refused edit shows its own findings; otherwise the saved element's findings from the last validation, whatever their severity.
  const diagnostics = useProblems(id, draft?.status === "invalid" ? ctx.diagnostics : [], entryIdsOf(ctx.json));
  // The display names, the description and the top controls can be folded away (a chart or a grid then gets the room;
  // the inspector shows the same fields); the choice is kept per browser and kind. A process starts folded: its chart
  // is what it opens on, and the fields it hides are all in the inspector.
  const [details, setDetails] = useState(() => (local.get(`mq.editor.details.${kind}`) ?? (kind === "process" ? "hidden" : "shown")) !== "hidden");
  // A compact tab (a long body of its own) folds the header and controls away without changing the choice kept for the other tabs.
  const compact = list.find((t) => t.value === current)?.compact === true;
  const shown = details && !compact;
  // Many views scroll sideways without a scrollbar, with arrows at the ends (as the open editors' strip).
  const strip = useScrollStrip<HTMLDivElement>({ shown: `[data-view="${current ?? ""}"]`, name: "views" });
  const toggleDetails = () => {
    local.set(`mq.editor.details.${kind}`, details ? "hidden" : "shown");
    setDetails(!details);
  };

  return (
    <section aria-label={`Editor: ${name}`} className="flex h-full min-h-0 flex-col bg-surface" data-testid="element-editor" data-kind={kind} data-id={id}>
      {/* The header and controls scroll inside a cap, so the tab strip and the rows below always stay in view. */}
      <div className="max-h-[40%] min-h-0 shrink-0 overflow-auto" data-testid="editor-head">
        <header className="flex flex-col gap-2 border-b border-default px-2 py-1">
          <div className="flex items-center gap-2">
            <KindIcon kind={kind} />
            <h2 className="min-w-0 truncate text-16 font-semibold" data-testid="editor-title">
              {name}
            </h2>
            <span className="text-12 text-secondary">{KIND_LABELS[kind]}</span>
            <span className="flex-1" />
            <span data-testid="editor-save-status">
              {statusBadge(draft?.status, false, draft?.status === "invalid" ? 0 : diagnostics.filter((d) => d.severity === "error").length)}
            </span>
            <Button
              variant="ghost"
              size="icon-row"
              label={compact ? "The header fields are folded on this tab" : details ? EDITOR_LABELS.hideDetails : EDITOR_LABELS.showDetails}
              disabled={compact}
              aria-expanded={shown}
              data-testid="editor-details-toggle"
              onClick={toggleDetails}
            >
              {shown ? <ChevronUp /> : <ChevronDown />}
            </Button>
          </div>
          {draft?.error ? (
            <p role="alert" className="text-12 text-danger">
              {draft.error}
            </p>
          ) : null}
          {/* A rights finding (MQ99xx, or any finding on a rights row) shows inline and in Problems; the line here would count it again. */}
          <FindingsSummary diagnostics={diagnostics.filter((d) => !isRightsFinding(d))} element={id} />
          {shown ? <HeaderFields {...ctx} translations={translations} /> : null}
        </header>
        {shown ? (
          <div className="border-b border-default px-2 py-1" data-testid="editor-controls">
            {controls}
          </div>
        ) : null}
      </div>
      <Tabs value={current} onValueChange={(v) => store.getState().updateEditors((s) => setView(s, kind, v))} className="flex min-h-0 flex-1 flex-col">
        <div className="relative flex shrink-0">
          <TabsList
            ref={strip.ref}
            aria-label={`${KIND_LABELS[kind]} editor views`}
            className="mq-no-scrollbar h-[29px] min-w-0 flex-1 scroll-px-5 overflow-x-auto overflow-y-hidden"
          >
            {list.map((t) => (
              <TabsTrigger key={t.value} value={t.value} disabled={t.disabled} title={t.title} data-view={t.value}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {strip.arrows}
        </div>
        {list.map((t) => (
          <TabsContent key={t.value} value={t.value} className={t.fill ? "flex min-h-0 flex-1 flex-col" : "min-h-0 flex-1 overflow-auto p-2"}>
            {t.content}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}

/** Display names and the description, then the collapsed Translations section when the project declares two or more
 * locales (RT 3.10). */
function HeaderFields({ id, kind, json, doc, edit, flush, translations }: EditorContext & { translations: boolean }) {
  const { store } = useServices();
  // RT 3.10 places Translations in the inspector: the editor shows the section only while the inspector does not
  // show this element, so its inputs never appear twice.
  const context = useInspectorContext();
  const inInspector = useEditor(store, (st) => !st.inspectorCollapsed) && showsElement(context, id);
  const rec = json as Rec;
  const dom = domIdOf(id);
  const description = rec.description;
  return (
    <div className="flex flex-col gap-2">
      <HeaderTextFields
        id={id}
        dom={dom}
        rec={rec}
        edit={(change) => edit((j) => change(j as Rec))}
        flush={flush}
        // A right has no plural name, and its description is the Why every refusal shows.
        noPlural={kind === "right" || kind === "trigger-point"}
        descriptionLabel={kind === "right" ? RIGHT_LABELS.columns.why : kind === "trigger-point" ? TRIGGER_LABELS.columns.why : undefined}
        sidecar={
          typeof description === "object" && description !== null ? { file: (description as { file: string }).file, text: doc?.sidecarText ?? "" } : null
        }
      />
      {inInspector || !translations ? null : <TranslationsSection id={id} kind={kind} />}
    </div>
  );
}

/** Name and domain, the first two top controls of every editor. */
export function NameAndDomain({ id, json, edit, flush, diagnostics, children }: EditorContext & { children?: ReactNode }) {
  const rec = json as Rec;
  const dom = domIdOf(id);
  const vocab = useVocabularies(String(rec.kind));
  const definition = useDefinition();
  // The domain's cell takes the whole row for a long picked name (one cell holds about 20 letters), so it is read whole.
  const domainName = vocab.lookup.ofKind("package").find((p) => p.id === String(rec.package ?? ""))?.name ?? "";
  // col-span-full never asks for more tracks than the grid has (a fixed span would overflow a narrow editor).
  const domainSpan = domainName.length > 20 ? "col-span-full" : "";
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] items-end gap-2">
      <TextField
        id={`${dom}-name`}
        label="Name"
        value={String(rec.name ?? "")}
        invalid={diagnostics.some((d) => d.jsonPointer === "/name")}
        onChange={(v) => edit((j) => void ((j as Rec).name = v))}
        onBlur={flush}
      />
      <Field label={KIND_LABELS.package} htmlFor={`${dom}-package`} className={domainSpan}>
        <Select
          {...definition.props(String(rec.package ?? "") || null)}
          title={domainName || undefined}
          id={`${dom}-package`}
          value={String(rec.package ?? "")}
          onChange={(e) => {
            edit((j) => setOptional(j as Rec, "package", e.target.value));
            flush();
          }}
        >
          <option value="">{GROUP_LABELS.notInDomain}</option>
          {vocab.lookup.ofKind("package").map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      {children}
    </div>
  );
}

/** Stereotype, tag and category chips. */
export function MarkChips({ json, edit, flush, stereotypes = true }: EditorContext & { stereotypes?: boolean }) {
  const rec = json as Rec;
  const vocab = useVocabularies(String(rec.kind), markDomainOf(rec));
  const category = rec.category ? [String(rec.category)] : [];
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2" data-testid="editor-chips">
      {stereotypes ? (
        <ChipsEditor
          label="Stereotypes"
          values={(rec.stereotypes as string[] | undefined) ?? []}
          options={vocab.stereotypes.map((s) => ({ value: s.key, label: `«${s.key}»` }))}
          allowFree={false}
          onChange={(values) => {
            edit((j) => setOptional(j as Rec, "stereotypes", values.length ? values : undefined));
            flush();
          }}
        />
      ) : null}
      <ChipsEditor
        label="Tags"
        values={(rec.tags as string[] | undefined) ?? []}
        options={vocab.tags}
        allowFree={!vocab.strictTags}
        onChange={(values) => {
          edit((j) => setOptional(j as Rec, "tags", values.length ? values : undefined));
          flush();
        }}
      />
      {category.length || vocab.categories.length ? (
        <ChipsEditor
          label="Category"
          values={category}
          options={vocab.categories.map((c) => ({ value: c.value, label: c.label }))}
          allowFree={false}
          onChange={(values) => {
            // One category: a pick replaces the current one.
            edit((j) => setOptional(j as Rec, "category", values.at(-1)));
            flush();
          }}
        />
      ) : null}
    </div>
  );
}

type GenerationHints = { skip?: boolean; rename?: string; variables?: Record<string, unknown> };
type Generation = Record<string, GenerationHints>;

/** Sets or clears one pack's hints; an empty `generation` is removed (common.json $defs/generation). */
export function withGenerationHints(generation: Generation | undefined, pack: string, hints: GenerationHints | undefined): Generation | undefined {
  const next: Generation = { ...(generation ?? {}) };
  if (hints === undefined) delete next[pack];
  else next[pack] = hints;
  return Object.keys(next).length ? next : undefined;
}

/** Per-pack generation hints (common.json $defs/generationHints: skip, rename, variables); the key is a pack name or "*". */
function GenerationHintsEditor({ id, json, edit, flush, title = true }: EditorContext & { title?: boolean }) {
  const project = useProject();
  const generation = ((json as { generation?: Generation }).generation ?? {}) as Generation;
  const [pack, setPack] = useState("");
  const dom = `${domIdOf(id)}-gen`;
  const set = (name: string, hints: GenerationHints | undefined) =>
    edit((j) => setOptional(j as Rec, "generation", withGenerationHints((j as { generation?: Generation }).generation, name, hints)));
  const packs = Object.keys(generation).sort((a, b) => (a === "*" ? -1 : b === "*" ? 1 : a.localeCompare(b)));
  const adding = pack.trim();
  // The project's packs (and "*") the hints do not name yet, offered while typing; any other name can still be typed.
  const offered = ["*", ...(project.data?.packs ?? []).map((p) => p.name).sort((a, b) => a.localeCompare(b))].filter((n) => !generation[n]);
  return (
    <section className="flex flex-col gap-2" data-testid="generation-hints">
      {title ? <SectionTitle>Generation hints</SectionTitle> : null}
      <p className="text-12 text-secondary">Hints for one generator pack by name, or for every pack with “*”.</p>
      {packs.map((name) => {
        const hints = generation[name] ?? {};
        const variables = Object.keys(hints.variables ?? {}).length;
        return (
          <div key={name} className="flex flex-col gap-1 rounded-control border border-default p-2" data-testid="generation-pack">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-13">{name === "*" ? "* (every pack)" : name}</span>
              <Button size="icon-sm" variant="ghost" label={`Remove the hints for ${name}`} onClick={() => set(name, undefined)}>
                <Trash2 />
              </Button>
            </div>
            <CheckboxField
              id={`${dom}-${name}-skip`}
              label="Skip (generate nothing for this element)"
              checked={hints.skip === true}
              onChange={(on) => {
                const next = { ...hints };
                if (on) next.skip = true;
                else delete next.skip;
                set(name, next);
              }}
            />
            <Field label="Generated name" htmlFor={`${dom}-${name}-rename`}>
              <Input
                id={`${dom}-${name}-rename`}
                className="font-mono"
                value={hints.rename ?? ""}
                onChange={(e) => {
                  const next = { ...hints };
                  if (e.target.value) next.rename = e.target.value;
                  else delete next.rename;
                  set(name, next);
                }}
                onBlur={flush}
              />
            </Field>
            {variables ? (
              <p className="text-12 text-secondary">
                {variables} template variable{variables === 1 ? "" : "s"} (edit them in the document view).
              </p>
            ) : null}
          </div>
        );
      })}
      <form
        className="flex items-end gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (!adding || generation[adding]) return;
          set(adding, {});
          setPack("");
        }}
      >
        <Field label="Pack" htmlFor={`${dom}-new`}>
          <Input
            id={`${dom}-new`}
            className="font-mono"
            placeholder="pack name or *"
            list={`${dom}-packs`}
            value={pack}
            onChange={(e) => setPack(e.target.value)}
          />
          <datalist id={`${dom}-packs`}>
            {offered.map((n) => (
              <option key={n} value={n} label={n === "*" ? "* (every pack)" : n} />
            ))}
          </datalist>
        </Field>
        <Button size="sm" type="submit" disabled={!adding || !!generation[adding]}>
          <Plus /> Add hints
        </Button>
      </form>
    </section>
  );
}

/** The Code generation tab: per-pack generation hints, then the custom properties from the extension schemas that
 * apply (SchemaForm), then the property bag of the free keys (`propertyBag: false` leaves it to a host that shows its own).
 * Every editor kind's document has `generation`, so the tab always shows. */
export function useCodeGenerationTab(ctx: EditorContext, options: { propertyBag?: boolean; hintsTitle?: boolean } = {}): EditorSubTab {
  const project = useProject();
  const vocab = useVocabularies(ctx.kind);
  const stereotypes = ((ctx.json as { stereotypes?: string[] }).stereotypes ?? []) as string[];
  const extensions = applicableExtensions(project.data?.extensions ?? [], ctx.kind, stereotypes);
  const defaults: Record<string, { value: unknown; from: string }> = {};
  for (const key of stereotypes) {
    const s = vocab.allStereotypes.find((x) => x.key === key) as StereotypeDoc | undefined;
    for (const [name, value] of Object.entries((s?.defaultProperties as Record<string, unknown> | undefined) ?? {})) defaults[name] ??= { value, from: key };
  }
  return {
    value: "code-generation",
    label: EDITOR_TAB_LABELS.codeGeneration,
    content: (
      <div className="flex flex-col gap-2">
        <GenerationHintsEditor {...ctx} title={options.hintsTitle !== false} />
        {extensions.length ? (
          <SchemaForm
            idPrefix={`${domIdOf(ctx.id)}-prop`}
            extensions={extensions}
            json={ctx.json}
            defaults={defaults}
            onChange={(name, value) =>
              ctx.edit((j) => {
                const record = j as { properties?: Record<string, unknown> };
                const next = { ...(record.properties ?? {}) };
                if (value === undefined) delete next[name];
                else next[name] = value;
                if (Object.keys(next).length) record.properties = next;
                else delete record.properties;
              })
            }
          />
        ) : null}
        {options.propertyBag === false ? null : (
          <ElementPropertyBag id={domIdOf(ctx.id)} json={ctx.json} edit={ctx.edit} flush={ctx.flush} declared={declaredKeys(extensions)} />
        )}
      </div>
    ),
  };
}
