// Property forms for the kinds the phase 2 workspaces edit. Every edit goes through the draft;
// text fields save 600 ms after the last keystroke or on blur.
import { useCanEdit } from "@/api/access";
import { HeaderTextFields } from "@/l10n/HeaderTextFields";
import { useDefinition } from "./definition";
import { useMemo, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import type {
  DatabaseDoc,
  ElementDocument,
  ElementSummary,
  EntityDoc,
  EnumDoc,
  ModelJson,
  RelationDoc,
  RelationEndDoc,
  ScalarTypeDoc,
  StereotypeDoc,
} from "@/api/types";
import { Field, Input, Select } from "@/components/ui/input";
import { CheckboxField } from "@/components/ui/checkbox";
import { Button, iconLabel } from "@/components/ui/button";
import { SectionTitle } from "@/components/ui/misc";
import { BUILTIN_TYPES, TYPE_KINDS } from "@/model/model";
import { newId } from "@/lib/ids";
import { useElements, useIndex } from "@/api/queries";
import { indexLookup } from "@/model/index";
import { categoryOptions, markDomainOf, tagOptions, vocabulariesOnChain } from "@/model/vocabularies";
import { AttributeGrid } from "./AttributeGrid";
import { DatabaseSchemasSection } from "./DatabaseSchemas";
import { schemasOf } from "@/model/databaseSchemas";
import {
  END_CHOICE_LABELS,
  END_LIMIT_TEXTS,
  addEntry,
  endChoiceLimits,
  endChoiceOf,
  entryKey,
  moveEnd,
  pickOneEntity,
  removeEntry,
  type EndChoice,
  type EndEntry,
  type EndForm,
  type RelationForm,
} from "./relationEnds";
import type { Diagnostic } from "@/api/types";
import { GROUP_LABELS, KIND_LABELS, RIGHT_LABELS, TRIGGER_LABELS } from "@/model/labels";

export interface FormProps {
  id: string;
  json: ModelJson;
  doc: ElementDocument | undefined;
  edit: (update: (json: ModelJson) => ModelJson | void) => void;
  flush: () => void;
  diagnostics: Diagnostic[];
}

type Rec = Record<string, unknown>;

/** "an entity", "a reference type". */
const withArticle = (noun: string) => `${/^[aeiou]/.test(noun) ? "an" : "a"} ${noun}`;

/** Sets or removes an optional member (canonical files omit absent members). */
export function setOptional(json: Rec, key: string, value: unknown): void {
  if (value === undefined || value === "" || value === null) delete json[key];
  else json[key] = value;
}

export function TextField({
  id,
  label,
  value,
  onChange,
  onBlur,
  invalid,
  placeholder,
  mono,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur: () => void;
  invalid?: boolean;
  placeholder?: string;
  mono?: boolean;
}) {
  return (
    <Field label={label} htmlFor={id}>
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        className={mono ? "font-mono" : undefined}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (e.key === "Enter") onBlur();
        }}
      />
    </Field>
  );
}

export function ChipsEditor({
  label,
  values,
  options,
  allowFree,
  onChange,
  empty,
  whenNone,
}: {
  label: string;
  values: string[];
  options: { value: string; label: string }[];
  allowFree: boolean;
  onChange: (values: string[]) => void;
  /** Said when there is nothing to add and nothing chosen (where the choices come from). */
  empty?: string;
  /** Said beside the add control while nothing is chosen (what an empty list means). */
  whenNone?: string;
}) {
  const [adding, setAdding] = useState("");
  const canEdit = useCanEdit();
  const remaining = options.filter((o) => !values.includes(o.value));
  return (
    <Field label={label}>
      <div className="flex flex-wrap items-center gap-1">
        {!values.length && whenNone ? (
          <span className="inline-flex h-6 items-center rounded-control border border-default bg-app px-1.5 text-12 text-secondary" data-testid="chips-none">
            {whenNone}
          </span>
        ) : null}
        {values.map((v) => (
          <span key={v} className="inline-flex h-6 items-center gap-1 rounded-control border border-default bg-app px-1.5 text-12">
            {options.find((o) => o.value === v)?.label ?? v}
            {canEdit ? (
              <button
                type="button"
                {...iconLabel(`Remove ${options.find((o) => o.value === v)?.label ?? v} from ${label}`)}
                onClick={() => onChange(values.filter((x) => x !== v))}
                className="rounded-[3px] text-secondary hover:text-primary"
              >
                <X className="size-3" />
              </button>
            ) : null}
          </span>
        ))}
        {!canEdit ? (
          !values.length && !whenNone ? (
            <span className="text-12 text-secondary">None</span>
          ) : null
        ) : allowFree ? (
          <Input
            aria-label={`Add to ${label}`}
            className="h-6 w-28 text-12"
            placeholder="add…"
            value={adding}
            list={`${label}-options`}
            onChange={(e) => setAdding(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && adding.trim()) {
                onChange([...values, adding.trim()]);
                setAdding("");
              }
            }}
          />
        ) : !remaining.length && !values.length && empty ? (
          <span className="text-12 text-secondary">{empty}</span>
        ) : remaining.length ? (
          <Select
            aria-label={`Add to ${label}`}
            className="h-6 w-auto text-12"
            value=""
            onChange={(e) => e.target.value && onChange([...values, e.target.value])}
          >
            <option value="">add…</option>
            {remaining.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        ) : null}
        {canEdit && allowFree ? (
          <datalist id={`${label}-options`}>
            {remaining.map((o) => (
              <option key={o.value} value={o.value} label={o.label} />
            ))}
          </datalist>
        ) : null}
      </div>
    </Field>
  );
}

/**
 * The stereotypes, and the tags and categories an element in `domain` is offered (explorer-redesign.md 1.11): its
 * domain's vocabularies, each enclosing domain's, then the global ones, nearest first; a domain entry names its domain.
 */
export function useVocabularies(kind: string, domain: string | null = null) {
  const index = useIndex();
  const lookup = indexLookup(index.data);
  const rows = index.data;
  const tagChain = useMemo(() => vocabulariesOnChain("tag-vocabulary", domain, rows ?? []), [rows, domain]);
  const categoryChain = useMemo(() => vocabulariesOnChain("category-tree", domain, rows ?? []), [rows, domain]);
  const vocabularyIds = useMemo(() => [...tagChain, ...categoryChain].map((v) => v.id), [tagChain, categoryChain]);
  const vocabularyDocs = useElements(vocabularyIds);
  const stereotypeIds = lookup.ofKind("stereotype").map((s) => s.id);
  const stereotypeDocs = useElements(stereotypeIds);
  return useMemo(() => {
    const docOf = (id: string) => vocabularyDocs.byId.get(id)?.json;
    const categories = categoryOptions(categoryChain, docOf);
    const tags = tagOptions(tagChain, docOf);
    const stereotypes = stereotypeIds
      .map((id) => stereotypeDocs.byId.get(id)?.json as StereotypeDoc | undefined)
      .filter((s): s is StereotypeDoc => !!s)
      .filter((s) => !s.appliesTo?.length || (s.appliesTo as string[]).includes(kind));
    return {
      lookup,
      categories,
      tags: tags.options,
      strictTags: tags.strict,
      stereotypes,
      allStereotypes: stereotypeIds.map((id) => stereotypeDocs.byId.get(id)?.json as StereotypeDoc | undefined).filter((s): s is StereotypeDoc => !!s),
    };
  }, [vocabularyDocs, tagChain, categoryChain, stereotypeDocs, stereotypeIds, lookup, kind]);
}

/**
 * A name edited apart from the draft and committed on blur or Enter through `rename`, for elements whose rename is a
 * batch (a reference type renames its seed with it). `problem` checks the text first; Escape restores the name.
 */
function RenameField({
  id,
  name,
  rename,
  problem,
}: {
  id: string;
  name: string;
  rename(name: string): Promise<boolean> | boolean;
  problem?(name: string): string | null;
}) {
  const [text, setText] = useState(name);
  const [shown, setShown] = useState(name);
  // The text a rename saved, until the new name comes back.
  const [saved, setSaved] = useState<string | null>(null);
  if (shown !== name) {
    setShown(name);
    setText(name);
    setSaved(null);
  }
  const issue = text !== name ? (problem?.(text) ?? null) : null;
  // Enter then Tab (or a blur) commits twice: a rename in flight, or one that saved this text before the new name came
  // back, holds the second, which would send a stale hash.
  const running = useRef(false);
  const commit = async () => {
    if (running.current || text === name || text === saved || issue) return;
    running.current = true;
    try {
      if (await rename(text)) setSaved(text);
      else setText(name);
    } finally {
      running.current = false;
    }
  };
  return (
    <Field label="Name" htmlFor={`${id}-name`} hint={issue ?? undefined}>
      <Input
        id={`${id}-name`}
        value={text}
        aria-invalid={issue ? true : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void commit();
          if (e.key === "Escape") setText(name);
        }}
      />
    </Field>
  );
}

/**
 * The fields every element has. `inEditorHeader`: the element editor's header already shows Display name, Plural name
 * and Description (EditorFrame's HeaderFields), so a form inside an editor tab leaves them out. `rename`: the name
 * commits through it (on blur or Enter) instead of the draft, with `nameProblem` checking it first.
 */
export function CommonFields({
  id,
  json,
  doc,
  edit,
  flush,
  diagnostics,
  inEditorHeader = false,
  rename,
  nameProblem,
}: FormProps & { inEditorHeader?: boolean; rename?(name: string): Promise<boolean> | boolean; nameProblem?(name: string): string | null }) {
  const rec = json as Rec;
  const kind = String(rec.kind);
  const vocab = useVocabularies(kind, markDomainOf(rec));
  const invalid = (pointer: string) => diagnostics.some((d) => d.jsonPointer === pointer);
  const hasPackage = ["entity", "value-object", "scalar-type", "enum", "relation", "diagram"].includes(kind);
  const description = rec.description;
  const definition = useDefinition();
  return (
    <div className="flex flex-col gap-2">
      {kind === "stereotype" ? (
        <Field label="Key" htmlFor={`${id}-key`} hint="A stereotype's key cannot change once it exists (MQ3020).">
          <Input id={`${id}-key`} value={String(rec.key ?? "")} readOnly className="font-mono" />
        </Field>
      ) : null}
      {rename ? (
        <RenameField id={id} name={String(rec.name ?? "")} rename={rename} problem={nameProblem} />
      ) : (
        <TextField
          id={`${id}-name`}
          label="Name"
          value={String(rec.name ?? "")}
          invalid={invalid("/name")}
          onChange={(v) => edit((j) => void ((j as Rec).name = v))}
          onBlur={flush}
        />
      )}
      {hasPackage || kind === "package" ? (
        <Field label={kind === "package" ? `Parent ${KIND_LABELS.package.toLowerCase()}` : KIND_LABELS.package} htmlFor={`${id}-package`}>
          <Select
            {...definition.props(String((kind === "package" ? rec.parent : rec.package) ?? "") || null)}
            id={`${id}-package`}
            value={String((kind === "package" ? rec.parent : rec.package) ?? "")}
            onChange={(e) => {
              edit((j) => setOptional(j as Rec, kind === "package" ? "parent" : "package", e.target.value));
              flush();
            }}
          >
            <option value="">{kind === "package" ? "(top level)" : GROUP_LABELS.notInDomain}</option>
            {vocab.lookup
              .ofKind("package")
              .filter((p) => p.id !== id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        </Field>
      ) : null}
      {kind === "diagram" ? (
        <Field
          label="Membership"
          htmlFor={`${id}-membership`}
          hint={rec.membership === "package" ? "Shows every entity of its domain and their relationships; members carry positions only." : undefined}
        >
          <Input
            id={`${id}-membership`}
            data-testid="diagram-membership"
            value={rec.membership === "package" ? "Follows the domain" : "Explicit members"}
            readOnly
          />
        </Field>
      ) : null}
      {inEditorHeader ? null : (
        <HeaderTextFields
          id={id}
          dom={id}
          rec={rec}
          edit={(change) => edit((j) => change(j as Rec))}
          flush={flush}
          rows={3}
          noPlural={kind === "right" || kind === "trigger-point"}
          descriptionLabel={kind === "right" ? RIGHT_LABELS.columns.why : kind === "trigger-point" ? TRIGGER_LABELS.columns.why : undefined}
          sidecar={
            typeof description === "object" && description !== null ? { file: (description as { file: string }).file, text: doc?.sidecarText ?? "" } : null
          }
        />
      )}
      {!["tag-vocabulary", "category-tree"].includes(kind) ? (
        <>
          <Field label="Category" htmlFor={`${id}-category`}>
            <Select
              id={`${id}-category`}
              value={String(rec.category ?? "")}
              aria-invalid={invalid("/category") || undefined}
              onChange={(e) => {
                edit((j) => setOptional(j as Rec, "category", e.target.value));
                flush();
              }}
            >
              <option value="">(none)</option>
              {vocab.categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.parent ? "— " : ""}
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <ChipsEditor
            label="Stereotypes"
            values={(rec.stereotypes as string[] | undefined) ?? []}
            options={vocab.stereotypes.map((s) => ({ value: s.key, label: `«${s.key}»` }))}
            allowFree={false}
            empty={`No stereotype applies to ${withArticle(((KIND_LABELS as Record<string, string>)[kind] ?? kind).toLowerCase())} yet; Settings › Stereotypes declares them.`}
            onChange={(values) => {
              edit((j) => setOptional(j as Rec, "stereotypes", values.length ? values : undefined));
              flush();
            }}
          />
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
        </>
      ) : null}
    </div>
  );
}

/** The inspector's entity scalars; the attribute grid is the entity editor's (the inspector's Attributes tab lists it read-only). */
export function EntityFields({ id, json, edit, flush }: FormProps) {
  const entity = json as EntityDoc;
  const vocab = useVocabularies("entity");
  const definition = useDefinition();
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Base entity" htmlFor={`${id}-base`}>
          <Select
            {...definition.props(entity.base)}
            id={`${id}-base`}
            value={entity.base ?? ""}
            onChange={(e) => {
              edit((j) => setOptional(j as Rec, "base", e.target.value));
              flush();
            }}
          >
            <option value="">(none)</option>
            {vocab.lookup
              .ofKind("entity")
              .filter((e) => e.id !== id)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Key strategy" htmlFor={`${id}-strategy`}>
          <Select
            id={`${id}-strategy`}
            value={entity.key?.strategy ?? "application"}
            disabled={!entity.key}
            onChange={(e) => {
              edit((j) => {
                const en = j as EntityDoc;
                if (en.key) en.key.strategy = e.target.value as NonNullable<EntityDoc["key"]>["strategy"];
              });
              flush();
            }}
          >
            {["application", "database-identity", "sequence", "uuid-v7", "ulid"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <CheckboxField
        id={`${id}-abstract`}
        label="Abstract"
        checked={entity.abstract === true}
        onChange={(v) => {
          edit((j) => setOptional(j as Rec, "abstract", v ? true : undefined));
          flush();
        }}
      />
    </div>
  );
}

/**
 * The attribute grid of a value object, stereotype or relation. `withTexts`: the Display name and Description columns,
 * which the inspector leaves out (about 260 px wider than its panel); the editors and the Fields tab keep them.
 */
export function AttributesOnlyFields({ json, edit, flush, diagnostics, withTexts = true }: FormProps & { withTexts?: boolean }) {
  const record = json as { attributes?: EntityDoc["attributes"]; name: string };
  const vocab = useVocabularies(String((json as Rec).kind));
  const typeOptions = TYPE_KINDS.flatMap((k) => vocab.lookup.ofKind(k));
  const definition = useDefinition();
  return (
    <div className="flex flex-col gap-2">
      <SectionTitle>Attributes</SectionTitle>
      <AttributeGrid
        label={`Attributes of ${record.name}`}
        attributes={record.attributes ?? []}
        typeOptions={typeOptions}
        definition={definition}
        diagnostics={diagnostics}
        withKey={false}
        withTexts={withTexts}
        onChange={(update, commit) => {
          edit((j) => update(j));
          if (commit) flush();
        }}
      />
    </div>
  );
}

function EndEditor({
  index,
  end,
  relation,
  entities,
  stereotypes,
  onChange,
  flush,
}: {
  index: number;
  end: RelationEndDoc;
  relation: RelationDoc;
  entities: ElementSummary[];
  /** The stereotypes that apply to entities (MQ9211 refuses any other). */
  stereotypes: { key: string; name?: string }[];
  onChange: (update: (end: RelationEndDoc) => void) => void;
  flush: () => void;
}) {
  const base = `end-${index}`;
  const definition = useDefinition();
  // A choice that needs a pick first (several entries back to One entity, Any entity to either) waits here; the file keeps its keys until the pick.
  const [pending, setPending] = useState<EndChoice | null>(null);
  const form = end as EndForm;
  const shown = pending ?? endChoiceOf(form);
  const limits = endChoiceLimits(relation as RelationForm, index);
  const limitText = [...new Set([limits.several, limits.any].filter(Boolean))].join(" ") || undefined;
  // While Several types waits for a second entry, the one entity shows as the first chip; the file still says `entity`.
  const entries = form.types ?? (form.entity ? [{ entity: form.entity }] : []);
  const nameOfEntity = (id: string | undefined) => entities.find((en) => en.id === id)?.name ?? id ?? "";
  const entryLabel = (e: EndEntry) => (e.entity !== undefined ? nameOfEntity(e.entity) : `${e.stereotype ?? ""} (stereotype)`);
  const listed = new Set(entries.map(entryKey));
  const choose = (to: EndChoice) => {
    if (to === endChoiceOf(form)) {
      setPending(null);
      return;
    }
    if (!moveEnd(structuredClone(form), to)) {
      setPending(to);
      return;
    }
    onChange((x) => void moveEnd(x as EndForm, to));
    setPending(null);
    flush();
  };
  return (
    <fieldset className="flex flex-col gap-2 rounded-control border border-default p-2">
      <legend className="px-1 text-12 font-medium text-secondary">End {index + 1}</legend>
      <Field label="Type" htmlFor={`${base}-type`}>
        <Select id={`${base}-type`} value={shown} title={limitText} onChange={(e) => choose(e.target.value as EndChoice)}>
          {(Object.keys(END_CHOICE_LABELS) as EndChoice[]).map((c) => (
            <option key={c} value={c} disabled={!!limits[c] && c !== shown} title={limits[c]}>
              {END_CHOICE_LABELS[c]}
            </option>
          ))}
        </Select>
        {limitText ? (
          <span className="text-11 text-secondary" data-testid={`${base}-type-limit`}>
            {limitText}
          </span>
        ) : null}
      </Field>
      {shown === "one" ? (
        <Field label="Entity" htmlFor={`${base}-entity`}>
          <Select
            {...definition.props(end.entity ?? "")}
            id={`${base}-entity`}
            value={end.entity ?? ""}
            onChange={(e) => {
              if (!e.target.value) return;
              onChange((x) => pickOneEntity(x as EndForm, e.target.value));
              setPending(null);
              flush();
            }}
          >
            {end.entity ? null : <option value="">Choose an entity…</option>}
            {entities.map((en) => (
              <option key={en.id} value={en.id}>
                {en.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : shown === "several" ? (
        <Field label="Types" htmlFor={`${base}-add-type`}>
          <div className="flex flex-wrap items-center gap-1" data-testid={`${base}-types`}>
            {entries.map((e, i) => (
              <span
                key={entryKey(e)}
                className="inline-flex h-6 items-center gap-1 rounded-control border border-default bg-app px-1.5 text-12"
                data-testid={`${base}-chip`}
              >
                {entryLabel(e)}
                <button
                  type="button"
                  {...iconLabel(entries.length > 1 ? `Remove ${entryLabel(e)} from the types` : END_LIMIT_TEXTS.lastType)}
                  disabled={entries.length <= 1}
                  onClick={() => {
                    onChange((x) => void removeEntry(x as EndForm, i));
                    flush();
                  }}
                  className="rounded-[3px] text-secondary hover:text-primary disabled:opacity-40"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
            <Select
              id={`${base}-add-type`}
              aria-label={`Add a type to end ${index + 1}`}
              className="h-6 w-auto text-12"
              value=""
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                const entry: EndEntry = v.startsWith("stereotype:") ? { stereotype: v.slice("stereotype:".length) } : { entity: v.slice("entity:".length) };
                onChange((x) => addEntry(x as EndForm, entry));
                setPending(null);
                flush();
              }}
            >
              <option value="">add…</option>
              {entities
                .filter((en) => !listed.has(`entity:${en.id}`))
                .map((en) => (
                  <option key={en.id} value={`entity:${en.id}`}>
                    {en.name}
                  </option>
                ))}
              {stereotypes.some((s) => !listed.has(`stereotype:${s.key}`)) ? (
                <optgroup label="Stereotypes">
                  {stereotypes
                    .filter((s) => !listed.has(`stereotype:${s.key}`))
                    .map((s) => (
                      <option key={s.key} value={`stereotype:${s.key}`}>
                        {s.key} (stereotype)
                      </option>
                    ))}
                </optgroup>
              ) : null}
            </Select>
          </div>
        </Field>
      ) : (
        <p className="text-12 text-secondary" data-testid={`${base}-any`}>
          Any entity of the model.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <TextField id={`${base}-role`} label="Role" value={end.role} onChange={(v) => onChange((x) => void (x.role = v))} onBlur={flush} mono />
        <TextField
          id={`${base}-navigation`}
          label="Navigation"
          value={end.navigation ?? ""}
          onChange={(v) => onChange((x) => setOptional(x as unknown as Rec, "navigation", v))}
          onBlur={flush}
          mono
        />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Min" htmlFor={`${base}-min`}>
          <Select
            id={`${base}-min`}
            value={String(end.min ?? 0)}
            onChange={(e) => {
              onChange((x) => setOptional(x as unknown as Rec, "min", e.target.value === "1" ? 1 : undefined));
              flush();
            }}
          >
            <option value="0">0</option>
            <option value="1">1</option>
          </Select>
        </Field>
        <Field label="Max" htmlFor={`${base}-max`}>
          <Select
            id={`${base}-max`}
            value={String(end.max ?? "*")}
            onChange={(e) => {
              onChange((x) => setOptional(x as unknown as Rec, "max", e.target.value === "1" ? 1 : undefined));
              flush();
            }}
          >
            <option value="1">1</option>
            <option value="*">*</option>
          </Select>
        </Field>
        <Field label="On delete" htmlFor={`${base}-ondelete`}>
          <Select
            id={`${base}-ondelete`}
            value={end.onDelete ?? "none"}
            onChange={(e) => {
              onChange((x) => setOptional(x as unknown as Rec, "onDelete", e.target.value === "none" ? undefined : e.target.value));
              flush();
            }}
          >
            {["none", "cascade", "restrict", "set-null"].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <CheckboxField
        id={`${base}-ordered`}
        label="Ordered"
        checked={end.ordered === true}
        onChange={(v) => {
          onChange((x) => setOptional(x as unknown as Rec, "ordered", v ? true : undefined));
          flush();
        }}
      />
    </fieldset>
  );
}

export function RelationFields(props: FormProps & { withAttributes?: boolean }) {
  const { id, json, edit, flush, withAttributes = true } = props;
  const relation = json as RelationDoc;
  const vocab = useVocabularies("relation");
  const entities = vocab.lookup.ofKind("entity");
  const stereotypes = vocab.allStereotypes.filter((s) => !s.appliesTo?.length || (s.appliesTo as string[]).includes("entity"));
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Kind" htmlFor={`${id}-relkind`}>
          <Select
            id={`${id}-relkind`}
            value={relation.relationKind ?? "association"}
            onChange={(e) => {
              edit((j) => setOptional(j as Rec, "relationKind", e.target.value === "association" ? undefined : e.target.value));
              flush();
            }}
          >
            {["association", "aggregation", "composition", "n-ary"].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </Select>
        </Field>
        <TextField
          id={`${id}-inverse`}
          label="Inverse name"
          value={relation.inverseName ?? ""}
          onChange={(v) => edit((j) => setOptional(j as Rec, "inverseName", v))}
          onBlur={flush}
        />
      </div>
      {relation.ends.map((end, i) => (
        <EndEditor
          key={end.id}
          index={i}
          end={end}
          relation={relation}
          entities={entities}
          stereotypes={stereotypes}
          flush={flush}
          onChange={(update) =>
            edit((j) => {
              const r = j as RelationDoc;
              update(r.ends[i]);
            })
          }
        />
      ))}
      {withAttributes ? <AttributesOnlyFields {...props} withTexts={false} /> : null}
    </div>
  );
}

export function EnumFields({ id, json, edit, flush }: FormProps) {
  const en = json as EnumDoc;
  const members = en.members ?? [];
  return (
    <div className="flex flex-col gap-2">
      <CheckboxField
        id={`${id}-flags`}
        label="Flags"
        checked={en.flags === true}
        onChange={(v) => {
          edit((j) => setOptional(j as Rec, "flags", v ? true : undefined));
          flush();
        }}
      />
      <SectionTitle
        actions={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              edit((j) => {
                const e = j as EnumDoc;
                e.members = [...(e.members ?? []), { id: newId(), name: `Member${(e.members?.length ?? 0) + 1}`, value: e.members?.length ?? 0 }];
              });
            }}
          >
            <Plus /> Add member
          </Button>
        }
      >
        Members
      </SectionTitle>
      <table className="w-full text-12" aria-label={`Members of ${en.name}`}>
        <thead>
          <tr className="text-left text-11 text-secondary">
            <th className="font-semibold">Name</th>
            <th className="font-semibold">Value</th>
            <th className="font-semibold">Code</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {members.map((m, i) => (
            <tr key={m.id}>
              <td className="pr-1">
                <Input
                  aria-label={`Name of member ${i + 1}`}
                  value={m.name}
                  className="h-7 text-12"
                  onChange={(e) => edit((j) => void ((j as EnumDoc).members![i].name = e.target.value))}
                  onBlur={flush}
                />
              </td>
              <td className="pr-1">
                <Input
                  aria-label={`Value of ${m.name}`}
                  value={m.value === undefined ? "" : String(m.value)}
                  className="h-7 w-16 text-right font-mono text-12"
                  onChange={(e) =>
                    edit((j) =>
                      setOptional((j as EnumDoc).members![i] as unknown as Rec, "value", /^-?\d+$/.test(e.target.value) ? Number(e.target.value) : undefined),
                    )
                  }
                  onBlur={flush}
                />
              </td>
              <td className="pr-1">
                <Input
                  aria-label={`Code of ${m.name}`}
                  value={m.code ?? ""}
                  className="h-7 w-16 text-12"
                  onChange={(e) => edit((j) => setOptional((j as EnumDoc).members![i] as unknown as Rec, "code", e.target.value))}
                  onBlur={flush}
                />
              </td>
              <td>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  label={`Remove member ${m.name}`}
                  onClick={() => {
                    edit((j) => void ((j as EnumDoc).members = (j as EnumDoc).members!.filter((x) => x.id !== m.id)));
                    flush();
                  }}
                >
                  <X />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ScalarFields(props: FormProps) {
  const { id, json, edit, flush } = props;
  const s = json as ScalarTypeDoc;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Base type" htmlFor={`${id}-base`}>
          <Select
            id={`${id}-base`}
            value={s.base}
            onChange={(e) => {
              edit((j) => void ((j as ScalarTypeDoc).base = e.target.value as ScalarTypeDoc["base"]));
              flush();
            }}
          >
            {BUILTIN_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </Field>
        {(["length", "precision", "scale"] as const).map((k) => (
          <TextField
            key={k}
            id={`${id}-${k}`}
            label={k[0].toUpperCase() + k.slice(1)}
            value={s[k] === undefined ? "" : String(s[k])}
            onChange={(v) => edit((j) => setOptional(j as Rec, k, /^\d+$/.test(v) ? Number(v) : undefined))}
            onBlur={flush}
          />
        ))}
      </div>
      <NativeTypesSection {...props} />
    </div>
  );
}

export const DIALECTS = ["postgresql", "sqlserver", "sqlite", "mysql", "oracle"] as const;

/** The dialects the project's databases use, in {@link DIALECTS} order. */
function useProjectDialects(): string[] {
  const index = useIndex();
  const ids = indexLookup(index.data)
    .ofKind("database")
    .map((d) => d.id);
  const docs = useElements(ids);
  const used = new Set(ids.map((x) => (docs.byId.get(x)?.json as DatabaseDoc | undefined)?.dialect));
  return DIALECTS.filter((d) => used.has(d));
}

/**
 * Sets or clears a custom type's native type for one dialect. The map's keys stay in ordinal order (the canonical form),
 * and an empty map is dropped.
 */
export function setNativeType(json: Rec, dialect: string, value: string): void {
  const current = (json.nativeTypes as Record<string, string> | undefined) ?? {};
  const next: Record<string, string> = {};
  const keys = [...new Set([...Object.keys(current), dialect])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const key of keys) {
    const v = key === dialect ? value.trim() : current[key];
    if (v) next[key] = v;
  }
  setOptional(json, "nativeTypes", Object.keys(next).length ? next : undefined);
}

/**
 * A custom type's native types: one row per dialect the project's databases use or the type already names, and a select
 * that adds a row for another dialect. A value replaces the base type's type map entry for the type's columns in
 * databases of that dialect; an empty row keeps the type map.
 */
function NativeTypesSection({ id, json, edit, flush }: FormProps) {
  const s = json as ScalarTypeDoc;
  const native = (s.nativeTypes ?? {}) as Record<string, string>;
  const used = useProjectDialects();
  const [added, setAdded] = useState<string[]>([]);
  const rows = DIALECTS.filter((d) => used.includes(d) || native[d] !== undefined || added.includes(d));
  const others = DIALECTS.filter((d) => !rows.includes(d));
  return (
    <section className="flex flex-col gap-1" aria-label="Native types">
      <SectionTitle
        actions={
          others.length ? (
            <Select
              aria-label="Add a dialect"
              title="Add a native type for another dialect"
              className="h-6 w-auto text-12"
              value=""
              onChange={(e) => {
                const dialect = e.target.value;
                if (dialect) setAdded((a) => [...a, dialect]);
              }}
            >
              <option value="">(add a dialect)</option>
              {others.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          ) : null
        }
      >
        Native types
      </SectionTitle>
      {rows.length ? (
        <div className="grid grid-cols-[max-content_1fr_auto] items-center gap-x-2 gap-y-1">
          {rows.map((d) => (
            <NativeTypeRow
              key={d}
              id={`${id}-native-${d}`}
              dialect={d}
              value={native[d] ?? ""}
              onChange={(v) => edit((j) => setNativeType(j as Rec, d, v))}
              onBlur={flush}
              onClear={() => {
                edit((j) => setNativeType(j as Rec, d, ""));
                flush();
                setAdded((a) => a.filter((x) => x !== d));
              }}
            />
          ))}
        </div>
      ) : (
        <p className="text-12 text-secondary">No database yet: add a dialect to give this type a native type there.</p>
      )}
      <p className="text-11 text-secondary">
        Empty uses the type map of the base type. A value such as <code className="font-mono">binary({"{length}"})</code> may use{" "}
        <code className="font-mono">{"{length}"}</code>, <code className="font-mono">{"{precision}"}</code> and <code className="font-mono">{"{scale}"}</code>,
        which take this type&apos;s facets.
      </p>
    </section>
  );
}

function NativeTypeRow({
  id,
  dialect,
  value,
  onChange,
  onBlur,
  onClear,
}: {
  id: string;
  dialect: string;
  value: string;
  onChange: (v: string) => void;
  onBlur: () => void;
  onClear: () => void;
}) {
  return (
    <>
      <label htmlFor={id} className="text-12 font-medium text-secondary">
        {dialect}
      </label>
      <Input
        id={id}
        value={value}
        placeholder="From the type map"
        className="h-7 font-mono text-12"
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (e.key === "Enter") onBlur();
        }}
      />
      <Button size="icon-sm" variant="ghost" label={`Clear the ${dialect} native type`} disabled={!value} onClick={onClear}>
        <X />
      </Button>
    </>
  );
}

export function DatabaseFields({ id, json, edit, flush }: FormProps) {
  const db = json as DatabaseDoc;
  return (
    <div className="grid grid-cols-2 gap-2">
      <Field label="Dialect" htmlFor={`${id}-dialect`}>
        <Select
          id={`${id}-dialect`}
          value={db.dialect}
          onChange={(e) => {
            edit((j) => void ((j as DatabaseDoc).dialect = e.target.value as DatabaseDoc["dialect"]));
            flush();
          }}
        >
          {DIALECTS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </Select>
      </Field>
      <TextField
        id={`${id}-version`}
        label="Version"
        value={db.version ?? ""}
        onChange={(v) => edit((j) => setOptional(j as Rec, "version", v))}
        onBlur={flush}
      />
      {/* With declared schemas the Schemas section sets the default (erratum E26). */}
      {schemasOf(json as unknown as Rec).length ? null : (
        <TextField
          id={`${id}-schema`}
          label="Default schema"
          value={db.defaultSchema ?? ""}
          onChange={(v) => edit((j) => setOptional(j as Rec, "defaultSchema", v))}
          onBlur={flush}
          mono
        />
      )}
      <Field label="Quoting" htmlFor={`${id}-quoting`}>
        <Select
          id={`${id}-quoting`}
          value={db.quoting ?? "reserved"}
          onChange={(e) => {
            edit((j) => setOptional(j as Rec, "quoting", e.target.value === "reserved" ? undefined : e.target.value));
            flush();
          }}
        >
          {["reserved", "always", "never"].map((q) => (
            <option key={q} value={q}>
              {q}
            </option>
          ))}
        </Select>
      </Field>
      <DatabaseSchemasSection id={id} json={json as unknown as Rec} flush={flush} />
    </div>
  );
}
