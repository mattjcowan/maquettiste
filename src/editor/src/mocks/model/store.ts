// MockModel: the mock backend's in-memory model (phase2-design.md 4.4), seeded from the billing
// fixture. It follows the engine's ModelStore contract closely enough for the editor: index, get
// (a sub-element id returns its owner), create, save with If-Match and 409, delete with reference
// checks and remove-references, atomic batches, references, validation and settings. Hashes are
// SHA-256 of the mock's own JSON text, not the engine's canonical bytes; nothing may compare them
// with real hashes.
import { ACTOR_TYPES } from "@/model/labels";
import { applySchemaOperation, SCHEMA_OPS, type SchemaOp } from "@/model/databaseSchemas";
import { DATABASE_MEMBER_KINDS } from "@/model/model";
import { endSummaryOf } from "@/model/endTypes";
import { subjectsOf } from "@/model/process";
import { relativeForms, type RelativeDoc } from "@/model/objectFields";
import type {
  BatchResult,
  BatchParseResult,
  ChangeSet,
  DeletePlan,
  DeleteResolution,
  Diagnostic,
  ElementDocument,
  ElementKind,
  ElementReadResult,
  ElementSummary,
  ExtensionSchema,
  PackManifest,
  ProjectInfo,
  ProjectSettings,
  ReferenceInfo,
  SaveResult,
  SettingsDocument,
  SettingsSaveResult,
  ValidationReport,
  ValidationScope,
} from "@/api/types";
import { sha256Hex } from "@/lib/sha256";
import { unifiedDiff } from "./diff";
import { clone, jsonEqual } from "@/lib/json";
import { schemaValidator, describeErrors } from "../contract";
import { referencesOf, rowResolverOf, subElementIds, type Ref } from "./refs";
import { syncCodesOf } from "./syncCodes";
import { Coverage } from "./coverage";
import { planDelete } from "./cascade";
import { typedElement } from "./typed";
import { applyRules, diagnosticKey, enumDrift, nameScope, validateModel, type ModelEntry } from "./validate";
import { coveredByRemovedKeys, failurePointer, REMOVED_QUERY_KEYS_RULE, removedQueryKeys, removedQueryKeysMessage } from "./removedQueryKeys";
import { ModelIndex } from "./modelIndex";
import { applyCase, foreignKeyMismatches, resolveDatabase, typeStorageDiagnostics } from "./physical";
import { resolveQueries } from "./queries";
import { bindingFindings, materializeStatus, planMaterialize, type MaterializeRequest } from "./bindings";
import { retag, tagUsage, type RetagOp } from "./tags";
import { processVerbs, verbKeyChanges, verbOperation, verbUses, type VerbOp } from "./verbs";

type Json = Record<string, unknown>;

export interface SeedFile {
  /** Path relative to .maquettiste/, e.g. model/entities/invoice.json. */
  path: string;
  text: string;
}

export interface Seed {
  files: SeedFile[];
  packs: Json[];
}

export interface Entry {
  id: string;
  path: string;
  json: Json;
  text: string;
  hash: string;
}

export interface MockModelOptions {
  newId: () => string;
  /** Called with every change set a write produces (the handlers publish model.changed). */
  onChanged?: (changes: ChangeSet) => void;
  onSettingsChanged?: (hash: string) => void;
}

const PREFIX = ".maquettiste/";

/** The indexes of the outputs.allow entries that set the retired `commit` flag (RetiredSettings.CommitEntries). */
export function retiredCommitEntries(settings: Json): number[] {
  const allow = (settings?.outputs as Json | undefined)?.allow;
  if (!Array.isArray(allow)) return [];
  return allow.flatMap((entry, i) => (entry && typeof entry === "object" && "commit" in (entry as Json) ? [i] : []));
}

/** Removes `commit` from every outputs.allow entry (RetiredSettings.Strip); whether anything was removed. */
export function stripRetiredCommit(settings: Json): boolean {
  const allow = (settings?.outputs as Json | undefined)?.allow;
  if (!Array.isArray(allow)) return false;
  let removed = false;
  for (const entry of allow)
    if (entry && typeof entry === "object" && "commit" in (entry as Json)) {
      delete (entry as Json).commit;
      removed = true;
    }
  return removed;
}

export function serialize(json: Json): string {
  return JSON.stringify(json, null, 2) + "\n";
}

const FOLDERS: Partial<Record<ElementKind, string>> = {
  package: "model/packages",
  entity: "model/entities",
  "value-object": "model/types",
  "scalar-type": "model/types",
  enum: "model/enums",
  relation: "model/relations",
  mapping: "model/mappings",
  diagram: "model/diagrams",
  stereotype: "model/vocabularies/stereotypes",
  "reference-type": "model/reference-types",
  process: "model/processes",
  actor: "model/actors",
  scenario: "model/scenarios",
  right: "model/rights",
  "trigger-point": "model/trigger-points",
};

/** The folders of a database's element files other than tables (KindInfo: model/databases/{db}/<folder>). */
const DATABASE_OBJECT_FOLDERS: Partial<Record<string, string>> = {
  view: "views",
  sequence: "sequences",
  routine: "routines",
  "database-type": "types",
  "sql-object": "objects",
  query: "queries",
};

function emptyChangeSet(source: ChangeSet["source"] = "editor"): ChangeSet {
  return { changed: [], deleted: [], source, truncated: false, isEmpty: true };
}

export class MockModel {
  readonly entries = new Map<string, Entry>();
  private readonly sidecars = new Map<string, string>();
  settingsJson: Json = { formatVersion: 1 };
  settingsHash = "";
  readonly extensions: ExtensionSchema[] = [];
  readonly packs: PackManifest[] = [];
  /** Increments on every write; plans remember it. */
  version = 1;
  /** Paths written since the seed (the top bar's changed-file count). */
  readonly changedPaths = new Set<string>();
  /**
   * Repo paths whose bytes are not in canonical form (MQ1003; the `legacy` scenario). The mock keeps no bytes apart from its
   * JSON, so this set stands for them: a save or a format (POST /api/model/format) clears a path.
   */
  readonly nonCanonical = new Set<string>();
  /**
   * The expectations a replay of a scenario gives (the process handlers set this: the interpreter needs their actor and
   * object lookups). Null when the replay cannot run to the last step.
   */
  scenarioReplay: ((process: Json, scenario: Json, triggerPoints?: boolean) => { expects: Json[]; outcome: "final" | "active" } | null) | null = null;

  constructor(
    seed: Seed,
    private readonly options: MockModelOptions,
  ) {
    for (const file of seed.files) {
      if (file.path.endsWith(".js")) continue; // script rules: MockExtensions holds them
      if (file.path.endsWith(".md")) {
        this.sidecars.set(PREFIX + file.path, file.text);
        continue;
      }
      const json = JSON.parse(file.text) as Json;
      if (file.path === "maquettiste.json") {
        this.settingsJson = json;
        continue;
      }
      if (file.path.startsWith("extensions/")) {
        this.extensions.push(extensionRecord(json));
        continue;
      }
      if (!file.path.startsWith("model/")) continue;
      this.put(PREFIX + file.path, json);
    }
    this.settingsHash = sha256Hex(serialize(this.settingsJson));
    for (const pack of seed.packs) this.packs.push(packRecord(pack));
    this.packs.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The extension schemas changed (the Extensions tab): custom properties are checked again against the new set. */
  replaceExtensions(schemas: ExtensionSchema[]): void {
    this.extensions.splice(0, this.extensions.length, ...schemas);
    this.derivedState = null;
    this.version++;
  }

  private put(path: string, json: Json): Entry {
    const text = serialize(json);
    const entry: Entry = { id: String(json.id), path, json, text, hash: sha256Hex(text) };
    this.entries.set(entry.id, entry);
    return entry;
  }

  // ---------------------------------------------------------------- reads

  index(): ElementSummary[] {
    return [...this.entries.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)).map((e) => this.withActors(summary(e), e));
  }

  /** A process row with the actors its document names (sorted, only actors that exist), as the engine's index gives them. */
  private withActors(row: ElementSummary, e: Entry): ElementSummary {
    if (row.kind === "trigger-point") {
      // The ids of the stereotypes a named trigger point's subjects name; an unknown key is left out.
      const subjectStereotypes = subjectsOf(e.json).flatMap((s) =>
        s.stereotype === undefined ? [] : ([...this.entries.values()].find((x) => x.json.kind === "stereotype" && x.json.key === s.stereotype)?.id ?? []),
      );
      return subjectStereotypes.length ? { ...row, subjectStereotypes } : row;
    }
    if (row.kind === "relation") return this.withEndCoverage(row, e);
    if (row.kind !== "process") return row;
    const actors = [...new Set(referencesOf(e.json).map((r) => r.toId))].filter((id) => this.entries.get(id)?.json.kind === "actor").sort();
    const withActors = actors.length ? { ...row, actors } : row;
    return this.withCoverage(withActors, e);
  }

  private coverageMemo: { version: number; coverage: Coverage } | null = null;

  /**
   * A relation row's ends with several types (several-types-design.md section 9): `stereotypes` (the ids of the stereotypes the entries name, an
   * unknown key left out) and `covers` (the entities that carry them, by qualified name then id, in entry order, without repeats), each left out
   * when empty. A relation with no `types` is left as it is.
   */
  private withEndCoverage(row: ElementSummary, e: Entry): ElementSummary {
    const ends = Array.isArray(e.json.ends) ? (e.json.ends as Json[]) : [];
    if (!row.ends || !ends.some((end) => Array.isArray(end.types) && (end.types as Json[]).some((t) => typeof t.stereotype === "string"))) return row;
    if (this.coverageMemo?.version !== this.version) this.coverageMemo = { version: this.version, coverage: new Coverage(this.entries.values()) };
    const { coverage } = this.coverageMemo;
    const idOf = (key: string) => [...this.entries.values()].find((x) => x.json.kind === "stereotype" && x.json.key === key)?.id;
    return {
      ...row,
      ends: row.ends.map((summary, i) => {
        const keys = (Array.isArray(ends[i]?.types) ? (ends[i].types as Json[]) : []).flatMap((t) => (typeof t.stereotype === "string" ? [t.stereotype] : []));
        const stereotypes = keys.flatMap((k) => idOf(k) ?? []);
        const covers = [...new Set(keys.flatMap((k) => coverage.carriers(k)))];
        return { ...summary, ...(stereotypes.length ? { stereotypes } : {}), ...(covers.length ? { covers } : {}) };
      }),
    };
  }

  /** The stereotype entries of a process row (stereotype-sets-design.md section 8): `subjectStereotypes` and `covers`, left out when empty. */
  private withCoverage(row: ElementSummary, e: Entry): ElementSummary {
    const entries = subjectsOf(e.json);
    if (!entries.some((s) => s.stereotype !== undefined)) return row;
    if (this.coverageMemo?.version !== this.version) this.coverageMemo = { version: this.version, coverage: new Coverage(this.entries.values()) };
    const { coverage } = this.coverageMemo;
    const idOf = (key: string) => [...this.entries.values()].find((x) => x.json.kind === "stereotype" && x.json.key === key)?.id;
    const subjectStereotypes = entries.flatMap((s) => (s.stereotype !== undefined ? (idOf(s.stereotype) ?? []) : []));
    const covers = [...new Set(entries.flatMap((_, i) => coverage.governed(e.json, i)))];
    return { ...row, ...(subjectStereotypes.length ? { subjectStereotypes } : {}), ...(covers.length ? { covers } : {}) };
  }

  private tagCache: { version: number; tag: string } | null = null;

  /**
   * E5e: the index's ETag, built like the engine's ModelReads.IndexTag: a hash of the index format and every
   * row's id, hash and path in index order, computed once per model version.
   */
  indexTag(): string {
    if (this.tagCache?.version === this.version) return this.tagCache.tag;
    const rows = this.index();
    const parts = [INDEX_FORMAT, String(rows.length)];
    for (const row of rows) parts.push(row.id, row.hash, row.path);
    const tag = sha256Hex(parts.join("\n"));
    this.tagCache = { version: this.version, tag };
    return tag;
  }

  /** E5b: the documents of up to 200 ids, each once, in the order its first id was asked for. */
  readElements(ids: readonly string[]): ElementReadResult {
    const elements: ElementDocument[] = [];
    const missing: string[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      const entry = this.owner(id);
      if (!entry) missing.push(id);
      else if (!seen.has(entry.id)) {
        seen.add(entry.id);
        elements.push(this.document(entry));
      }
    }
    return { elements, missing };
  }

  /** The index row of one element, or undefined when it is gone (E5d). */
  summaryOf(id: string): ElementSummary | undefined {
    const entry = this.entries.get(id);
    return entry ? this.withActors(summary(entry), entry) : undefined;
  }

  /** The entry that holds an id (an element or one of its sub-elements). */
  owner(id: string): Entry | undefined {
    const direct = this.entries.get(id);
    if (direct) return direct;
    const owner = this.derived().ownerOf(id);
    return owner === undefined ? undefined : this.entries.get(owner);
  }

  private derivedState: ModelIndex | null = null;
  private derivedVersion = -1;

  /**
   * The owner map, reverse references, name scopes and per-entry diagnostics, synced to the
   * current entries once per model version (explorer-redesign.md section 5 item 4).
   */
  private derived(): ModelIndex {
    this.derivedState ??= new ModelIndex(this.extensions);
    if (this.derivedVersion !== this.version) {
      this.derivedState.sync(this.entries);
      this.derivedVersion = this.version;
    }
    return this.derivedState;
  }

  private rules(): Record<string, string> {
    return ((this.settingsJson.validation as Json | undefined)?.rules as Record<string, string> | undefined) ?? {};
  }

  document(entry: Entry): ElementDocument {
    const description = entry.json.description as { file?: string } | string | undefined;
    const sidecarPath =
      description && typeof description === "object" && description.file ? entry.path.slice(0, entry.path.lastIndexOf("/") + 1) + description.file : null;
    const sidecarText = sidecarPath ? (this.sidecars.get(sidecarPath) ?? null) : null;
    return {
      element: typedElement(entry.json) as ElementDocument["element"],
      path: entry.path,
      hash: entry.hash,
      dependencyHash: sha256Hex(entry.text + (sidecarText ?? "")),
      json: clone(entry.json) as ElementDocument["json"],
      sidecarText,
    };
  }

  get(id: string): ElementDocument | null {
    const entry = this.owner(id);
    return entry ? this.document(entry) : null;
  }

  references(id: string): ReferenceInfo[] | null {
    const target = this.owner(id);
    if (!target) return null;
    const ids = new Set(target.id !== id ? [id] : [target.id, ...subElementIds(target.json)]);
    const out: ReferenceInfo[] = [];
    const rows = rowResolverOf(() => [...this.entries.values()].map((e) => e.json));
    const from = [...this.derived().referrersOf(ids)]
      .flatMap((r) => this.entries.get(r) ?? [])
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    for (const entry of from) {
      if (entry.id === target.id) continue;
      for (const ref of referencesOf(entry.json, rows))
        if (ids.has(ref.toId)) out.push({ fromElementId: entry.id, fromId: ref.fromId, jsonPointer: ref.pointer, field: ref.field, toId: ref.toId });
    }
    return out;
  }

  private sortedEntries(): Entry[] {
    return [...this.entries.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  }

  // ---------------------------------------------------------------- validation

  /** Validates any set of entries from scratch (the full, non-incremental rules). */
  diagnosticsOf(entries: Iterable<Entry | ModelEntry>): Diagnostic[] {
    const list = [...entries].map((e) => ({ id: e.id, path: e.path, json: e.json }));
    return validateModel({ entries: list, extensions: this.extensions, rules: this.rules() });
  }

  /** Diagnostics of the whole model that no entry owns (the backend sets it: localization completeness), before validation.rules applies. */
  modelDiagnostics: (rules: Record<string, string>) => Diagnostic[] = () => [];

  /** Every diagnostic of the current model, from the incrementally maintained per-entry results. */
  private currentDiagnostics(): Diagnostic[] {
    const rules = this.rules();
    return applyRules([...this.derived().diagnostics(), ...this.canonicalFindings(), ...this.modelDiagnostics(rules)], rules);
  }

  private findingsCache: { version: number; diagnostics: Diagnostic[] } | null = null;

  /** MQ1003 for each file not in canonical form, MQ1010 for each outputs.allow entry of maquettiste.json that sets `commit`. */
  private canonicalFindings(): Diagnostic[] {
    const finding = (rule: string, severity: Diagnostic["severity"], message: string, elementId: string | null, filePath: string, jsonPointer: string) => ({
      rule,
      severity,
      message,
      elementId,
      filePath,
      jsonPointer,
      line: null,
      column: null,
    });
    const byPath = new Map([...this.entries.values()].map((e) => [e.path, e.id]));
    const out: Diagnostic[] = [...this.nonCanonical]
      .sort()
      .map((path) =>
        finding(
          "MQ1003",
          "warning",
          "The file is not in canonical form: rewrite it from the Problems panel or run maquettiste format.",
          byPath.get(path) ?? null,
          path,
          "",
        ),
      );
    retiredCommitEntries(this.settingsJson).forEach((i) =>
      out.push(
        finding(
          "MQ1010",
          "info",
          "`commit` is ignored since 0.5.5; remove it (maquettiste format drops it): every output root is a folder generation may write under, and which outputs to commit is the team's choice.",
          null,
          `${PREFIX}maquettiste.json`,
          `/outputs/allow/${i}/commit`,
        ),
      ),
    );
    return out;
  }

  /**
   * A snapshot restore (POST /api/snapshots/{id}/restore in the snapshots mock): the model's elements and settings become the
   * snapshot's, with one change set for every element that differs or went.
   */
  replaceAll(next: readonly Entry[], settings: Json): ChangeSet {
    const changed: ChangeSet["changed"] = [];
    const deleted: string[] = [];
    const incoming = new Map(next.map((e) => [e.id, e]));
    for (const [id, entry] of incoming) {
      const old = this.entries.get(id);
      if (old && old.hash === entry.hash && old.path === entry.path) continue;
      changed.push({ id, kind: entry.json.kind as ElementKind, path: entry.path, hash: entry.hash });
      this.changedPaths.add(entry.path);
    }
    for (const [id, entry] of this.entries)
      if (!incoming.has(id)) {
        deleted.push(id);
        this.changedPaths.add(entry.path);
      }
    this.entries.clear();
    for (const entry of next) this.entries.set(entry.id, { ...entry, json: clone(entry.json) });
    if (!jsonEqual(settings, this.settingsJson)) {
      this.settingsJson = clone(settings);
      this.settingsHash = sha256Hex(serialize(this.settingsJson));
      this.changedPaths.add(`${PREFIX}maquettiste.json`);
      this.version++;
      this.options.onSettingsChanged?.(this.settingsHash);
    }
    const set: ChangeSet = { changed, deleted, source: "editor", truncated: false, isEmpty: changed.length === 0 && deleted.length === 0 };
    if (!set.isEmpty) {
      this.version++;
      this.options.onChanged?.(set);
    }
    return set;
  }

  /**
   * POST /api/model/format: rewrites model files in canonical form (ModelStore.FormatAsync). The mock writes its JSON as it always
   * does; what changes is that the file leaves `nonCanonical`, and maquettiste.json loses the retired `commit` flags. `paths`
   * absent means every model file; a path that is not maquettiste.json or an element file refuses the whole call.
   */
  format(paths?: readonly string[]): { formatted: string[]; skipped: string[]; refused: string[]; total: number } {
    const settingsPath = `${PREFIX}maquettiste.json`;
    const byPath = new Map([...this.entries.values()].map((e) => [e.path, e]));
    const all = [settingsPath, ...[...byPath.keys()].sort()];
    const refused = (paths ?? []).filter((p) => p !== settingsPath && !byPath.has(p));
    const targets = paths ? [...new Set(paths)].filter((p) => !refused.includes(p)).sort() : all;
    if (refused.length) return { formatted: [], skipped: [], refused, total: targets.length };
    const formatted: string[] = [];
    const changed: ChangeSet["changed"] = [];
    let settings = false;
    for (const path of targets) {
      const stale = this.nonCanonical.delete(path);
      if (path === settingsPath) {
        const stripped = stripRetiredCommit(this.settingsJson);
        if (!stale && !stripped) continue;
        settings = true;
      } else {
        if (!stale) continue;
        const entry = byPath.get(path)!;
        changed.push({ id: entry.id, kind: entry.json.kind as ElementKind, path: entry.path, hash: entry.hash });
      }
      formatted.push(path);
      this.changedPaths.add(path);
    }
    if (formatted.length) this.version++;
    if (settings) {
      this.settingsHash = sha256Hex(serialize(this.settingsJson));
      this.options.onSettingsChanged?.(this.settingsHash);
    }
    if (changed.length) this.options.onChanged?.({ changed, deleted: [], source: "editor", truncated: false, isEmpty: false });
    return { formatted: formatted.sort(), skipped: [], refused: [], total: targets.length };
  }

  /**
   * What the resolver finds once the model validates without error, as the server's ModelStore.ValidateAsync adds it: the resolved
   * MQ4005 of a foreign key column whose type an overlay pins apart from the referenced column's, and what a query gets wrong
   * (MQ4021 to MQ4043, with MQ3001 and MQ4018). Once per model version.
   */
  private resolverFindings(validated: Diagnostic[]): Diagnostic[] {
    if (validated.some((d) => d.severity === "error")) return [];
    if (this.findingsCache?.version === this.version) return this.findingsCache.diagnostics;
    const docs = this.docs();
    const settings = this.projectSettings();
    const out: Diagnostic[] = [];
    for (const db of [...docs.values()].filter((d) => d.kind === "database")) {
      const view = resolveDatabase(
        { docs, conventions: settings.conventions as Json, databaseConventions: settings.databases as Record<string, Json> },
        String(db.id),
      );
      if (!view) continue;
      out.push(...foreignKeyMismatches(view, docs).map((d) => ({ ...d, filePath: d.elementId ? (this.entries.get(d.elementId)?.path ?? null) : null })));
      // The storage run of relations with an end of several types (MQ4051 for a constant, MQ4117, MQ4118, MQ4120; typeStorage.ts).
      out.push(
        ...applyRules(
          typeStorageDiagnostics(view).map((d) => ({ ...d, filePath: d.elementId ? (this.entries.get(d.elementId)?.path ?? null) : null })),
          this.rules(),
        ),
      );
      // The queries' findings (MQ3001, MQ4018, MQ4021 to MQ4043), which only the resolver can see (queries.ts).
      const paths = new Map([...this.entries.values()].filter((e) => e.json.kind === "query").map((e) => [e.id, e.path]));
      out.push(...applyRules(resolveQueries(view, docs, paths).diagnostics, this.rules()));
      // The binding rules (MQ4044 to MQ4050, and MQ4058), as resolver findings (bindings.ts).
      out.push(
        ...applyRules(
          bindingFindings(view, docs, (id) => this.entries.get(id)?.path ?? null),
          this.rules(),
        ),
      );
    }
    this.findingsCache = { version: this.version, diagnostics: out };
    return out;
  }

  /** The report every validate path answers; `resolved: false` leaves out the resolver's findings (the table summaries, as the server's). */
  validate(scope: ValidationScope = {}, options: { resolved?: boolean } = {}): ValidationReport {
    const validated = this.currentDiagnostics();
    let diagnostics = options.resolved === false ? validated : [...validated, ...this.resolverFindings(validated)];
    if (scope.elementIds) {
      const wanted = new Set<string>();
      for (const id of scope.elementIds) {
        const owner = this.owner(id);
        if (owner) wanted.add(owner.id);
      }
      if (scope.includeReferrers !== false) {
        const index = this.derived();
        for (const r of index.referrersOf([...wanted].flatMap((w) => index.idsHeldBy(w)))) wanted.add(r);
      }
      diagnostics = diagnostics.filter((d) => d.elementId !== null && wanted.has(d.elementId));
    }
    return report(diagnostics);
  }

  hasErrors(): boolean {
    return this.currentDiagnostics().some((d) => d.severity === "error");
  }

  // ---------------------------------------------------------------- writes

  private conventionalPath(json: Json, keepFrom?: Entry): string {
    const kind = json.kind as ElementKind;
    const name = typeof json.name === "string" && json.name ? json.name : String(json.id);
    let folder = FOLDERS[kind];
    let file = `${applyCase(name, "kebab") || String(json.id).toLowerCase()}.json`;
    if (kind === "stereotype") file = `${String(json.key ?? name)}.json`;
    const db = typeof json.database === "string" ? this.entries.get(json.database) : undefined;
    const dbFolder = db ? applyCase(String(db.json.name), "kebab") : "main";
    if (kind === "database") {
      folder = `model/databases/${applyCase(name, "kebab")}`;
      file = "database.json";
    } else if (kind === "table") {
      folder = `model/databases/${dbFolder}/tables`;
      file = `${String(json.id).toLowerCase()}.json`;
    } else if (DATABASE_OBJECT_FOLDERS[kind]) folder = `model/databases/${dbFolder}/${DATABASE_OBJECT_FOLDERS[kind]}`;
    else if (kind === "verb-vocabulary") {
      // The project has one verb vocabulary at a fixed path (verbs-design.md decision 6).
      folder = "model/vocabularies";
      file = "verbs.json";
    } else if (kind === "tag-vocabulary" || kind === "category-tree") {
      // The global vocabularies are tags.json and categories.json; a domain's is <domain>-tags.json (section 1.11).
      folder = "model/vocabularies";
      const scope = typeof json.package === "string" ? this.entries.get(json.package) : undefined;
      const base = kind === "tag-vocabulary" ? "tags" : "categories";
      file = scope ? `${applyCase(String(scope.json.name), "kebab")}-${base}.json` : `${base}.json`;
    } else if (kind === "seed") {
      const target = typeof json.target === "string" ? this.entries.get(json.target) : undefined;
      folder = `model/seeds/${applyCase(String(target?.json.name ?? json.target ?? "seed"), "kebab")}`;
    } else if (kind === "operation") {
      // KindInfo.OperationsFolder: an operation with a subject lives in a folder named after the subject (section 4.1).
      const subject = typeof json.subject === "string" ? this.entries.get(json.subject) : undefined;
      folder = typeof json.subject === "string" ? `model/operations/${applyCase(String(subject?.json.name ?? json.subject), "kebab")}` : "model/operations";
    }
    let path = `${PREFIX}${folder ?? "model"}/${file}`;
    if (keepFrom && keepFrom.path === path) return path;
    let n = 2;
    const taken = (p: string) => [...this.entries.values()].some((e) => e.path === p && e.id !== json.id);
    while (taken(path)) path = `${PREFIX}${folder ?? "model"}/${file.replace(/\.json$/, `-${n++}.json`)}`;
    return path;
  }

  private withSchemaPath(json: Json, path: string): Json {
    const depth = path.slice(PREFIX.length).split("/").length - 1;
    const out: Json = { $schema: `${"../".repeat(depth)}.schema/v1/${String(json.kind)}.json` };
    for (const [k, v] of Object.entries(json)) if (k !== "$schema") out[k] = v;
    return out;
  }

  private notFound(id: string | null): SaveResult {
    return {
      outcome: "not-found",
      id,
      hash: null,
      current: null,
      diagnostics: [],
      referrers: [],
      changes: null,
    };
  }

  private invalid(id: string | null, diagnostics: Diagnostic[]): SaveResult {
    return { outcome: "invalid", id, hash: null, current: null, diagnostics, referrers: [], changes: null };
  }

  /** Errors the candidate introduces (compared with the current model), and every diagnostic of `ids`. */
  /**
   * The errors a candidate state introduces and the candidate's diagnostics of `ids`. Only the
   * entries the difference can affect are re-checked: the index moves to the candidate and back.
   */
  private check(candidate: Map<string, Entry>, ids: string[]): { introduced: Diagnostic[]; all: Diagnostic[] } {
    const index = this.derived();
    const rules = this.rules();
    const affected = index.sync(candidate);
    for (const id of ids) affected.add(id);
    const after = applyRules(index.diagnosticsFor(affected), rules);
    index.sync(this.entries);
    const before = new Set(
      applyRules(index.diagnosticsFor(affected), rules)
        .filter((d) => d.severity === "error")
        .map(diagnosticKey),
    );
    const introduced = after.filter((d) => d.severity === "error" && !before.has(diagnosticKey(d)));
    const scope = new Set(ids);
    return { introduced, all: after.filter((d) => d.elementId !== null && scope.has(d.elementId)) };
  }

  private schemaCheck(id: string, json: Json, path: string): Diagnostic[] {
    const validate = (() => {
      try {
        // The contract names a named right's schema `right-2`: `right` is the lifecycle's entry.
        return schemaValidator(json.kind === "right" ? "right-2" : String(json.kind));
      } catch {
        return null;
      }
    })();
    if (!validate)
      return [
        {
          rule: "MQ1002",
          severity: "error",
          message: `/kind: '${String(json.kind)}' is not a model kind`,
          elementId: id,
          filePath: path,
          jsonPointer: "/kind",
          line: null,
          column: null,
        },
      ];
    const doc: Json = json;
    if (validate(json)) return [];
    const found: Diagnostic[] = describeErrors(validate.errors).map((message, i) => ({
      rule: "MQ1002",
      severity: "error" as const,
      message,
      elementId: id,
      filePath: path,
      jsonPointer: validate.errors?.[i]?.instancePath ?? "",
      line: null,
      column: null,
    }));
    // A query's keys that 0.28.0 removed are one MQ4127 naming the replacement, in place of the schema failures they cause.
    const removed = doc.kind === "query" ? removedQueryKeys(doc) : [];
    if (!removed.length) return found;
    return [
      {
        rule: REMOVED_QUERY_KEYS_RULE,
        severity: "error",
        message: removedQueryKeysMessage(doc, removed),
        elementId: id,
        filePath: path,
        jsonPointer: removed[0],
        line: null,
        column: null,
      },
      ...found.filter((_, i) => !coveredByRemovedKeys(failurePointer(validate.errors![i]), removed)),
    ];
  }

  private commit(candidate: Map<string, Entry>, source: ChangeSet["source"] = "editor"): ChangeSet {
    const changed: ChangeSet["changed"] = [];
    const deleted: string[] = [];
    for (const [id, entry] of candidate) {
      const old = this.entries.get(id);
      if (!old || old.hash !== entry.hash || old.path !== entry.path) {
        // A save writes canonical bytes.
        this.nonCanonical.delete(entry.path);
        changed.push({ id, kind: entry.json.kind as ElementKind, path: entry.path, hash: entry.hash });
        this.changedPaths.add(entry.path);
        if (old && old.path !== entry.path) this.changedPaths.add(old.path);
      }
    }
    for (const id of this.entries.keys())
      if (!candidate.has(id)) {
        deleted.push(id);
        this.changedPaths.add(this.entries.get(id)!.path);
      }
    this.entries.clear();
    for (const [id, entry] of candidate) this.entries.set(id, entry);
    const set: ChangeSet = { changed, deleted, source, truncated: false, isEmpty: changed.length === 0 && deleted.length === 0 };
    if (!set.isEmpty) {
      this.version++;
      this.options.onChanged?.(set);
    }
    return set;
  }

  private entryFor(json: Json, existing?: Entry): Entry {
    this.mintSubjectIds(json);
    this.mintObjectIds(json);
    this.mintParticipantIds(json);
    const path = this.conventionalPath(json, existing);
    const withSchema = this.withSchemaPath(json, path);
    const text = serialize(withSchema);
    return { id: String(json.id), path, json: withSchema, text, hash: sha256Hex(text) };
  }

  /** The engine mints the id of every `subjects` entry that has none (lifecycle-design.md decision 5). It keeps an empty list as written. */
  private mintSubjectIds(json: Json): void {
    if (json.kind !== "process" || !Array.isArray(json.subjects)) return;
    json.subjects = json.subjects.map((e: unknown) =>
      e && typeof e === "object" && typeof (e as Json).id !== "string" ? { id: this.options.newId(), ...(e as Json) } : e,
    );
  }

  /** The engine mints the id of every scenario object that has none (lifecycle-design.md decision 22). */
  private mintObjectIds(json: Json): void {
    if (json.kind !== "scenario" || !Array.isArray(json.objects)) return;
    json.objects = json.objects.map((o: unknown) =>
      o && typeof o === "object" && typeof (o as Json).id !== "string" ? { id: this.options.newId(), ...(o as Json) } : o,
    );
  }

  /** The engine mints the id of every participant and holding that has none (actors-design.md decision 14). */
  private mintParticipantIds(json: Json): void {
    if (json.kind !== "scenario" || !Array.isArray(json.participants)) return;
    const withId = (x: unknown): unknown =>
      x && typeof x === "object" && typeof (x as Json).id !== "string" ? { id: this.options.newId(), ...(x as Json) } : x;
    json.participants = json.participants.map((p: unknown) => {
      const one = withId(p);
      if (one && typeof one === "object" && Array.isArray((one as Json).holds)) (one as Json).holds = ((one as Json).holds as unknown[]).map(withId);
      return one;
    });
  }

  create(input: Json): SaveResult {
    const json = clone(input);
    if (typeof json.id !== "string" || json.id === "") json.id = this.options.newId();
    const id = String(json.id);
    if (!/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(id))
      return this.invalid(id, [
        {
          rule: "MQ1006",
          severity: "error",
          message: `'${id}' is not a valid ULID.`,
          elementId: id,
          filePath: null,
          jsonPointer: "/id",
          line: null,
          column: null,
        },
      ]);
    if (this.owner(id))
      return this.invalid(id, [
        {
          rule: "MQ1004",
          severity: "error",
          message: `The id ${id} is already used.`,
          elementId: id,
          filePath: null,
          jsonPointer: "/id",
          line: null,
          column: null,
        },
      ]);
    const entry = this.entryFor(json);
    const schema = this.schemaCheck(id, entry.json, entry.path);
    if (schema.length) return this.invalid(id, schema);
    const candidate = new Map(this.entries);
    candidate.set(id, entry);
    const { introduced, all } = this.check(candidate, [id]);
    if (introduced.length) return this.invalid(id, all.length ? all : introduced);
    const changes = this.commit(candidate);
    return { outcome: "saved", id, hash: entry.hash, current: this.document(entry), diagnostics: all, referrers: [], changes };
  }

  save(id: string, input: Json, expectedHash: string): SaveResult {
    const existing = this.entries.get(id);
    if (!existing) return this.notFound(id);
    if (normalizeHash(expectedHash) !== existing.hash)
      return { outcome: "conflict", id, hash: existing.hash, current: this.document(existing), diagnostics: [], referrers: [], changes: null };
    const json = clone(input);
    if (json.id !== id)
      return this.invalid(id, [
        {
          rule: "MQ1002",
          severity: "error",
          message: `The body's id must be ${id}.`,
          elementId: id,
          filePath: existing.path,
          jsonPointer: "/id",
          line: null,
          column: null,
        },
      ]);
    const entry = this.entryFor(json, existing);
    const schema = this.schemaCheck(id, entry.json, entry.path);
    if (schema.length) return this.invalid(id, schema);
    const keyChanges = this.verbKeyRefusals(existing, entry, this.entries.values());
    if (keyChanges.length) return this.invalid(id, keyChanges);
    const candidate = new Map(this.entries);
    candidate.set(id, entry);
    const { introduced, all } = this.check(candidate, [id]);
    if (introduced.length) return this.invalid(id, all.length ? all : introduced);
    if (entry.hash === existing.hash && entry.path === existing.path)
      return { outcome: "saved", id, hash: entry.hash, current: this.document(existing), diagnostics: all, referrers: [], changes: emptyChangeSet() };
    const changes = this.commit(candidate);
    return { outcome: "saved", id, hash: entry.hash, current: this.document(entry), diagnostics: all, referrers: [], changes };
  }

  /** MQ9707: a save changes the key of an own verb that a use names (rename-verb does that, everywhere at once). */
  private verbKeyRefusals(existing: Entry, entry: Entry, models: Iterable<Entry>, written: ReadonlySet<string> = new Set()): Diagnostic[] {
    // A batch ignores the elements it writes itself: it is about to change their uses too.
    const docs = [...models].filter((e) => !written.has(e.id));
    return verbKeyChanges(existing.json, entry.json, (key) => docs.some((e) => verbUses(e.json).some((u) => u.key === key))).map((message) => ({
      rule: "MQ9707",
      severity: "error" as const,
      message,
      elementId: entry.id,
      filePath: entry.path,
      jsonPointer: "/verbs",
      line: null,
      column: null,
    }));
  }

  /** Referrers of an element or its sub-elements, from elements other than `excluding`. */
  private referrers(target: Entry, from: Iterable<Entry>, excluding: Set<string>): { entry: Entry; ref: Ref }[] {
    const ids = new Set([target.id, ...subElementIds(target.json)]);
    const out: { entry: Entry; ref: Ref }[] = [];
    const rows = rowResolverOf(() => [...this.entries.values()].map((e) => e.json));
    for (const entry of from) {
      if (entry.id === target.id || excluding.has(entry.id)) continue;
      for (const ref of referencesOf(entry.json, rows)) if (ids.has(ref.toId)) out.push({ entry, ref });
    }
    return out;
  }

  /** What deleting `ids` with `resolution` would do (GET /api/model/elements/{id}/delete-plan, POST /api/model/delete-plan). */
  deletePlan(ids: string[], resolution: DeleteResolution): DeletePlan {
    return planDelete(this.entries, ids, resolution).plan;
  }

  /** The MQ2001 diagnostics of a plan's refusals, readable first (as the engine sorts them). */
  private refusals(plan: DeletePlan): Diagnostic[] {
    return plan.refused.map((r) => ({
      rule: "MQ2001",
      severity: "error" as const,
      message: `${r.kind ?? "element"} '${r.name ?? r.id}' cannot lose ${r.why} Change or delete it first, or delete with its dependents (resolution delete-dependents).`,
      elementId: r.id,
      filePath: r.id ? (this.entries.get(r.id)?.path ?? null) : null,
      jsonPointer: r.pointer,
      line: null,
      column: null,
    }));
  }

  delete(id: string, expectedHash: string, resolution: DeleteResolution = "refuse"): SaveResult {
    const existing = this.entries.get(id);
    if (!existing) return this.notFound(id);
    if (normalizeHash(expectedHash) !== existing.hash)
      return { outcome: "conflict", id, hash: existing.hash, current: this.document(existing), diagnostics: [], referrers: [], changes: null };
    // Deleting a stereotype removes the subject entries that name it under either choice (stereotype-sets-design.md decision 11).
    const entriesOnly =
      resolution === "refuse" &&
      existing.json.kind === "stereotype" &&
      this.referrers(existing, this.sortedEntries(), new Set()).every(({ entry, ref }) => entry.json.kind === "process" && ref.field === "stereotype");
    if (resolution !== "refuse" || entriesOnly) {
      const { plan, deleted, edited } = planDelete(this.entries, [id], resolution);
      if (plan.refused.length) return this.invalid(id, this.refusals(plan));
      const candidate = new Map(this.entries);
      for (const gone of deleted) candidate.delete(gone);
      dropEmptySubjects(edited.values());
      for (const [refId, json] of edited) candidate.set(refId, this.entryFor(json, this.entries.get(refId)));
      // A lifecycle left with no subject fails MQ9201, which the engine refuses (decision 5).
      const emptied = this.check(candidate, [...edited.keys()]).introduced.filter((d) => d.rule === "MQ9201");
      if (emptied.length) return this.invalid(id, emptied);
      const changes = this.commit(candidate);
      return { outcome: "saved", id, hash: null, current: null, diagnostics: [], referrers: [], changes };
    }
    const found = this.referrers(existing, this.sortedEntries(), new Set());
    const infos = found.map(({ entry, ref }) => ({
      fromElementId: entry.id,
      fromId: ref.fromId,
      jsonPointer: ref.pointer,
      field: ref.field,
      toId: ref.toId,
    }));
    if (found.length && resolution === "refuse")
      return { outcome: "referenced", id, hash: null, current: null, diagnostics: [], referrers: infos, changes: null };
    const candidate = new Map(this.entries);
    candidate.delete(id);
    if (found.length) {
      const required = found.filter((f) => f.ref.required);
      if (required.length)
        return this.invalid(
          id,
          required.map(({ entry, ref }) => ({
            rule: "MQ2001",
            severity: "error" as const,
            message: `'${ref.field}' of ${entry.path} is required and cannot be cleared.`,
            elementId: entry.id,
            filePath: entry.path,
            jsonPointer: ref.pointer,
            line: null,
            column: null,
          })),
        );
      const edited = new Map<string, Json>();
      // Remove array items from the end, so earlier indexes stay valid.
      const sortedRefs = [...found].sort((a, b) =>
        (b.ref.removeItem ?? b.ref.pointer).localeCompare(a.ref.removeItem ?? a.ref.pointer, undefined, { numeric: true }),
      );
      for (const { entry, ref } of sortedRefs) {
        const json = edited.get(entry.id) ?? clone(entry.json);
        removeAt(json, ref.removeItem ?? ref.pointer, ref.removeItem !== undefined);
        edited.set(entry.id, json);
      }
      dropEmptySubjects(edited.values());
      for (const [refId, json] of edited) candidate.set(refId, this.entryFor(json, this.entries.get(refId)));
    }
    const changes = this.commit(candidate);
    return { outcome: "saved", id, hash: null, current: null, diagnostics: [], referrers: [], changes };
  }

  /**
   * A batch's dry run (POST /api/model/batch?dryRun=true, bulk-editing-design.md): the files it would write with their diffs and the
   * findings it adds and removes in the elements it touches, without writing.
   */
  private previewOf(candidate: Map<string, Entry>, items: SaveResult[], outcome: SaveResult["outcome"]) {
    const files: Json[] = [];
    const touched: string[] = [];
    for (const [id, entry] of candidate) {
      const old = this.entries.get(id);
      if (old && old.hash === entry.hash && old.path === entry.path) continue;
      touched.push(id);
      const name = typeof entry.json.name === "string" ? entry.json.name : null;
      files.push({
        path: entry.path,
        action: old ? "changed" : "created",
        id,
        kind: String(entry.json.kind),
        name,
        beforeHash: old?.hash ?? null,
        before: null,
        after: null,
        diff: unifiedDiff(entry.path, old?.text ?? "", serialize(entry.json)),
      });
    }
    for (const [id, old] of this.entries)
      if (!candidate.has(id)) {
        touched.push(id);
        files.push({
          path: old.path,
          action: "deleted",
          id,
          kind: String(old.json.kind),
          name: null,
          beforeHash: old.hash,
          before: null,
          after: null,
          diff: unifiedDiff(old.path, old.text, ""),
        });
      }
    const index = this.derived();
    const rules = this.rules();
    const affected = index.sync(candidate);
    for (const id of touched) affected.add(id);
    const after = applyRules(index.diagnosticsFor(affected), rules);
    index.sync(this.entries);
    const before = applyRules(index.diagnosticsFor(affected), rules);
    const afterKeys = new Set(after.map(diagnosticKey));
    const beforeKeys = new Set(before.map(diagnosticKey));
    return {
      outcome,
      items: items.map((i) => ({ ...i, hash: null, current: null })),
      files,
      ids: { names: {}, minted: [] },
      diagnosticsAdded: after.filter((d) => !beforeKeys.has(diagnosticKey(d))),
      diagnosticsRemoved: before.filter((d) => !afterKeys.has(diagnosticKey(d))),
      facts: [],
    };
  }

  /** `restore` (undo and redo, as the engine): an error on a document the operations name, or a duplicate name with one, does not refuse it. */
  batch(body: unknown, dryRun = false, restore = false): { status: number; body: BatchResult | BatchParseResult } {
    const parse = schemaValidator("batch");
    if (!parse(body)) {
      return {
        status: 422,
        body: {
          batch: null,
          diagnostics: (parse.errors ?? []).map((e) => ({
            rule: "MQ1002",
            severity: "error" as const,
            message: `${e.instancePath || "/"} ${e.keyword}: ${e.message ?? ""}`,
            elementId: null,
            filePath: null,
            jsonPointer: e.instancePath,
            line: null,
            column: null,
          })),
        },
      };
    }
    const operations = (body as { operations: { op: string; id?: string; expectedHash?: string; element?: Json; resolution?: DeleteResolution }[] }).operations;
    const batchWrites = new Set(operations.flatMap((o) => [o.id, o.element?.id].filter((v): v is string => typeof v === "string")));
    const candidate = new Map(this.entries);
    const items: SaveResult[] = [];
    const deleting = new Set(operations.filter((o) => o.op === "delete" && o.id).map((o) => o.id!));
    let failure: SaveResult["outcome"] | null = null;
    const fail = (result: SaveResult) => {
      items.push(result);
      failure ??= result.outcome;
    };
    for (const op of operations) {
      if (SCHEMA_OPS.has(op.op)) {
        // A database schema operation (erratum E26): expands into updates of the database and what it moves.
        const docs = new Map([...candidate].map(([k, e]) => [k, e.json as Json]));
        const outcome = applySchemaOperation(docs, op as unknown as SchemaOp, this.options.newId);
        if ("error" in outcome) {
          fail(
            this.invalid(op.id ?? null, [
              {
                rule: "MQ4015",
                severity: "error",
                message: outcome.error,
                elementId: op.id ?? null,
                filePath: null,
                jsonPointer: "",
                line: null,
                column: null,
              },
            ]),
          );
          continue;
        }
        for (const [id, json] of outcome.changed) {
          const entry = this.entryFor(json, candidate.get(id));
          candidate.set(id, entry);
          items.push({ outcome: "saved", id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
        }
        continue;
      }
      if (op.op === "materialize-tables" || op.op === "materialize-entities" || op.op === "materialize-attributes" || op.op === "materialize-columns") {
        // A materialize operation (erratum E43): expands into the creates, updates and deletes its plan lists, all or nothing.
        const docs = new Map([...candidate].map(([k, e]) => [k, e.json as Json]));
        const settings = this.projectSettings();
        const request = op as unknown as MaterializeRequest & { database?: string };
        const { plan, writes } = planMaterialize(
          { docs, conventions: settings.conventions as Json, databaseConventions: settings.databases as Record<string, Json>, newId: this.options.newId },
          String(request.database ?? ""),
          request,
        );
        if (!plan.valid) {
          fail(
            this.invalid(
              request.database ?? null,
              plan.diagnostics.map((d) => ({ ...d, jsonPointer: `/operations/${operations.indexOf(op)}` })),
            ),
          );
          continue;
        }
        // The hashes the caller read (ModelStore.ToChanges): a document changed since, or one it did not expect the operation to
        // touch, is a conflict, so an undo built from what it read never restores a stale version.
        const expected = (op as { expectedHashes?: Record<string, string> }).expectedHashes;
        const stale = expected
          ? [...writes.updates.map((j) => String(j.id)), ...writes.deletes].find((id) => {
              const known = expected[id];
              return !known || normalizeHash(known) !== candidate.get(id)?.hash;
            })
          : undefined;
        if (stale !== undefined) {
          const existing = candidate.get(stale)!;
          fail({ outcome: "conflict", id: stale, hash: existing.hash, current: this.document(existing), diagnostics: [], referrers: [], changes: null });
          continue;
        }
        for (const json of [...writes.creates, ...writes.updates]) {
          const id = String(json.id);
          const entry = this.entryFor(json, candidate.get(id));
          candidate.set(id, entry);
          items.push({ outcome: "saved", id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
        }
        for (const id of writes.deletes) {
          candidate.delete(id);
          items.push({ outcome: "saved", id, hash: null, current: null, diagnostics: [], referrers: [], changes: null });
        }
        continue;
      }
      if (op.op === "retag") {
        // Tags across the model (ModelStore.Tags.cs): rewrites the vocabulary and every use it governs, all or nothing.
        const outcome = retag([...candidate.values()], op as unknown as RetagOp);
        if ("error" in outcome) {
          fail(
            this.invalid(null, [
              {
                rule: "MQ1002",
                severity: "error",
                message: outcome.error,
                elementId: null,
                filePath: null,
                jsonPointer: `/operations/${operations.indexOf(op)}`,
                line: null,
                column: null,
              },
            ]),
          );
          continue;
        }
        const expected = (op as { expectedHashes?: Record<string, string> }).expectedHashes;
        const stale = expected ? [...outcome.changed.keys()].find((id) => !expected[id] || normalizeHash(expected[id]) !== candidate.get(id)?.hash) : undefined;
        if (stale !== undefined) {
          const existing = candidate.get(stale)!;
          fail({ outcome: "conflict", id: stale, hash: existing.hash, current: this.document(existing), diagnostics: [], referrers: [], changes: null });
          continue;
        }
        for (const [id, json] of outcome.changed) {
          const entry = this.entryFor(json, candidate.get(id));
          candidate.set(id, entry);
          items.push({ outcome: "saved", id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
        }
        continue;
      }
      if (op.op === "rename-verb" || op.op === "remove-verb") {
        // The verb operations (verbs-design.md decision 9): rewrite every use and the vocabulary, all or nothing.
        const outcome = verbOperation(new Map([...candidate].map(([k, e]) => [k, e.json])), op as unknown as VerbOp);
        if ("error" in outcome) {
          fail(
            this.invalid(null, [
              {
                rule: "MQ1002",
                severity: "error",
                message: outcome.error,
                elementId: null,
                filePath: null,
                jsonPointer: `/operations/${operations.indexOf(op)}`,
                line: null,
                column: null,
              },
            ]),
          );
          continue;
        }
        const expected = (op as { expectedHashes?: Record<string, string> }).expectedHashes;
        const stale = expected ? [...outcome.changed.keys()].find((id) => !expected[id] || normalizeHash(expected[id]) !== candidate.get(id)?.hash) : undefined;
        if (stale !== undefined) {
          const existing = candidate.get(stale)!;
          fail({ outcome: "conflict", id: stale, hash: existing.hash, current: this.document(existing), diagnostics: [], referrers: [], changes: null });
          continue;
        }
        for (const [id, json] of outcome.changed) {
          const entry = this.entryFor(json, candidate.get(id));
          candidate.set(id, entry);
          items.push({ outcome: "saved", id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
        }
        for (const id of outcome.deleted) {
          candidate.delete(id);
          items.push({ outcome: "saved", id, hash: null, current: null, diagnostics: [], referrers: [], changes: null });
        }
        continue;
      }
      if (op.op === "refresh-scenario") {
        // The expectations are rewritten from a replay, as the engine does: accepted, states, context, values and, in a project
        // that uses rights, each refusal and what refused it (rights-design.md decision 26).
        const existing = candidate.get(op.id ?? "");
        if (!existing || existing.json.kind !== "scenario") {
          fail(this.notFound(op.id ?? ""));
          continue;
        }
        const scenario = existing.json as Json;
        const process = candidate.get(String(scenario.process ?? ""))?.json as Json | undefined;
        const observed =
          process && this.scenarioReplay ? this.scenarioReplay(process, scenario, (op as { triggerPoints?: boolean | null }).triggerPoints === true) : null;
        if (!observed) {
          items.push({ outcome: "saved", id: existing.id, hash: existing.hash, current: null, diagnostics: [], referrers: [], changes: null });
          continue;
        }
        const steps = (Array.isArray(scenario.steps) ? scenario.steps : []).map((st, i) => {
          const expect = observed.expects[i];
          return expect ? { ...(st as Json), expect } : st;
        });
        const next: Json = { ...scenario, steps };
        if (observed.outcome === "final") next.outcome = "final";
        else delete next.outcome;
        if (JSON.stringify(next) === JSON.stringify(scenario)) {
          items.push({ outcome: "saved", id: existing.id, hash: existing.hash, current: null, diagnostics: [], referrers: [], changes: null });
          continue;
        }
        const entry = this.entryFor(next, existing);
        candidate.set(entry.id, entry);
        items.push({ outcome: "saved", id: entry.id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
        continue;
      }
      if (op.op === "use-subjects") {
        // Lifecycle-design.md decision 6: each listed process (without `elementIds`, every process) in the one-subject form
        // gets a `subjects` list of one entry holding its `subject` and `boundAttribute`; anything else is left as it is.
        const listed = (op as { elementIds?: string[] }).elementIds;
        const pool = listed ? listed.map((id) => candidate.get(id)).filter((e): e is Entry => !!e) : [...candidate.values()];
        const missing = (listed ?? []).find((m) => candidate.get(m)?.json.kind !== "process");
        if (missing !== undefined) {
          fail(
            this.invalid(missing, [
              {
                rule: "MQ9019",
                severity: "error",
                message: candidate.has(missing) ? `${missing} is not a process.` : `No process ${missing}.`,
                elementId: missing,
                filePath: null,
                jsonPointer: "",
                line: null,
                column: null,
              },
            ]),
          );
          continue;
        }
        for (const existing of pool) {
          const json = existing.json as Json;
          if (json.kind !== "process" || Array.isArray(json.subjects) || typeof json.subject !== "string") continue;
          const entry = this.entryFor(subjectsFormOf(json, this.options.newId()), existing);
          candidate.set(entry.id, entry);
          items.push({ outcome: "saved", id: entry.id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
        }
        continue;
      }
      if (op.op === "sync-codes") {
        // Lifecycle-design.md decision 19: the plan's codes and binding written to the process, in the form the file has.
        const { entity, attribute, stateCodes, stereotype } = op as { entity?: string; attribute?: string; stateCodes?: Json; stereotype?: string };
        const existing = candidate.get(op.id ?? "");
        if (!existing || existing.json.kind !== "process") {
          fail(this.notFound(op.id ?? ""));
          continue;
        }
        const outcome = syncCodesOf({ entries: candidate }, existing.json, entity, attribute, stateCodes, this.options.newId, stereotype);
        if ("problem" in outcome) {
          fail(
            this.invalid(op.id ?? null, [
              {
                rule: "MQ9019",
                severity: "error",
                message: outcome.problem,
                elementId: op.id ?? null,
                filePath: null,
                jsonPointer: "",
                line: null,
                column: null,
              },
            ]),
          );
          continue;
        }
        const entry = this.entryFor(outcome.next, existing);
        candidate.set(entry.id, entry);
        items.push({ outcome: "saved", id: entry.id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
        continue;
      }
      if (op.op === "sync-enum") {
        const { entity, stereotype } = op as { entity?: string; stereotype?: string };
        const changed = syncEnumDocs(candidate, op.id ?? "", entity, stereotype, this.options.newId);
        if (typeof changed === "string") {
          fail(
            this.invalid(op.id ?? null, [
              { rule: "MQ9019", severity: "error", message: changed, elementId: op.id ?? null, filePath: null, jsonPointer: "", line: null, column: null },
            ]),
          );
          continue;
        }
        for (const json of changed) {
          const entry = this.entryFor(json, candidate.get(String(json.id)));
          candidate.set(entry.id, entry);
          items.push({ outcome: "saved", id: entry.id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
        }
        continue;
      }
      if (op.op === "set-initial" || op.op === "set-lifecycle") {
        // The process quick fixes (phase-3-design.md 3): expanded into updates of the documents they change.
        const target = (op as { target?: string }).target;
        const changed =
          op.op === "set-initial" ? setInitialDocs(candidate, op.id ?? "", target) : setLifecycleDocs(candidate, op.id ?? "", target, this.options.newId);
        if (typeof changed === "string") {
          fail(
            this.invalid(op.id ?? null, [
              { rule: "MQ9019", severity: "error", message: changed, elementId: op.id ?? null, filePath: null, jsonPointer: "", line: null, column: null },
            ]),
          );
          continue;
        }
        for (const json of changed) {
          const id = String(json.id);
          const entry = this.entryFor(json, candidate.get(id));
          candidate.set(id, entry);
          items.push({ outcome: "saved", id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
        }
        continue;
      }
      if (op.op === "create") {
        const json = clone(op.element!);
        if (typeof json.id !== "string") json.id = this.options.newId();
        const id = String(json.id);
        if (candidate.has(id)) {
          fail(
            this.invalid(id, [
              {
                rule: "MQ1004",
                severity: "error",
                message: `The id ${id} is already used.`,
                elementId: id,
                filePath: null,
                jsonPointer: "/id",
                line: null,
                column: null,
              },
            ]),
          );
          continue;
        }
        const entry = this.entryFor(json);
        const schema = this.schemaCheck(id, entry.json, entry.path);
        if (schema.length) {
          fail(this.invalid(id, schema));
          continue;
        }
        candidate.set(id, entry);
        items.push({ outcome: "saved", id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
      } else if (op.op === "update") {
        const id = op.id!;
        const existing = candidate.get(id);
        if (!existing) {
          fail(this.notFound(id));
          continue;
        }
        if (normalizeHash(op.expectedHash!) !== existing.hash) {
          fail({ outcome: "conflict", id, hash: existing.hash, current: this.document(existing), diagnostics: [], referrers: [], changes: null });
          continue;
        }
        const json = clone(op.element!);
        if (json.id === undefined) json.id = id;
        const entry = this.entryFor(json, existing);
        const schema = this.schemaCheck(id, entry.json, entry.path);
        if (schema.length || json.id !== id) {
          fail(this.invalid(id, schema.length ? schema : []));
          continue;
        }
        const keyChanges = this.verbKeyRefusals(existing, entry, candidate.values(), batchWrites);
        if (keyChanges.length) {
          fail(this.invalid(id, keyChanges));
          continue;
        }
        candidate.set(id, entry);
        items.push({ outcome: "saved", id, hash: entry.hash, current: null, diagnostics: [], referrers: [], changes: null });
      } else {
        const id = op.id!;
        const existing = candidate.get(id);
        if (!existing) {
          fail(this.notFound(id));
          continue;
        }
        if (normalizeHash(op.expectedHash!) !== existing.hash) {
          fail({ outcome: "conflict", id, hash: existing.hash, current: this.document(existing), diagnostics: [], referrers: [], changes: null });
          continue;
        }
        if (op.resolution && op.resolution !== "refuse") {
          // A delete that resolves references: its cascade runs on the batch's candidate so far, all or nothing with the rest.
          if (!candidate.has(id)) continue;
          const { plan, deleted, edited } = planDelete(candidate, [id], op.resolution, deleting);
          if (plan.refused.length) {
            fail(this.invalid(id, this.refusals(plan)));
            continue;
          }
          for (const gone of deleted) candidate.delete(gone);
          for (const [refId, json] of edited) candidate.set(refId, this.entryFor(json, candidate.get(refId)));
          items.push({ outcome: "saved", id, hash: null, current: null, diagnostics: [], referrers: [], changes: null });
          continue;
        }
        const found = this.referrers(existing, candidate.values(), deleting);
        if (found.length) {
          fail({
            outcome: "referenced",
            id,
            hash: null,
            current: null,
            diagnostics: [],
            referrers: found.map(({ entry, ref }) => ({
              fromElementId: entry.id,
              fromId: ref.fromId,
              jsonPointer: ref.pointer,
              field: ref.field,
              toId: ref.toId,
            })),
            changes: null,
          });
          continue;
        }
        candidate.delete(id);
        items.push({ outcome: "saved", id, hash: null, current: null, diagnostics: [], referrers: [], changes: null });
      }
    }
    if (!failure) {
      const touched = items.map((i) => i.id!).filter((id) => candidate.has(id));
      const checked = this.check(candidate, touched).introduced;
      // As the engine: the documents the operations name, and those that share a name scope with one (a duplicate name is
      // reported on the file that sorts later).
      const scopes = new Set(touched.map((id) => nameScope(candidate.get(id)!.json)).filter((scope) => scope !== null));
      const peers = [...candidate.values()].filter((e) => scopes.has(nameScope(e.json) ?? "")).map((e) => e.id);
      const restored = [...new Set([...touched, ...peers])];
      const written = new Set(restored.flatMap((id) => [id, ...subElementIds(candidate.get(id)!.json)]));
      const paths = new Set(restored.map((id) => candidate.get(id)!.path));
      const introduced = restore ? checked.filter((d) => !(d.elementId ? written.has(d.elementId) : !!d.filePath && paths.has(d.filePath))) : checked;
      if (introduced.length) {
        failure = "invalid";
        for (let i = 0; i < items.length; i++) {
          // A finding about a `subjects` entry names the entry, so it belongs to the process that holds it.
          const mine = introduced.filter(
            (d) => d.elementId === items[i].id || ((candidate.get(items[i].id!)?.json.subjects as Json[] | undefined) ?? []).some((e) => e.id === d.elementId),
          );
          if (mine.length) items[i] = this.invalid(items[i].id, mine);
        }
        if (!items.some((i) => i.outcome === "invalid")) items[0] = this.invalid(items[0].id, introduced);
      }
    }
    const outcome = failure as SaveResult["outcome"] | null;
    // A preview answers with the status its outcome gives, as an apply and the rows import's dry run do.
    const status = !outcome ? 200 : outcome === "not-found" ? 404 : outcome === "invalid" ? 422 : 409;
    if (dryRun) return { status, body: this.previewOf(candidate, items, outcome ?? "saved") as never };
    if (outcome) {
      const body: BatchResult = {
        outcome,
        items: items.map((i) => (i.outcome === "saved" ? { ...i, hash: null, current: null } : i)),
        changes: null,
      };
      return { status, body };
    }
    const changes = this.commit(candidate);
    const results = items.map((item) => {
      const entry = item.id ? this.entries.get(item.id) : undefined;
      return entry ? { ...item, hash: entry.hash, current: this.document(entry) } : item;
    });
    return { status: 200, body: { outcome: "saved", items: results, changes } };
  }

  /** GET /api/model/tags/usage (ModelStore.GetTagUsageAsync). */
  tagUsage(packageId: string | null) {
    return tagUsage([...this.entries.values()], packageId);
  }

  /** GET /api/model/databases/{id}/materialize (erratum E43). */
  materializeStatus(databaseId: string) {
    const settings = this.projectSettings();
    return materializeStatus(
      { docs: this.docs(), conventions: settings.conventions as Json, databaseConventions: settings.databases as Record<string, Json> },
      databaseId,
    );
  }

  /**
   * POST /api/model/databases/{id}/materialize/preview (ModelStore.PlanMaterializeAsync): the plan of materialize-tables,
   * materialize-entities or materialize-attributes, the result validated, nothing written (new ids are drawn for the preview only). The entity side's
   * Create tables and New entities from tables and the database side's Store as table files all read it.
   */
  previewMaterialize(databaseId: string, request: MaterializeRequest) {
    const settings = this.projectSettings();
    const { plan, writes } = planMaterialize(
      {
        docs: this.docs(),
        conventions: settings.conventions as Json,
        databaseConventions: settings.databases as Record<string, Json>,
        newId: this.options.newId,
        pathOf: (id) => this.entries.get(id)?.path ?? null,
      },
      databaseId,
      request,
    );
    if (!plan.valid) return plan;
    // What the change would break: the errors it introduces make the plan invalid, as the engine's preview says.
    const candidate = new Map(this.entries);
    for (const json of [...writes.creates, ...writes.updates]) candidate.set(String(json.id), this.entryFor(json, candidate.get(String(json.id))));
    for (const id of writes.deletes) candidate.delete(id);
    const { introduced } = this.check(
      candidate,
      [...writes.creates, ...writes.updates].map((d) => String(d.id)),
    );
    return introduced.length ? { ...plan, valid: false, diagnostics: [...plan.diagnostics, ...introduced] } : plan;
  }

  /** A change made outside the editor (another window, the disk, the CLI): no hash check, source disk. */
  externalEdit(id: string, mutate: (json: Json) => void): ChangeSet {
    const existing = this.entries.get(id);
    if (!existing) return emptyChangeSet("disk");
    const json = clone(existing.json);
    mutate(json);
    const candidate = new Map(this.entries);
    candidate.set(id, this.entryFor(json, existing));
    return this.commit(candidate, "disk");
  }

  // ---------------------------------------------------------------- project and settings

  projectSettings(): ProjectSettings {
    return projectSettings(this.settingsJson);
  }

  settingsDocument(): SettingsDocument {
    return {
      settings: this.projectSettings(),
      path: `${PREFIX}maquettiste.json`,
      hash: this.settingsHash,
      json: clone(this.settingsJson) as SettingsDocument["json"],
    };
  }

  /** Icons stored by POST /api/project/branding/icon, by model-relative path (the file under .maquettiste/branding/). */
  readonly brandingIcons = new Map<string, { contentType: "image/svg+xml" | "image/png"; data: string; hash: string }>();

  /** The icon settings `branding.icon` names, when it was stored. */
  brandingIcon(): { contentType: "image/svg+xml" | "image/png"; data: string; hash: string } | null {
    const icon = this.projectSettings().branding?.icon;
    return (icon && this.brandingIcons.get(icon)) || null;
  }

  /** MQ8001 and MQ8002 as the engine reports them on a settings save. */
  private brandingDiagnostics(json: Json): SettingsSaveResult["diagnostics"] {
    const branding = projectSettings(json).branding;
    const out: SettingsSaveResult["diagnostics"] = [];
    const at = (rule: string, message: string, jsonPointer: string) =>
      out.push({ rule, severity: "error", message, elementId: null, filePath: `${PREFIX}maquettiste.json`, jsonPointer, line: null, column: null });
    for (const theme of ["light", "dark"] as const) {
      const color = branding?.colors[theme];
      if (color && !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color))
        at("MQ8001", `The ${theme} primary color '${color}' is not a hex color (#rrggbb or #rgb).`, `/branding/colors/${theme}`);
    }
    const icon = branding?.icon;
    if (icon && !this.brandingIcons.has(icon)) at("MQ8002", `The icon file ${icon} does not exist in the model folder.`, "/branding/icon");
    return out;
  }

  saveSettings(json: Json, expectedHash: string): { status: number; body: SettingsSaveResult } {
    // outputs.allow[].commit (ignored since 0.5.5, MQ1010) is dropped from what is saved, as the engine's settings save does.
    if (json && typeof json === "object" && !Array.isArray(json)) {
      json = clone(json);
      stripRetiredCommit(json);
    }
    if (normalizeHash(expectedHash) !== this.settingsHash)
      return { status: 409, body: { outcome: "conflict", hash: this.settingsHash, current: this.settingsDocument(), diagnostics: [] } };
    const validate = schemaValidator("maquettiste");
    if (!validate(json))
      return {
        status: 422,
        body: {
          outcome: "invalid",
          hash: null,
          current: null,
          diagnostics: describeErrors(validate.errors).map((message, i) => ({
            rule: "MQ1002",
            severity: "error" as const,
            message,
            elementId: null,
            filePath: `${PREFIX}maquettiste.json`,
            jsonPointer: validate.errors?.[i]?.instancePath ?? "",
            line: null,
            column: null,
          })),
        },
      };
    const branding = this.brandingDiagnostics(json);
    if (branding.length) return { status: 422, body: { outcome: "invalid", hash: null, current: null, diagnostics: branding } };
    if (jsonEqual(json, this.settingsJson))
      return { status: 200, body: { outcome: "saved", hash: this.settingsHash, current: this.settingsDocument(), diagnostics: [] } };
    this.settingsJson = clone(json);
    this.settingsHash = sha256Hex(serialize(this.settingsJson));
    this.nonCanonical.delete(`${PREFIX}maquettiste.json`);
    this.changedPaths.add(`${PREFIX}maquettiste.json`);
    this.version++;
    this.options.onSettingsChanged?.(this.settingsHash);
    return { status: 200, body: { outcome: "saved", hash: this.settingsHash, current: this.settingsDocument(), diagnostics: [] } };
  }

  project(): ProjectInfo {
    const settings = this.projectSettings();
    return {
      name: settings.name ?? "project",
      projectKey: "0123456789abcdef",
      formatVersion: settings.formatVersion,
      engineVersion: "1.0.0",
      // The release and the workspace the top bar shows under the project name (MAQUETTISTE_WORKSPACE=billing).
      productVersion: "0.5.3",
      build: "0.5.3-mock",
      workspace: "billing",
      branch: "main",
      worktree: null,
      repository: null,
      mode: "local",
      settings,
      settingsHash: this.settingsHash,
      databases: this.index().filter((s) => s.kind === "database"),
      packs: clone(this.packs),
      packDiagnostics: [],
      extensions: clone(this.extensions),
      git: { branch: "main", head: "0000000", changedModelFiles: this.changedPaths.size },
      iconHash: this.brandingIcon()?.hash ?? null,
    };
  }

  docs(): Map<string, Json> {
    return new Map([...this.entries.values()].map((e) => [e.id, e.json]));
  }
}

export function normalizeHash(value: string): string {
  return value.replace(/^W\//, "").replace(/"/g, "").trim();
}

export function summary(e: Entry): ElementSummary {
  const json = e.json;
  return {
    id: e.id,
    kind: json.kind as ElementKind,
    name: typeof json.name === "string" ? json.name : "",
    // A package's index row holds its parent (the engine's ModelIndexer.PackageOf).
    package: typeof (json.kind === "package" ? json.parent : json.package) === "string" ? String(json.kind === "package" ? json.parent : json.package) : null,
    tags: (json.tags as string[] | undefined) ?? [],
    category: typeof json.category === "string" ? json.category : null,
    stereotypes: (json.stereotypes as string[] | undefined) ?? [],
    hash: e.hash,
    path: e.path,
    ...e5(json),
  };
}

/** The index format hashed into the index tag; the engine's ModelReads.IndexFormat. */
export const INDEX_FORMAT = "maquettiste-index/e15";

/** The E5 members of an index row, present only for the kinds that carry them (as the engine writes them). */
function e5(json: Json): Partial<ElementSummary> {
  const out: Partial<ElementSummary> = {};
  if (typeof json.displayName === "string") out.displayName = json.displayName;
  const kind = json.kind;
  if (DATABASE_MEMBER_KINDS.has(String(kind)) && typeof json.database === "string") out.database = json.database;
  if (kind === "entity" && typeof json.base === "string") out.base = json.base;
  // Per binding in file order, the table its writes go to, else its source, distinct (the engine's ElementSummary.BoundTo).
  if (kind === "entity" && Array.isArray(json.bindings) && json.bindings.length) {
    const ids: string[] = [];
    for (const b of json.bindings as Json[]) {
      const write = b.write as Json | undefined;
      const id = write && write.none !== true && typeof write.table === "string" ? write.table : b.source;
      if (typeof id === "string" && !ids.includes(id)) ids.push(id);
    }
    if (ids.length) out.boundTo = ids;
  }
  if (kind === "seed") {
    if (typeof json.target === "string") out.target = json.target;
    out.rowCount = Array.isArray(json.rows) ? json.rows.length : 0;
  }
  if (kind === "reference-type") out.fieldCount = Array.isArray(json.attributes) ? json.attributes.length : 0;
  if (kind === "diagram") out.memberCount = Array.isArray(json.members) ? json.members.length : 0;
  // A process diagram names its process (the engine's index row since maquettiste-index/e9).
  if (kind === "diagram" && typeof json.process === "string") out.process = json.process;
  // Phase 3 (phase-3-design.md 2.1): a process's use, subject and state count; an actor's type; a scenario's process and steps.
  if (kind === "process") {
    out.use = json.use === "lifecycle" || json.use === "library" ? json.use : "orchestration";
    // One subject, in either form, is `subject`; two or more are `subjects` (lifecycle-design.md decision 23).
    // A stereotype entry is no entity: `subject` is left out whenever one exists, and `subjects` lists the entity entries (when there is one or more).
    const subjects = subjectsOf(json);
    const entities = subjects.flatMap((s) => s.entity ?? []);
    const hasStereotype = subjects.some((s) => s.stereotype !== undefined);
    if (hasStereotype) {
      if (entities.length) out.subjects = entities;
    } else if (subjects.length === 1 && entities.length === 1) out.subject = entities[0];
    else if (entities.length > 1) out.subjects = entities;
    const count = (states: unknown): number => (Array.isArray(states) ? (states as Json[]).reduce((n, s) => n + 1 + count(s.states), 0) : 0);
    out.stateCount = count(json.states);
    // The distinct verbs its events and transitions name, only when there are some (maquettiste-index/e12).
    const verbs = processVerbs(json);
    if (verbs.length) out.verbs = verbs;
    // The entries of its rights, inline and uses, only when above zero (maquettiste-index/e13).
    if (Array.isArray(json.rights) && json.rights.length) out.rights = json.rights.length;
    // The count of its trigger points, only when above zero (trigger-points-design.md section 9); its verbs list theirs too.
    if (Array.isArray(json.triggerPoints) && json.triggerPoints.length) (out as Record<string, unknown>).triggerPoints = json.triggerPoints.length;
    // The gates with stages (approvals), inline or in a library, and their named signatures, each only when above zero (signoff-design.md section 9).
    const gates = [
      ...(Array.isArray(json.transitions) ? (json.transitions as Json[]).flatMap((t) => (t.gate ? [t.gate as Json] : [])) : []),
      ...(Array.isArray(json.gates) ? (json.gates as Json[]) : []),
    ].filter((g) => Array.isArray(g.stages) && g.stages.length);
    if (gates.length) {
      out.approvals = gates.length;
      out.signatures = gates.reduce((n, g) => n + (g.stages as Json[]).reduce((m, st) => m + (Array.isArray(st.signatures) ? st.signatures.length : 0), 0), 0);
    }
  }
  // A named right's access and the verbs it names (maquettiste-index/e13).
  if (kind === "right") {
    out.access = json.access === "allow" ? "allow" : "deny";
    const verbs = processVerbs(json);
    if (verbs.length) out.verbs = verbs;
  }
  // A named trigger point's type, verbs and subjects (trigger-points-design.md section 9): `subjects` lists the entity subjects and
  // `subjectStereotypes` the stereotypes' ids, each only when there is one.
  if (kind === "trigger-point") {
    out.type = json.type === "action" || json.type === "replace" ? json.type : "check";
    const verbs = processVerbs(json);
    if (verbs.length) out.verbs = verbs;
    const subjects = Array.isArray(json.subjects) ? (json.subjects as Json[]) : [];
    const entities = subjects.flatMap((s) => (typeof s.entity === "string" ? [s.entity] : []));
    if (entities.length) out.subjects = entities;
  }
  if (kind === "actor" && typeof json.type === "string" && (ACTOR_TYPES as readonly string[]).includes(json.type)) {
    out.actorType = json.type as (typeof ACTOR_TYPES)[number];
    // memberOf only when non-empty, in file order, as the engine's index row has it.
    const memberOf = Array.isArray(json.memberOf) ? json.memberOf.filter((m): m is string => typeof m === "string") : [];
    if (memberOf.length) out.memberOf = memberOf;
    // A relative actor's form, in the order owner, path, members-of; none when the file gives no form (MQ9603).
    if (json.relative !== undefined) out.relative = relativeForms(json.relative as RelativeDoc)[0] ?? "none";
  }
  if (kind === "scenario") {
    if (typeof json.process === "string") out.process = json.process;
    out.stepCount = Array.isArray(json.steps) ? json.steps.length : 0;
    // The participant count only when above zero, so rows of scenarios without participants do not change.
    if (Array.isArray(json.participants) && json.participants.length) out.participants = json.participants.length;
  }
  // Section 4.1 (maquettiste-index/e10): an operation's subject and effect.
  if (kind === "operation") {
    if (typeof json.subject === "string") out.subject = json.subject;
    out.effect = json.effect === "change" ? "change" : "read";
    if (typeof json.verb === "string") out.verb = json.verb;
  }
  // Section 4.2 (maquettiste-index/e11): a custom element's type. The mock reads no custom kind files, so it counts no members.
  if (kind === "custom" && typeof json.type === "string") out.type = json.type;
  if (kind === "relation" && Array.isArray(json.ends)) out.ends = (json.ends as Json[]).map((end) => endSummaryOf(end));
  return out;
}

export function report(diagnostics: Diagnostic[]): ValidationReport {
  const errors = diagnostics.filter((d) => d.severity === "error").length;
  const warnings = diagnostics.filter((d) => d.severity === "warning").length;
  const infos = diagnostics.filter((d) => d.severity === "info").length;
  return { diagnostics, errors, warnings, infos, truncated: false, hasErrors: errors > 0, suppressed: [] };
}

/** As the engine does, a `subjects` list that a delete empties goes (lifecycle-design.md decision 5). */
function dropEmptySubjects(docs: Iterable<Json>): void {
  for (const json of docs) if (Array.isArray(json.subjects) && json.subjects.length === 0) delete json.subjects;
}

function removeAt(json: Json, pointer: string, isItem: boolean): void {
  const parts = pointer.split("/").slice(1);
  const last = parts.pop()!;
  let parent: unknown = json;
  for (const p of parts) parent = (parent as Record<string, unknown>)[p];
  if (Array.isArray(parent) && isItem) parent.splice(Number(last), 1);
  else if (parent && typeof parent === "object") delete (parent as Record<string, unknown>)[last];
}

const CONVENTION_KEYS = [
  "tableCase",
  "pluralTables",
  "columnCase",
  "tableName",
  "keyColumn",
  "foreignKeyColumn",
  "junctionTable",
  "childTable",
  "valueObjectColumn",
  "orderColumn",
  "discriminatorColumn",
  "primaryKeyName",
  "foreignKeyName",
  "uniqueName",
  "indexName",
  "checkName",
  "sequenceName",
  "defaultStringLength",
  "decimalPrecision",
  "decimalScale",
  "datetimePrecision",
  "enumStorage",
  "valueObjectStorage",
  "valueObjectCollectionStorage",
  "relationsWithAttributes",
  "inheritance",
  "comments",
] as const;

export function conventionsRecord(json: Json | undefined): ProjectSettings["conventions"] {
  const out: Record<string, unknown> = {};
  for (const key of CONVENTION_KEYS) out[key] = json?.[key] ?? null;
  return out as ProjectSettings["conventions"];
}

export function projectSettings(json: Json): ProjectSettings {
  const outputs = (json.outputs as Json | undefined) ?? {};
  const inflection = (json.inflection as Json | undefined) ?? {};
  const limits = (json.limits as Json | undefined) ?? {};
  const packs = (json.packs as Record<string, Json> | undefined) ?? {};
  const databases = (json.databases as Record<string, Json> | undefined) ?? {};
  return {
    $schema: (json.$schema as string | undefined) ?? null,
    formatVersion: (json.formatVersion as number | undefined) ?? 1,
    name: (json.name as string | undefined) ?? null,
    properties: { ...((json.properties as Record<string, string> | undefined) ?? {}) },
    outputs: {
      allow: ((outputs.allow as Json[] | undefined) ?? []).map((a) => ({ path: String(a.path), commit: a.commit === true })),
      deny: (outputs.deny as string[] | undefined) ?? [],
    },
    handEdits: ((json.handEdits as string | undefined) ?? "fail") as ProjectSettings["handEdits"],
    formatters: ((json.formatters as Json[] | undefined) ?? []).map((f) => ({
      name: String(f.name),
      extensions: (f.extensions as string[]) ?? [],
      command: String(f.command),
      args: (f.args as string[] | undefined) ?? [],
      version: String(f.version),
      versionArgs: (f.versionArgs as string[] | undefined) ?? ["--version"],
      timeoutSeconds: (f.timeoutSeconds as number | undefined) ?? 30,
    })),
    conventions: conventionsRecord(json.conventions as Json | undefined),
    databases: Object.fromEntries(Object.entries(databases).map(([k, v]) => [k, conventionsRecord(v)])),
    typeMaps: (json.typeMaps as ProjectSettings["typeMaps"] | undefined) ?? {},
    inflection: {
      plurals: (inflection.plurals as Record<string, string> | undefined) ?? {},
      uncountable: (inflection.uncountable as string[] | undefined) ?? [],
    },
    packs: Object.fromEntries(
      Object.entries(packs)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [
          k,
          {
            enabled: v.enabled !== false,
            output: (v.output as string | undefined) ?? "",
            parameters: (v.parameters as Json | undefined) ?? {},
            handEdits: (v.handEdits as ProjectSettings["handEdits"] | undefined) ?? null,
          },
        ]),
    ),
    validation: { rules: ((json.validation as Json | undefined)?.rules as Record<string, string> | undefined) ?? {} },
    limits: {
      scriptTimeoutMs: (limits.scriptTimeoutMs as number | undefined) ?? 2000,
      scriptStatements: (limits.scriptStatements as number | undefined) ?? 5000000,
      scriptRecursion: (limits.scriptRecursion as number | undefined) ?? 256,
      scriptMemoryBytes: (limits.scriptMemoryBytes as number | undefined) ?? 67108864,
      templateLoopLimit: (limits.templateLoopLimit as number | undefined) ?? 1000000,
      templateRecursionLimit: (limits.templateRecursionLimit as number | undefined) ?? 64,
    },
    branding: (() => {
      const branding = (json.branding as Json | undefined) ?? {};
      const colors = (branding.colors as Json | undefined) ?? {};
      const text = (v: unknown) => (typeof v === "string" ? v : null);
      return { icon: text(branding.icon), colors: { light: text(colors.light), dark: text(colors.dark) } };
    })(),
    explorer: {
      folders: ((((json.explorer as Json | undefined) ?? {}).folders as Json[] | undefined) ?? []).map((f) => {
        const match = (f.match as Json | undefined) ?? {};
        const text = (v: unknown) => (typeof v === "string" ? v : null);
        return {
          label: String(f.label),
          icon: text(f.icon),
          kind: String(f.kind),
          match: { stereotype: text(match.stereotype), tag: text(match.tag), category: text(match.category) },
        };
      }),
    },
  };
}

export function extensionRecord(json: Json): ExtensionSchema {
  const appliesTo = (json.appliesTo as Json | undefined) ?? {};
  return {
    $schema: (json.$schema as string | undefined) ?? null,
    name: String(json.name),
    description: (json.description as string | undefined) ?? null,
    appliesTo: { kinds: (appliesTo.kinds as string[] | undefined) ?? [], stereotypes: (appliesTo.stereotypes as string[] | undefined) ?? [] },
    properties: (json.properties as Json | undefined) ?? {},
    required: (json.required as string[] | undefined) ?? [],
  };
}

export function packRecord(json: Json): PackManifest {
  return {
    $schema: (json.$schema as string | undefined) ?? null,
    name: String(json.name),
    version: String(json.version),
    engine: String(json.engine),
    parameterSchema: (json.parameterSchema as Json | undefined) ?? null,
    description: (json.description as string | undefined) ?? null,
    parameters: (json.parameters as Json | undefined) ?? {},
    scripts: (json.scripts as string[] | undefined) ?? [],
    usesSchemaDiff: json.usesSchemaDiff === true,
    uses: ((json.uses as Json[] | undefined) ?? []).map((u) => ({ pack: String(u.pack), version: String(u.version) })),
    units: ((json.units as Json[] | undefined) ?? []).map((u) => ({
      id: String(u.id),
      template: typeof u.template === "string" ? u.template : null,
      for: String(u.for),
      where: (u.where as Json | undefined) ?? null,
      output: (u.output as string | undefined) ?? null,
      mode: ((u.mode as string | undefined) ?? "overwrite") as PackManifest["units"][number]["mode"],
      sources: (u.sources as string[] | undefined) ?? [],
      tokens: (u.tokens as Record<string, string> | undefined) ?? {},
      blockComment: (u.blockComment as string | undefined) ?? "#",
      blockCommentEnd: (u.blockCommentEnd as string | undefined) ?? null,
      createFile: u.createFile === true,
      formatter: (u.formatter as string | undefined) ?? null,
      delimiters: (u.delimiters as { open: string; close: string } | undefined) ?? null,
      companion: (u.companion as { template: string; output: string } | undefined) ?? null,
      transforms: (u.transforms as string[] | undefined) ?? [],
      exports: (u.exports as Record<string, string | { each: string; value: string }> | undefined) ?? {},
    })),
  };
}

/** `set-initial`: the process or the compound state `id` (a state of some process) starts in its direct child `target`. */
function setInitialDocs(entries: Map<string, { json: unknown }>, id: string, target: string | undefined): Json[] | string {
  const own = entries.get(id)?.json as Json | undefined;
  const find = (states: Json[] | undefined): Json | null => {
    for (const state of states ?? []) {
      if (state.id === id) return state;
      const inner = find(state.states as Json[] | undefined);
      if (inner) return inner;
    }
    return null;
  };
  for (const entry of entries.values()) {
    const json = entry.json as Json;
    if (json.kind !== "process" || (own && json.id !== id)) continue;
    const next = clone(json);
    const node = own ? next : find(next.states as Json[] | undefined);
    if (!node) continue;
    if (!((node.states as Json[] | undefined) ?? []).some((s) => s.id === target)) return `${String(target)} is not a direct child of ${id}.`;
    node.initial = target;
    return [next];
  }
  return `No process or compound state ${id}.`;
}

/** The process in the `subjects` form: one entry (the given id) holding its `subject` and `boundAttribute`. */
function subjectsFormOf(json: Json, entryId: string): Json {
  const out: Json = {};
  const entry: Json = { id: entryId, entity: json.subject, ...(typeof json.boundAttribute === "string" ? { boundAttribute: json.boundAttribute } : {}) };
  let placed = false;
  for (const [key, value] of Object.entries(json)) {
    if (key === "subject" || key === "boundAttribute") continue;
    if (!placed && ["context", "events", "guards", "actions", "states"].includes(key)) {
      out.subjects = [entry];
      placed = true;
    }
    out[key] = value;
    if (!placed && key === "use") {
      out.subjects = [entry];
      placed = true;
    }
  }
  if (!placed) out.subjects = [entry];
  return out;
}

const modelEntries = (entries: Map<string, { json: unknown }>): ModelEntry[] => [...entries].map(([id, e]) => ({ id, path: id, json: e.json as Json }));

/**
 * `sync-enum` (phase-3-design.md 4.4; stereotype-sets-design.md decision 10): the bound enum's members become the bound states, in
 * document order, keeping what kept members have. `entity` or `stereotype` picks the entry, else the lifecycle's one enum binding.
 */
function syncEnumDocs(
  entries: Map<string, { json: unknown }>,
  id: string,
  entity: string | undefined,
  stereotype: string | undefined,
  newId: () => string,
): Json[] | string {
  const get = (key: unknown) => (typeof key === "string" ? (entries.get(key)?.json as Json | undefined) : undefined);
  const process = get(id);
  if (process?.kind !== "process" || process.use !== "lifecycle") return `Process ${id} is not a lifecycle bound to an enum attribute.`;
  const docs = [...entries.values()].map((e) => e.json as Json);
  const byKey = (key: string) => docs.find((d) => d.kind === "stereotype" && d.key === key);
  if (stereotype !== undefined && !subjectsOf(process).some((e) => e.stereotype === stereotype))
    return `Stereotype '${stereotype}' is not a subject of process '${String(process.name)}'.`;
  const drift = enumDrift(
    process,
    (key) => (entries.has(key) ? { id: key, path: key, json: entries.get(key)!.json as Json } : undefined),
    entity,
    byKey,
    stereotype,
  );
  if (!drift) return [];
  const enumDoc = clone(get(drift.enumId)!);
  const members = (enumDoc.members as Json[] | undefined) ?? [];
  enumDoc.members = drift.states.map((s) => members.find((m) => m.name === s) ?? { id: newId(), name: s });
  return [enumDoc];
}

/**
 * `set-lifecycle` (lifecycle-design.md decision 9): binds entity `id` and process `target`, and treats the entity's other
 * lifecycles as the engine does. A demoted lifecycle keeps its subjects and loses their bindings.
 */
function setLifecycleDocs(entries: Map<string, { json: unknown }>, id: string, target: string | undefined, newId: () => string): Json[] | string {
  const get = (key: unknown) => (typeof key === "string" ? (entries.get(key)?.json as Json | undefined) : undefined);
  const entity = get(id);
  if (entity?.kind !== "entity") return `No entity ${id}.`;
  const process = target ? get(target) : undefined;
  if (target && process?.kind !== "process") return `No process ${target}.`;
  const changed = new Map<string, Json>();
  const edit = (json: Json) => changed.get(String(json.id)) ?? changed.set(String(json.id), clone(json)).get(String(json.id))!;
  const orchestrate = (json: Json) => {
    const next = edit(json);
    next.use = "orchestration";
    delete next.boundAttribute;
    // Only lifecycles hold rights (MQ9901): a demoted process keeps them, as the engine does, and the finding says to remove them.
    if (Array.isArray(next.subjects)) next.subjects = (next.subjects as Json[]).map(({ boundAttribute: _unbound, ...entry }) => entry);
  };
  const oneSubjectForm = (json: Json) => !Array.isArray(json.subjects) && typeof json.subject === "string";
  const previous = get(entity.lifecycle);
  if (previous && previous.id !== target && oneSubjectForm(previous)) orchestrate(previous);
  if (process) {
    const next = edit(process);
    next.use = "lifecycle";
    if (Array.isArray(next.subjects)) {
      // An entry covers its entity and the entities derived from it, so a listed base is enough (decision 5).
      const chain = new Set<unknown>([id]);
      for (let base = entity.base; typeof base === "string" && !chain.has(base); base = get(base)?.base) chain.add(base);
      // A stereotype entry that covers the entity counts as listing it (stereotype-sets-design.md decision 9).
      const covered = (next.subjects as Json[]).some((e) => typeof e.stereotype === "string") && new Coverage(modelEntries(entries)).governs(next, id);
      if (!covered && !(next.subjects as Json[]).some((e) => chain.has(e.entity))) next.subjects = [...(next.subjects as Json[]), { id: newId(), entity: id }];
    } else if (typeof next.subject === "string") {
      const partner = get(next.subject);
      if (partner && partner.id !== id && partner.lifecycle === target) delete edit(partner).lifecycle;
      if (next.subject !== id) delete next.boundAttribute;
      next.subject = id;
    } else next.subjects = [{ id: newId(), entity: id }];
    edit(entity).lifecycle = target;
  } else {
    delete edit(entity).lifecycle;
    // The one-subject lifecycles of the entity become orchestrations; it leaves the `subjects` of the others, and one left
    // with none becomes an orchestration.
    for (const other of entries.values()) {
      const json = other.json as Json;
      if (json.kind !== "process" || json.use !== "lifecycle") continue;
      if (oneSubjectForm(json) && json.subject === id) orchestrate(json);
      else if (Array.isArray(json.subjects) && (json.subjects as Json[]).some((e) => e.entity === id)) {
        const next = edit(json);
        const rest = (next.subjects as Json[]).filter((e) => e.entity !== id);
        if (rest.length) next.subjects = rest;
        else {
          delete next.subjects;
          next.use = "orchestration";
          delete next.rights;
          delete next.rightsDefault;
          delete next.triggerPoints;
        }
      }
    }
  }
  return [...changed.values()];
}
