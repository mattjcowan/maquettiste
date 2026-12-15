// The Settings workspace (phase2-design.md 4.8; Users and Backups for a hosted server's administrators; owner decision 7: phase 2 edits conventions and
// vocabularies only; General (name and branding) came with the 2026-09-29 live test). The global tags and categories (vocabularies/VocabularyEditors; a domain's own are on the domain editor), stereotypes (list and form), conventions for the project and per database, locales (l10n/LocalesSettings), validation rule severities (ValidationSettings), the assistant's house rules and budgets (AssistantSettings),
// saved through PUT /api/project/settings with the inherited value as placeholder. Type maps,
// output allowlist and formatters are read-only.
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { Filter, Plus } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { applySaveResult, keys, useElements, useIndex, useProject, useSettings } from "@/api/queries";
import * as endpoints from "@/api/endpoints";
import type { ConventionsJson, ModelJson, SettingsJson, StereotypeDoc } from "@/api/types";
import { indexLookup } from "@/model/index";
import { newId } from "@/lib/ids";
import { clone } from "@/lib/json";
import { useServices } from "@/app/context";
import { useEditor } from "@/state/store";
import { teamScopes } from "@/explorer/FilterBar";
import { useEditorNavigation, parseLocation } from "@/app/navigation";
import { ReadOnlyPane } from "@/components/ui/readOnly";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { CheckboxField } from "@/components/ui/checkbox";
import { EmptyState, SectionTitle, Spinner } from "@/components/ui/misc";
import { useDraftDocument } from "@/inspector/useDraft";
import { setOptional } from "@/inspector/fields";
import { AttributeGrid } from "@/inspector/AttributeGrid";
import { PropertyBag } from "@/inspector/PropertyBag";
import type { PropertyEdit } from "@/inspector/propertyBag";
import { editStorage, POSTGRES_TABLE_PARAMETERS, STORAGE_DIALECTS, storageKeyProblem, storageOf } from "@/workspaces/database/tableOptions";
import { keptConventionsDraft, rebaseConventions, type ConventionsDraft } from "./conventions";
import { TYPE_KINDS } from "@/model/model";
import { LocalesSettings } from "@/l10n/LocalesSettings";
import { CategoryTreeEditor, TagVocabularyEditor } from "@/vocabularies/VocabularyEditors";
import { GeneralSettings } from "./GeneralSettings";
import { StrategiesHint } from "./StrategiesHint";
import { ValidationSettings } from "./ValidationSettings";
import { AssistantSettings } from "./AssistantSettings";
import { UsersSettings } from "./UsersSettings";
import { BackupsSettings } from "./BackupsSettings";
import { useCanEdit, useIsAdmin } from "@/api/access";
import { CommentsConvention } from "./CommentsConvention";
import { onListArrowKeys } from "@/lib/listKeys";
import { STEREOTYPE_KIND_GROUPS, STEREOTYPE_KINDS } from "./stereotypeKinds";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/menu";

const TABS = [
  "general",
  "tags",
  "categories",
  "stereotypes",
  "verbs",
  "conventions",
  "locales",
  "validation",
  "project",
  "explorer",
  "assistant",
  "users",
  "backups",
] as const;
const ADMIN_TABS: readonly string[] = ["users", "backups"];

import { VerbsSettings } from "@/verbs/VerbsSettings";

export function SettingsWorkspace() {
  const location = useLocation();
  const { openSettings } = useEditorNavigation();
  const admin = useIsAdmin();
  const canEdit = useCanEdit();
  const tab = parseLocation(location.pathname, location.search).settingsTab ?? "general";
  return (
    <Tabs value={tab} onValueChange={(v) => openSettings(v)} className="flex h-full min-h-0 flex-col bg-app" data-testid="settings-workspace">
      <TabsList aria-label="Settings" className="bg-surface">
        <TabsTrigger value="general">General</TabsTrigger>
        <TabsTrigger value="tags">Tags</TabsTrigger>
        <TabsTrigger value="categories">Categories</TabsTrigger>
        <TabsTrigger value="stereotypes">Stereotypes</TabsTrigger>
        <TabsTrigger value="verbs">Verbs</TabsTrigger>
        <TabsTrigger value="conventions">Conventions</TabsTrigger>
        <TabsTrigger value="locales">Locales</TabsTrigger>
        <TabsTrigger value="validation">Validation</TabsTrigger>
        <TabsTrigger value="project">Type maps, outputs, formatters</TabsTrigger>
        <TabsTrigger value="explorer">Explorer</TabsTrigger>
        <TabsTrigger value="assistant">Assistant</TabsTrigger>
        {admin ? <TabsTrigger value="users">Users</TabsTrigger> : null}
        {admin ? <TabsTrigger value="backups">Backups</TabsTrigger> : null}
      </TabsList>
      {TABS.filter((t) => !ADMIN_TABS.includes(t) || admin).map((t) => (
        <TabsContent
          key={t}
          value={t}
          className={t === "stereotypes" ? "overflow-hidden p-2" : t === "verbs" ? "overflow-auto p-2 [scrollbar-gutter:stable]" : "overflow-auto p-2"}
        >
          <ReadOnlyPane readOnly={!canEdit && t !== "explorer"} className={t === "stereotypes" ? "h-full" : undefined}>
            {t === "general" ? (
              <GeneralSettings />
            ) : t === "tags" ? (
              <TagVocabularyEditor scope={null} />
            ) : t === "categories" ? (
              <CategoryTreeEditor scope={null} />
            ) : t === "stereotypes" ? (
              <StereotypesSettings />
            ) : t === "verbs" ? (
              <VerbsSettings />
            ) : t === "conventions" ? (
              <>
                <StrategiesHint />
                <ConventionsSettings />
              </>
            ) : t === "locales" ? (
              <LocalesSettings />
            ) : t === "validation" ? (
              <ValidationSettings />
            ) : t === "explorer" ? (
              <ExplorerPreferences />
            ) : t === "assistant" ? (
              <AssistantSettings />
            ) : t === "users" ? (
              <UsersSettings />
            ) : t === "backups" ? (
              <BackupsSettings />
            ) : (
              <ReadOnlySettings />
            )}
          </ReadOnlyPane>
        </TabsContent>
      ))}
    </Tabs>
  );
}

/**
 * A table stereotype's storage profile: the storage parameters every table that carries it takes (its own override one), per
 * dialect, one dialect at a time.
 */
function StereotypeStorage({ stereotype, onEdit }: { stereotype: Record<string, unknown>; onEdit: (dialect: string, change: PropertyEdit) => void }) {
  const [dialect, setDialect] = useState<string>("postgresql");
  return (
    <div className="flex flex-col gap-1" data-testid="stereotype-storage">
      <SectionTitle>Table storage it gives</SectionTitle>
      <p className="text-12 text-secondary">
        Storage parameters every table with this stereotype takes (a tuning profile such as high churn); a table&apos;s own parameters override one, a later
        stereotype an earlier one.
      </p>
      <Field label="Dialect" htmlFor="st-storage-dialect">
        <Select id="st-storage-dialect" viewOnly className="max-w-xs" value={dialect} onChange={(e) => setDialect(e.target.value)}>
          {STORAGE_DIALECTS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </Select>
      </Field>
      <PropertyBag
        idPrefix={`st-storage-${dialect}`}
        title=""
        properties={storageOf(stereotype, dialect)}
        options={{
          noun: "parameter",
          empty: `No ${dialect} parameters.`,
          types: ["number", "boolean", "text"],
          infer: true,
          keyProblem: storageKeyProblem,
          suggestions: dialect === "postgresql" ? POSTGRES_TABLE_PARAMETERS : undefined,
        }}
        onEdit={(change) => onEdit(dialect, change)}
      />
    </div>
  );
}

function StereotypesSettings() {
  const { queryClient, store } = useServices();
  const index = useIndex();
  const lookup = indexLookup(index.data);
  const ids = lookup.ofKind("stereotype").map((s) => s.id);
  const docs = useElements(ids);
  const [selected, setSelected] = useState<string | null>(null);
  const [newKey, setNewKey] = useState("");
  const current = selected ?? ids[0] ?? null;
  const { json, edit, flush } = useDraftDocument(current);
  const s = json as unknown as StereotypeDoc | undefined;
  const typeOptions = TYPE_KINDS.flatMap((k) => lookup.ofKind(k));
  // The list's "Applies to" filter: a stereotype is listed when it applies to any of the kinds checked (all with none). The
  // form keeps the picked one when the filter hides it, so unchecking its own kind does not take it away mid-edit.
  const [appliesFilter, setAppliesFilter] = useState<string[]>([]);
  // Its choices: the kinds some stereotype applies to, in the form's order (a kind none applies to would list nothing).
  const inUse = new Set(ids.flatMap((id) => ((docs.byId.get(id)?.json as unknown as StereotypeDoc | undefined)?.appliesTo as string[] | undefined) ?? []));
  const filterKinds = STEREOTYPE_KINDS.filter((k) => inUse.has(k));
  const listed = appliesFilter.length
    ? ids.filter((id) => {
        const applies = (docs.byId.get(id)?.json as unknown as StereotypeDoc | undefined)?.appliesTo as string[] | undefined;
        return applies?.some((k) => appliesFilter.includes(k));
      })
    : ids;
  // The picked stereotype is in view in the list (a new one is added at its place in the order, maybe far below).
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [current, ids.length]);
  return (
    // The list scrolls on its own, under the New field, so the form beside it stays in view on a long list.
    <section className="grid h-full max-w-5xl grid-cols-[220px_1fr] grid-rows-[minmax(0,1fr)] gap-2" aria-label="Stereotypes">
      <div className="flex min-h-0 flex-col gap-2">
        <form
          className="flex gap-1"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(newKey)) {
              store.getState().notify("A stereotype key is kebab-case, such as audited or soft-delete.", "error");
              return;
            }
            const json = { kind: "stereotype", id: newId(), key: newKey, name: newKey, appliesTo: ["entity"] } as unknown as ModelJson;
            const result = await endpoints.createElement(json);
            if (result.outcome === "saved") {
              applySaveResult(queryClient, result);
              setSelected(result.id);
              setNewKey("");
            } else store.getState().notify(result.diagnostics[0]?.message ?? result.outcome, "error");
          }}
        >
          <Input aria-label="New stereotype key" placeholder="new-key" value={newKey} onChange={(e) => setNewKey(e.target.value)} className="font-mono" />
          <Button type="submit" size="icon" label="Add stereotype">
            <Plus />
          </Button>
        </form>
        <div className="flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="min-w-0 flex-1 justify-start"
                title="List only the stereotypes that apply to the kinds checked"
                data-testid="stereotype-applies-filter"
              >
                <Filter />
                <span className="truncate">{appliesFilter.length ? `Applies to: ${appliesFilter.join(", ")}` : "Applies to: any kind"}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {filterKinds.map((k) => (
                <DropdownMenuCheckboxItem
                  key={k}
                  checked={appliesFilter.includes(k)}
                  onCheckedChange={(on) => setAppliesFilter((f) => (on ? filterKinds.filter((x) => x === k || f.includes(x)) : f.filter((x) => x !== k)))}
                >
                  {k}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!appliesFilter.length} onSelect={() => setAppliesFilter([])}>
                Clear the filter
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {appliesFilter.length ? (
            <span className="shrink-0 text-11 text-secondary" data-testid="stereotype-filter-count">
              {listed.length} of {ids.length}
            </span>
          ) : null}
        </div>
        <ul ref={listRef} className="mq-scroll flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto" aria-label="Stereotype list" onKeyDown={onListArrowKeys}>
          {listed.map((id) => {
            const doc = docs.byId.get(id)?.json as unknown as StereotypeDoc | undefined;
            return (
              <li key={id}>
                <button
                  type="button"
                  data-view
                  className={`w-full rounded-control px-2 py-1 text-left text-13 ${id === current ? "bg-accent-subtle" : "hover:bg-surface"}`}
                  onClick={() => setSelected(id)}
                  aria-current={id === current || undefined}
                >
                  «{doc?.key ?? "…"}» <span className="text-secondary">{doc?.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {appliesFilter.length && !listed.length ? <p className="px-2 text-12 text-secondary">No stereotype applies to these kinds.</p> : null}
      </div>
      {s ? (
        <div className="mq-scroll flex max-h-full flex-col gap-2 self-start overflow-auto rounded-panel border border-default bg-surface p-2">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Key" htmlFor="st-key" hint="Fixed once created (MQ3020).">
              <Input id="st-key" value={s.key} readOnly className="font-mono" />
            </Field>
            <Field label="Name" htmlFor="st-name">
              <Input
                id="st-name"
                value={s.name}
                onChange={(e) => edit((j) => void ((j as unknown as StereotypeDoc).name = e.target.value))}
                onBlur={() => void flush()}
              />
            </Field>
          </div>
          <Field label="Applies to">
            <div className="grid grid-cols-[max-content_1fr] items-baseline gap-x-3 gap-y-1">
              {STEREOTYPE_KIND_GROUPS.map((g) => (
                <div key={g.label} role="group" aria-label={g.label} className="contents">
                  <span className="text-11 text-secondary">{g.label}</span>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {g.kinds.map((k) => (
                      <CheckboxField
                        key={k}
                        id={`st-applies-${k}`}
                        label={k}
                        checked={(s.appliesTo ?? []).includes(k)}
                        onChange={(v) => {
                          edit((j) => {
                            const st = j as unknown as StereotypeDoc;
                            const set = new Set(st.appliesTo ?? []);
                            if (v) set.add(k);
                            else set.delete(k);
                            st.appliesTo = [...set];
                          });
                          void flush();
                        }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Field>
          <Field label="Default properties (JSON)" htmlFor="st-defaults" hint="Values for custom properties of elements with this stereotype.">
            <DefaultsEditor
              value={s.defaultProperties ?? {}}
              onChange={(v) => {
                edit((j) => setOptional(j as never, "defaultProperties", Object.keys(v).length ? v : undefined));
                void flush();
              }}
            />
          </Field>
          {(s.appliesTo ?? []).includes("table" as never) ? (
            <StereotypeStorage
              stereotype={s as unknown as Record<string, unknown>}
              onEdit={(dialect, change) => {
                edit((j) => editStorage(j as unknown as Record<string, unknown>, dialect, change));
                void flush();
              }}
            />
          ) : null}
          <SectionTitle>Attributes it adds</SectionTitle>
          <AttributeGrid
            label={`Attributes of «${s.key}»`}
            attributes={s.attributes ?? []}
            typeOptions={typeOptions}
            withKey={false}
            onChange={(update, commit) => {
              edit((j) => update(j));
              if (commit) void flush();
            }}
          />
        </div>
      ) : (
        <EmptyState title="No stereotypes yet" />
      )}
    </section>
  );
}

function DefaultsEditor({ value, onChange }: { value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void }) {
  const [text, setText] = useState(JSON.stringify(value));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(JSON.stringify(value)), [value]);
  return (
    <div>
      <Input
        id="st-defaults"
        className="font-mono"
        value={text}
        aria-invalid={!!error || undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          try {
            const parsed = JSON.parse(text) as unknown;
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("an object is expected");
            setError(null);
            onChange(parsed as Record<string, unknown>);
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      />
      {error ? (
        <p role="alert" className="text-12 text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type ConventionKey = keyof ConventionsJson;
const CONVENTION_FIELDS: { key: ConventionKey; kind: "enum" | "bool" | "text" | "int"; options?: string[]; engineDefault?: string }[] = [
  { key: "tableCase", kind: "enum", options: ["snake", "pascal", "camel", "kebab", "upper-snake", "preserve"], engineDefault: "snake" },
  { key: "columnCase", kind: "enum", options: ["snake", "pascal", "camel", "kebab", "upper-snake", "preserve"], engineDefault: "snake" },
  { key: "pluralTables", kind: "bool", engineDefault: "true" },
  { key: "tableName", kind: "text" },
  { key: "keyColumn", kind: "text" },
  { key: "foreignKeyColumn", kind: "text" },
  { key: "junctionTable", kind: "text" },
  { key: "childTable", kind: "text" },
  { key: "valueObjectColumn", kind: "text" },
  { key: "orderColumn", kind: "text" },
  { key: "discriminatorColumn", kind: "text" },
  { key: "primaryKeyName", kind: "text" },
  { key: "foreignKeyName", kind: "text" },
  { key: "uniqueName", kind: "text" },
  { key: "indexName", kind: "text" },
  { key: "checkName", kind: "text" },
  { key: "sequenceName", kind: "text" },
  { key: "defaultStringLength", kind: "int" },
  { key: "decimalPrecision", kind: "int" },
  { key: "decimalScale", kind: "int" },
  { key: "datetimePrecision", kind: "int" },
  { key: "enumStorage", kind: "enum", options: ["int", "string"], engineDefault: "int" },
  { key: "valueObjectStorage", kind: "enum", options: ["embedded", "table", "json"], engineDefault: "embedded" },
  { key: "valueObjectCollectionStorage", kind: "enum", options: ["table", "json"] },
  { key: "relationsWithAttributes", kind: "enum", options: ["junction"] },
  { key: "inheritance", kind: "enum", options: ["tph", "tpt", "tpc"] },
];

function ConventionsSettings() {
  const settings = useSettings();
  const project = useProject();
  const qc = useQueryClient();
  const { store } = useServices();
  const [scope, setScope] = useState<string>("");
  const [draftState, setDraftState] = useState<ConventionsDraft | null>(() => keptConventionsDraft.get());
  const setDraft = (next: ConventionsDraft | null) => {
    keptConventionsDraft.set(next);
    setDraftState(next);
  };
  const draft = draftState?.json ?? null;
  const [saving, setSaving] = useState(false);
  const [diagnostics, setDiagnostics] = useState<string[]>([]);
  const base = settings.data?.json as SettingsJson | undefined;
  const json = draft ?? base;
  const databases = project.data?.databases ?? [];
  const conventions = useMemo(() => {
    if (!json) return {} as ConventionsJson;
    return (scope ? (json.databases?.[scope] ?? {}) : (json.conventions ?? {})) as ConventionsJson;
  }, [json, scope]);
  const inherited = (key: ConventionKey): string => {
    if (!json) return "";
    const fromProject = scope ? (json.conventions as Record<string, unknown> | undefined)?.[key] : undefined;
    if (fromProject !== undefined) return `${String(fromProject)} (project)`;
    const field = CONVENTION_FIELDS.find((f) => f.key === key);
    return field?.engineDefault ? `${field.engineDefault} (engine default)` : "engine default";
  };
  const set = (key: ConventionKey, value: unknown) => {
    const next = clone(json!) as SettingsJson;
    const target = (scope ? ((next.databases ??= {})[scope] ??= {}) : (next.conventions ??= {})) as Record<string, unknown>;
    if (value === undefined || value === "") delete target[key];
    else target[key] = value;
    if (scope && next.databases && Object.keys(next.databases[scope] ?? {}).length === 0) delete next.databases[scope];
    if (next.databases && Object.keys(next.databases).length === 0) delete next.databases;
    if (!scope && next.conventions && Object.keys(next.conventions).length === 0) delete next.conventions;
    if (draftState) setDraft({ ...draftState, json: next });
    else if (settings.data) setDraft({ baseHash: settings.data.hash, baseJson: clone(base!), json: next });
  };
  const save = async () => {
    if (!draftState) return;
    setSaving(true);
    try {
      // The hash the draft was built on: a change on disk since then must come back as a 409.
      const result = await endpoints.saveSettings(draftState.json, draftState.baseHash);
      if (result.outcome === "saved" && result.current) {
        qc.setQueryData(keys.settings, result.current);
        void qc.invalidateQueries({ queryKey: keys.project });
        setDraft(null);
        setDiagnostics([]);
        store.getState().notify("Conventions saved.");
      } else if (result.outcome === "conflict") {
        // Re-apply only the keys changed here onto the disk version; the user reviews and saves again.
        const disk = await qc.fetchQuery({ queryKey: keys.settings, queryFn: endpoints.getSettings, staleTime: 0 });
        setDraft({
          baseHash: disk.hash,
          baseJson: clone(disk.json as SettingsJson),
          json: rebaseConventions(draftState.baseJson, draftState.json, disk.json as SettingsJson),
        });
        store
          .getState()
          .notify("maquettiste.json changed on disk. Your convention changes were re-applied onto the new version; review them and save again.", "error");
      } else setDiagnostics(result.diagnostics.map((d) => `${d.rule} ${d.jsonPointer ?? ""} ${d.message}`));
    } finally {
      setSaving(false);
    }
  };
  if (settings.isPending || !json) return <Spinner label="Loading settings" />;
  return (
    <section className="flex max-w-4xl flex-col gap-2" aria-label="Conventions">
      <div className="flex items-center gap-2">
        <label htmlFor="conv-scope" className="text-12 text-secondary">
          Scope
        </label>
        <Select id="conv-scope" className="w-56" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="">Project (every database)</option>
          {databases.map((d) => (
            <option key={d.id} value={d.name}>
              Database {d.name}
            </option>
          ))}
        </Select>
        <span className="ml-auto flex items-center gap-2">
          {draft ? <span className="text-12 text-secondary">Unsaved changes</span> : null}
          <Button onClick={() => setDraft(null)} disabled={!draft || saving}>
            Discard
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={!draft || saving} data-testid="save-conventions">
            Save
          </Button>
        </span>
      </div>
      {diagnostics.length ? (
        <ul role="alert" className="text-12 text-danger">
          {diagnostics.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      ) : null}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        {CONVENTION_FIELDS.map((f) => {
          const id = `conv-${f.key}`;
          const value = (conventions as Record<string, unknown>)[f.key];
          if (f.kind === "enum" || f.kind === "bool")
            return (
              <Field key={f.key} label={f.key} htmlFor={id}>
                <Select
                  id={id}
                  value={value === undefined ? "" : String(value)}
                  onChange={(e) => set(f.key, e.target.value === "" ? undefined : f.kind === "bool" ? e.target.value === "true" : e.target.value)}
                >
                  <option value="">inherit: {inherited(f.key)}</option>
                  {(f.kind === "bool" ? ["true", "false"] : f.options!).map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </Select>
              </Field>
            );
          return (
            <Field key={f.key} label={f.key} htmlFor={id}>
              <Input
                id={id}
                className={f.kind === "text" ? "font-mono" : undefined}
                placeholder={`inherit: ${inherited(f.key)}`}
                value={value === undefined ? "" : String(value)}
                onChange={(e) =>
                  set(
                    f.key,
                    e.target.value === ""
                      ? undefined
                      : f.kind === "int"
                        ? /^\d+$/.test(e.target.value)
                          ? Number(e.target.value)
                          : e.target.value
                        : e.target.value,
                  )
                }
              />
            </Field>
          );
        })}
        <CommentsConvention json={json} scope={scope} onChange={(v) => set("comments", v)} />
      </div>
    </section>
  );
}

function ReadOnlySettings() {
  const project = useProject();
  const s = project.data?.settings;
  if (!s) return <Spinner />;
  return (
    <section className="flex max-w-4xl flex-col gap-2" aria-label="Read-only settings">
      <p className="text-12 text-secondary">Phase 2 shows these read-only; edit maquettiste.json on disk to change them.</p>
      <div>
        <SectionTitle>Output allowlist</SectionTitle>
        <ul className="font-mono text-12">
          {s.outputs.allow.map((a) => (
            <li key={a.path}>allow {a.path}</li>
          ))}
          {s.outputs.deny.map((d) => (
            <li key={d}>deny {d}</li>
          ))}
        </ul>
      </div>
      <div>
        <SectionTitle>Type maps</SectionTitle>
        {Object.keys(s.typeMaps).length ? (
          <pre className="rounded-control border border-default bg-surface p-2 text-12">{JSON.stringify(s.typeMaps, null, 2)}</pre>
        ) : (
          <p className="text-12 text-secondary">None: every dialect uses its built-in type map.</p>
        )}
      </div>
      <div>
        <SectionTitle>Formatters</SectionTitle>
        {s.formatters.length ? (
          <ul className="font-mono text-12">
            {s.formatters.map((f) => (
              <li key={f.name}>
                {f.name}: {f.command} {f.args.join(" ")} ({f.extensions.join(", ")}) version {f.version}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-12 text-secondary">No formatters configured.</p>
        )}
      </div>
      <div>
        <SectionTitle>Packs</SectionTitle>
        <ul className="font-mono text-12">
          {Object.entries(s.packs).map(([name, p]) => (
            <li key={name}>
              {name}: {p.enabled ? "enabled" : "disabled"}, output {p.output || "(root)"}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The explorer's per-user preferences (explorer-redesign.md 1.9, 3.2) and the team's scopes from maquettiste.json. */
function ExplorerPreferences() {
  const { store } = useServices();
  const highlight = useEditor(store, (s) => s.explorer.highlightRelated);
  const mine = useEditor(store, (s) => s.explorer.scopes);
  const settings = useSettings();
  const team = teamScopes(settings.data?.json);
  return (
    <div className="flex max-w-2xl flex-col gap-2" data-testid="settings-explorer">
      <SectionTitle>Your preferences</SectionTitle>
      <CheckboxField
        id="pref-highlight-related"
        label="Highlight related elements"
        checked={highlight}
        onChange={(on) => store.getState().setHighlightRelated(on)}
      />
      <SectionTitle>Your scopes</SectionTitle>
      {mine.length === 0 ? <p className="text-13 text-secondary">Save a scope from the scope picker beside an explorer's search box.</p> : null}
      <ul className="flex flex-col gap-1">
        {mine.map((scope) => (
          <li key={scope.name} className="flex items-center gap-2 text-13">
            <span className="flex-1">{scope.name}</span>
            <Button type="button" variant="ghost" onClick={() => store.getState().saveScope(scope.name, null)} aria-label={`Remove scope ${scope.name}`}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <SectionTitle>Team scopes</SectionTitle>
      <p className="text-13 text-secondary">
        {team.length ? team.map((scope) => scope.name).join(", ") : "None yet. Save a scope with “Share with the team” to add one to the project settings."}
      </p>
    </div>
  );
}
