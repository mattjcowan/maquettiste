// Editor state (PD3): everything that is not server state. Server state lives only in TanStack
// Query. A vanilla store, so the draft and undo managers can use it outside React.
import { createStore, type StoreApi } from "zustand/vanilla";
import { useStore } from "zustand";
import type { Diagnostic, ElementDocument, FileChangeKind, ModelJson, PresenceEntry } from "@/api/types";
import { local } from "@/lib/storage";
import type { ExplorerId } from "@/explorer/tree";
import { emptyHistory, travel, visit, type NavHistory } from "./history";
import { activate, activeTab, emptyEditorTabs, pinElement, type EditorTabsState } from "@/editors/tabs";
import { emptyFilter, normalizeFilter, scopeOf, type ExplorerFilter, type FilterScope } from "@/explorer/filter";
import type { CreateKind } from "@/explorer/create";
import type { DatabaseObjectKind } from "@/explorer/databaseCreate";
import { DEFAULT_LAYOUT, clearLayout, readLayout, writeLayout, type Layout, type Panel } from "./layout";
import type { TablePart } from "@/workspaces/database/tableParts";
import type { FkDraft } from "@/workspaces/database/fkEdits";
import { canEditNow, readOnlyReason } from "@/api/access";

/** find-replace, export-rows and import-rows: the Domain model explorer's whole-model actions, run from Ctrl+K. */
export type PaletteCommand = "plan" | "apply" | "new-entity" | "find-replace" | "export-rows" | "import-rows";

export type Workspace = "entities" | "reference-data" | "database" | "generate" | "settings";
export const WORKSPACES: Workspace[] = ["entities", "reference-data", "database", "generate", "settings"];
export type ThemeChoice = "system" | "light" | "dark";
export type BottomTab = "problems" | "output" | "diff" | "references";

export interface Draft {
  id: string;
  /** "element" saves with PUT /api/model/elements/{id}; "diagram" with PUT /api/diagrams/{id}. */
  channel: "element" | "diagram";
  /** The hash the next save sends in If-Match. */
  baseHash: string;
  /** The document at baseHash: what undo restores. */
  baseJson: ModelJson;
  /** What the editor shows and the next save sends. */
  json: ModelJson;
  status: "dirty" | "saving" | "invalid" | "conflict";
  diagnostics: Diagnostic[];
  /** The disk version after a 409. */
  conflict: ElementDocument | null;
  /** Hosted mode: the display name of who saved the disk version, when the server says (a conflict only). */
  savedBy?: string | null;
  /**
   * Only follow-up edits so far (the canvas placing a new card, a domain's diagram following its domain, a pan or zoom):
   * the save joins the last undo step instead of taking one of its own.
   */
  followUp?: boolean;
  /** The undo step's label for the next save (the gesture's own words); absent: "Edit <name>". */
  label?: string;
  error: string | null;
}

export interface UndoEntry {
  label: string;
  ids: string[];
  /** Documents before the change (null: the element did not exist). */
  before: (ModelJson | null)[];
  /** Documents after the change (null: the element was deleted). */
  after: (ModelJson | null)[];
  /** Hashes after the change: the expected hashes of the batch that undoes it. */
  afterHashes: (string | null)[];
}

export interface OutputEntry {
  id: number;
  time: string;
  level: "info" | "success" | "warning" | "error";
  text: string;
  jobId?: string;
}

export interface Banner {
  kind: "deployed" | "signed-out" | "realtime";
  text: string;
}

export interface DiffView {
  planId: string;
  path: string;
  /** What the plan does with the file, when the selection knows it: a file Apply leaves alone has no diff to fetch. */
  kind?: FileChangeKind;
}

/** The pack editor's tabs (generation-ui.md 3). */
export type PackPane = "units" | "parameters" | "templates" | "outputs";

export interface GenerationState {
  planJob: string | null;
  planId: string | null;
  applyJob: string | null;
  /** Packs open as centre tabs of the Generate screen, in open order. */
  packTabs: string[];
  /** The pack tab showing; null shows the Plan screen. */
  packTab: string | null;
  /** The pack editor tab per open pack, and the unit row to focus when a tree row opened it. */
  packPane: Record<string, PackPane>;
  packFocus: { pack: string; unit?: string; parameter?: string; file?: string } | null;
  /** The New pack dialog is open (explorer header, palette). */
  newPack: boolean;
  /** The Rename pack dialog is open for this pack, with the pack.json hash its editor showed (pack editor header). */
  renamePack: { pack: string; hash: string } | null;
  /** The packs ticked for the next plan; null: the enabled packs. Kept in the page state. */
  chosenPacks: string[] | null;
  /** The extension file the Extensions tab shows (an explorer row or a Problems finding picked it). */
  extensionFile: string | null;
  /** A New property schema… or New script rule… asked from the explorer, for the Extensions tab to start. */
  extensionNew: "schema" | "rule" | null;
}

/** What the sidebar shows: one explorer (explorer-redesign.md 1.0), or Generate's packs and targets. */
export type SidebarView = ExplorerId | "generate";
export const SIDEBAR_VIEWS: SidebarView[] = ["domain-model", "processes", "reference-data", "databases", "diagrams", "generate"];

/** One explorer's own view state: kept while another explorer shows (1.0), keyed by row key (4.3). */
export interface ExplorerView {
  /** Expanded row keys; mutated in place by the tree (splices), announced with `touchExplorer`. */
  expanded: Set<string>;
  filter: ExplorerFilter;
  /** The pinned filter (3.2): kept across reloads in localStorage until it is unpinned. */
  pinnedFilter: boolean;
  scroll: number;
}

export interface ExplorerSlice {
  active: SidebarView;
  /** The second explorer pinned beside the first, a per-user preference, off by default (1.0). */
  pinned: ExplorerId | null;
  followSelection: boolean;
  highlightRelated: boolean;
  /** The Reference data explorer lists its types A to Z instead of by category (RT 4.2), a per-user preference. */
  referenceFlat: boolean;
  views: Record<ExplorerId, ExplorerView>;
  /** Bumped when a view's expansion or filter changes. */
  version: number;
  /** The user's own scopes (3.2), in localStorage; the team's live in maquettiste.json `explorer.scopes`. */
  scopes: FilterScope[];
  /** Starred elements (3.3), per user, in localStorage. */
  favorites: string[];
}

/** The table the inspector shows on the Databases side, and the column picked in the grid. */
export interface InspectedTable {
  database: string;
  /** The resolved table key (a table file's id, or a synthesized key such as `<entityId>@<databaseId>`). */
  key: string;
  column: string | null;
  /** The constraint, index or primary key picked in the table editor, the explorer or the inspector (a column is `column`). */
  part?: TablePart | null;
}

export interface EditorState {
  workspace: Workspace;
  explorer: ExplorerSlice;
  selection: string[];
  /** Each sidebar view's own selection (the inspector follows the active one): the last selection made while it showed. */
  selectionBy: Partial<Record<SidebarView, string[]>>;
  /** The explorer the last selection was made in: the active one, or the pinned second explorer (1.0); null after a
   * rail switch. The inspector follows it while that explorer shows. */
  selectionFrom: SidebarView | null;
  /** Problem navigation: the element and JSON pointer to reveal in the inspector. */
  focus: { id: string; pointer: string | null } | null;
  activeDiagram: string | null;
  activeDatabase: string | null;
  /** A selected explorer row that is not an element: a synthesized table or a column (explorer-redesign.md 1.3), by
   * tree key. Its "mapped by" rows are highlighted; selecting elements clears it. */
  explorerItem: string | null;
  /** The table the Database screen shows focused (opened from the explorer or its table list), by table key. */
  databaseTable: string | null;
  /** The table the inspector shows on the Databases side (the Database screen, the Databases explorer): by its database
   * and resolved key, so a table without a file shows too, and the column picked in the column grid. Selecting
   * elements clears it. */
  inspectedTable: InspectedTable | null;
  explorerSize: number;
  inspectorSize: number;
  bottomSize: number;
  explorerCollapsed: boolean;
  inspectorCollapsed: boolean;
  bottomCollapsed: boolean;
  /** Panels the user has not toggled yet (see Layout.auto): their closed state follows what they have to show. */
  autoPanels: Panel[];
  /** The first validation answer has been looked at to open Problems or leave it closed (not saved; Reset layout clears it). */
  problemsDecided: boolean;
  /** After Reset layout, the automatic inspector waits for the next selection: `selection` is the selection at the reset (what
   * every explorer has selected, the table picked and the editor shown; undefined until the next report). Not saved; null when
   * nothing waits. */
  inspectorWait: { selection?: string } | null;
  /** The editor tab strip is hidden (the editors still show; a slim strip brings it back). */
  tabsCollapsed: boolean;
  /** The top bar's secondary controls are hidden. */
  topbarCollapsed: boolean;
  /** The Database screen's tables list (with its filter) is hidden. */
  tablesCollapsed: boolean;
  /** The Database screen's DDL preview is hidden. */
  ddlCollapsed: boolean;
  /** The pack editor's panes (Templates tab: the file list and the preview; Units tab: the help) are hidden. */
  packFilesCollapsed: boolean;
  templatePreviewCollapsed: boolean;
  unitHelpCollapsed: boolean;
  packFilesSize: number;
  templatePreviewSize: number;
  unitHelpSize: number;
  /** The Database screen's tables list and DDL preview widths. */
  tablesSize: number;
  ddlSize: number;
  /** The Settings tab last shown: Settings opens on it when the address names none. */
  settingsTab: string | null;
  bottomTab: BottomTab;
  theme: ThemeChoice;
  paletteOpen: boolean;
  /** Quick open (Ctrl/Cmd+P, explorer-redesign.md 3.1): the ranked search without the commands. */
  quickOpen: boolean;
  /** The assistant drawer on the right (SPEC Section 14 "Assist", erratum E44; Ctrl+I). */
  assistantOpen: boolean;
  /** Elements opened (not merely selected) from the explorer, quick open, the palette or a go-to, most recent first (a ranking tie-breaker and the
   * explorer's Recent strip, 3.3); the first 20 are kept per user in localStorage. */
  recent: string[];
  /** A command the palette asked a workspace to run once it is showing (4.8). */
  command: { name: PaletteCommand; nonce: number } | null;
  /** The open New element dialog (explorer menus, the explorer's New button, the first-run panel, the palette): the kind
   * and the domain its picker starts on; `source` presets a relationship's first end (the entity editor's New
   * relationship…). */
  /** The New dialog's request; `source` presets a relationship's first end (the entity editor's New relationship…). */
  newElement: { kind: CreateKind; domain: string | null; source?: string } | null;
  /** The open New dialog of something in a database (New schema…, New table…, New view…, New sequence…, New routine…, New
   * database type…, New SQL object…): the database and,
   * from a schema row, the schema's name the dialog starts on. */
  newDatabaseObject: NewDatabaseObjectRequest | null;
  /** The open foreign key dialog (the diagram's drag, New foreign key in the explorer, the Foreign keys tab, Edit… on a key):
   * the database and the draft it starts from. */
  foreignKeyDialog: { database: string; draft: FkDraft } | null;
  /** A delete of a table part (a column, a key, a constraint, an index) whose plan the delete dialog shows first. */
  partDelete: { database: string; key: string; part: TablePart; nonce: number } | null;
  /** A storage action asked of the Storage dialogs (editors/storage/StorageDialogs.tsx): Auto-map, Create tables, Remove bindings,
   * New entities from tables, over entities or a domain. */
  storageRequest: (StorageRequest & { nonce: number }) | null;
  /** A reference type action the explorer's menu asked the Reference data screen to run (RT 4.2's type menu). */
  typeAction: { action: string; ids: string[]; nonce: number } | null;
  /** Back and forward through selections (explorer-redesign.md 3.3). */
  history: NavHistory;
  /** The element the References tab lists the uses of (Where used, Shift+F12; 3.3). */
  references: string | null;
  /** A request to centre the canvas on an element once it is a card there (Show on canvas, go to definition, 3.5). */
  centerRequest: { id: string; nonce: number } | null;
  /** Element editor tabs in the centre area (explorer-redesign.md 3.6). */
  editors: EditorTabsState;
  drafts: Record<string, Draft>;
  undo: UndoEntry[];
  redo: UndoEntry[];
  presence: PresenceEntry[];
  banner: Banner | null;
  notice: { id: number; text: string; level: "info" | "error" } | null;
  output: OutputEntry[];
  diff: DiffView | null;
  connection: string;
  generation: GenerationState;
}

/** A New dialog for something in a database. */
export type StorageAction = "auto-map" | "create-tables" | "remove-bindings" | "entities-from-tables";

export interface StorageRequest {
  action: StorageAction;
  /** The entities picked (a domain's entities when only the domain is given). */
  entities: string[];
  /** The domain picked, or the domain new entities go to. */
  domain: string | null;
  /** The database to start on. */
  database?: string | null;
}

export interface NewDatabaseObjectRequest {
  kind: DatabaseObjectKind;
  database: string;
  /** The schema's name the dialog starts on (a schema row's); none: the database's default schema. */
  schema?: string | null;
}

export interface EditorActions {
  setWorkspace(workspace: Workspace): void;
  setSidebar(view: SidebarView): void;
  pinExplorer(id: ExplorerId | null): void;
  setHighlightRelated(on: boolean): void;
  setReferenceFlat(on: boolean): void;
  setExplorerFilter(id: ExplorerId, filter: ExplorerFilter): void;
  /** Pins or unpins an explorer's filter (3.2). */
  pinExplorerFilter(id: ExplorerId, pinned: boolean): void;
  /** Saves the filter's chips as a personal scope under a name (replacing one of that name), or removes it (null). */
  saveScope(name: string, filter: ExplorerFilter | null): void;
  toggleFavorite(id: string): void;
  /** Announces an in-place change to a view's expansion. */
  touchExplorer(): void;
  select(ids: string[], focus?: { pointer: string | null }, explorer?: SidebarView): void;
  /** Drops ids that no longer exist from the selection and from every explorer's remembered selection (after a delete). */
  pruneSelection(exists: (id: string) => boolean): void;
  setExplorerItem(key: string | null): void;
  setDatabaseTable(key: string | null): void;
  /** Shows a table in the inspector (null: none); `item` is its explorer row key, highlighted like a selected row. */
  inspectTable(table: { database: string; key: string; column?: string | null; part?: TablePart | null } | null, item?: string | null): void;
  /** The column the inspector shows for the inspected table (the column grid's pick). */
  inspectColumn(column: string | null): void;
  /** The part the inspector shows for the inspected table (a column part sets `column`); null: the table itself. */
  inspectPart(part: TablePart | null): void;
  setActiveDiagram(id: string | null): void;
  setActiveDatabase(id: string | null): void;
  setBottomTab(tab: BottomTab): void;
  toggle(panel: Panel, collapsed?: boolean): void;
  /** Every panel open, the default sizes, no pinned second explorer; the saved layout is cleared. */
  resetLayout(): void;
  /** What the inspector has to show, as a key (a selection or an open editor; null: nothing). While it is automatic, the
   * first content opens it; after Reset layout, only once the selection differs from the one at the reset. */
  inspectorContent(content: string | null): void;
  /** The first validation answer: `found` says it has any finding. Decides once whether the automatic Problems panel opens. */
  decideProblems(found: boolean): void;
  setSettingsTab(tab: string | null): void;
  setTheme(theme: ThemeChoice): void;
  setPaletteOpen(open: boolean): void;
  setQuickOpen(open: boolean): void;
  setAssistantOpen(open: boolean): void;
  noteRecent(id: string): void;
  /** Removes elements from the Recent strip (all of them when `ids` is left out). */
  clearRecent(ids?: readonly string[]): void;
  /** Removes elements from the favorites (all of them when `ids` is left out). */
  clearFavorites(ids?: readonly string[]): void;
  /** Drops recent elements that no longer exist (after a delete). */
  pruneRecent(exists: (id: string) => boolean): void;
  requestCommand(name: PaletteCommand | null): void;
  /** Opens the New element dialog for a kind, its domain picker on `domain`; null closes it. */
  requestNew(request: { kind: CreateKind; domain: string | null; source?: string } | null): void;
  /** Opens the New dialog of a schema, table, view, sequence, routine, database type or SQL object in a database; null closes it. */
  requestNewDatabaseObject(request: NewDatabaseObjectRequest | null): void;
  /** Opens the foreign key dialog on a draft; null closes it. */
  requestForeignKeyDialog(request: { database: string; draft: FkDraft } | null): void;
  /** Asks to delete a table part: its plan first (what else goes), then the delete; null closes the plan. */
  requestPartDelete(request: { database: string; key: string; part: TablePart } | null): void;
  requestStorage(request: StorageRequest | null): void;
  requestTypeAction(request: { action: string; ids: string[] } | null): void;
  /** Moves back or forward through the selection history; returns the selection it moved to, or null. */
  travel(direction: "back" | "forward"): string[] | null;
  /** Opens the References tab on an element. */
  showReferences(id: string | null): void;
  requestCenter(id: string): void;
  updateEditors(update: (state: EditorTabsState) => EditorTabsState): void;
  setDraft(draft: Draft): void;
  patchDraft(id: string, patch: Partial<Draft>): void;
  removeDraft(id: string): void;
  pushUndo(entry: UndoEntry): void;
  setStacks(undo: UndoEntry[], redo: UndoEntry[]): void;
  setPresence(entries: PresenceEntry[]): void;
  setBanner(banner: Banner | null): void;
  notify(text: string, level?: "info" | "error"): void;
  log(level: OutputEntry["level"], text: string, jobId?: string): void;
  showDiff(diff: DiffView | null): void;
  setConnection(state: string): void;
  setGeneration(patch: Partial<GenerationState>): void;
}

export type EditorStore = StoreApi<EditorState & EditorActions>;

const UNDO_LIMIT = 200;
let outputId = 0;
let noticeId = 0;

function initialTheme(): ThemeChoice {
  const saved = local.get("mq.theme");
  return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
}

const EXPLORER_IDS: ExplorerId[] = ["domain-model", "processes", "reference-data", "databases", "diagrams"];

/** The keys of the explorer state before page state (0.2.0): read by nothing, removed on the first page-state write, so
 * one project's expansions and active explorer never open another project (pageState.ts keeps them per project). */
export const LEGACY_EXPLORER_KEYS: readonly string[] = ["mq.explorer.active", ...EXPLORER_IDS.map((id) => `mq.explorer.expanded.${id}`)];

function initialExplorer(): ExplorerSlice {
  const pinned = local.get("mq.explorer.pinned");
  const view = (id: ExplorerId): ExplorerView => {
    const pinnedFilter = local.getJson<unknown>(`mq.explorer.filter.${id}`);
    return {
      expanded: new Set<string>(),
      filter: pinnedFilter ? normalizeFilter(pinnedFilter) : emptyFilter,
      pinnedFilter: !!pinnedFilter,
      scroll: 0,
    };
  };
  const scopes = local.getJson<unknown[]>("mq.explorer.scopes");
  const favorites = local.getJson<unknown[]>("mq.favorites");
  return {
    // The active explorer and the expansions are page state (pageState.ts), restored per project before the shell draws.
    active: "domain-model",
    pinned: (EXPLORER_IDS as string[]).includes(pinned ?? "") ? (pinned as ExplorerId) : null,
    followSelection: true,
    // On by default (1.9): only an explicit "0" turns it off.
    highlightRelated: local.get("mq.explorer.highlight") !== "0",
    referenceFlat: local.get("mq.explorer.referenceFlat") === "1",
    views: {
      "domain-model": view("domain-model"),
      processes: view("processes"),
      "reference-data": view("reference-data"),
      databases: view("databases"),
      diagrams: view("diagrams"),
    },
    version: 0,
    scopes: Array.isArray(scopes)
      ? scopes.flatMap((x) => {
          const name = x && typeof x === "object" ? (x as { name?: unknown }).name : undefined;
          return typeof name === "string" && name ? [scopeOf(name, normalizeFilter(x))] : [];
        })
      : [],
    favorites: Array.isArray(favorites) ? favorites.filter((x): x is string => typeof x === "string") : [],
  };
}

/** The automatic panels without `panel`: the user (or the first thing it had to show) has settled it. */
function withoutAuto(auto: Panel[], panel: Panel): Panel[] {
  return auto.includes(panel) ? auto.filter((p) => p !== panel) : auto;
}

/** The recent list with `id` first (the same array when it already is), the first 20 kept in localStorage. */
function withRecent(recent: string[], id: string): string[] {
  if (recent[0] === id) return recent;
  const next = [id, ...recent.filter((x) => x !== id)].slice(0, 50);
  local.setJson("mq.recent", next.slice(0, 20));
  return next;
}

function initialRecent(): string[] {
  const saved = local.getJson<unknown[]>("mq.recent");
  return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === "string").slice(0, 20) : [];
}

/** True (and says so) while a snapshot is shown or a viewer is signed in (read-only): a dialog that writes does not open (snapshotScope.ts). */
function refusedAsOf(set: (patch: Partial<EditorState>) => void): boolean {
  if (canEditNow()) return false;
  set({ notice: { id: ++noticeId, text: readOnlyReason(), level: "error" } });
  return true;
}

export function createEditorStore(): EditorStore {
  const layout = readLayout();
  return createStore<EditorState & EditorActions>()((set, get) => ({
    workspace: "entities",
    explorer: initialExplorer(),
    selection: [],
    selectionBy: {},
    selectionFrom: null,
    focus: null,
    activeDiagram: null,
    activeDatabase: null,
    explorerItem: null,
    databaseTable: null,
    inspectedTable: null,
    explorerSize: layout.explorerSize,
    inspectorSize: layout.inspectorSize,
    bottomSize: layout.bottomSize,
    explorerCollapsed: layout.collapsed.explorer,
    inspectorCollapsed: layout.collapsed.inspector,
    bottomCollapsed: layout.collapsed.bottom,
    autoPanels: layout.auto,
    problemsDecided: false,
    inspectorWait: null,
    tabsCollapsed: layout.collapsed.tabs,
    topbarCollapsed: layout.collapsed.topbar,
    tablesCollapsed: layout.collapsed.tables,
    ddlCollapsed: layout.collapsed.ddl,
    packFilesCollapsed: layout.collapsed.packFiles,
    templatePreviewCollapsed: layout.collapsed.templatePreview,
    unitHelpCollapsed: layout.collapsed.unitHelp,
    packFilesSize: layout.packFilesSize,
    templatePreviewSize: layout.templatePreviewSize,
    unitHelpSize: layout.unitHelpSize,
    tablesSize: layout.tablesSize,
    ddlSize: layout.ddlSize,
    settingsTab: null,
    bottomTab: "problems",
    theme: initialTheme(),
    paletteOpen: false,
    quickOpen: false,
    assistantOpen: false,
    recent: initialRecent(),
    command: null,
    newElement: null,
    newDatabaseObject: null,
    foreignKeyDialog: null,
    partDelete: null,
    storageRequest: null,
    typeAction: null,
    history: emptyHistory,
    references: null,
    centerRequest: null,
    editors: emptyEditorTabs(),
    drafts: {},
    undo: [],
    redo: [],
    presence: [],
    banner: null,
    notice: null,
    output: [],
    diff: null,
    connection: "disconnected",
    generation: {
      planJob: null,
      planId: null,
      applyJob: null,
      packTabs: [],
      packTab: null,
      packPane: {},
      packFocus: null,
      newPack: false,
      renamePack: null,
      chosenPacks: null,
      extensionFile: null,
      extensionNew: null,
    },

    // Another screen shows in the centre area: the editor tabs stay open behind it.
    setWorkspace: (workspace) => set((s) => ({ workspace, editors: s.workspace === workspace ? s.editors : activate(s.editors, null) })),
    setSidebar: (active) => {
      const pinned = get().explorer.pinned === active ? null : get().explorer.pinned;
      set({ explorer: { ...get().explorer, active, pinned }, selectionFrom: null });
    },
    pinExplorer: (pinned) => {
      local.set("mq.explorer.pinned", pinned ?? "");
      set({ explorer: { ...get().explorer, pinned } });
    },
    setHighlightRelated: (on) => {
      local.set("mq.explorer.highlight", on ? "1" : "0");
      set({ explorer: { ...get().explorer, highlightRelated: on } });
    },
    setReferenceFlat: (on) => {
      local.set("mq.explorer.referenceFlat", on ? "1" : "0");
      set({ explorer: { ...get().explorer, referenceFlat: on } });
    },
    setExplorerFilter: (id, filter) => {
      const e = get().explorer;
      if (e.views[id].pinnedFilter) local.setJson(`mq.explorer.filter.${id}`, filter);
      set({ explorer: { ...e, views: { ...e.views, [id]: { ...e.views[id], filter } }, version: e.version + 1 } });
    },
    pinExplorerFilter: (id, pinned) => {
      const e = get().explorer;
      if (pinned) local.setJson(`mq.explorer.filter.${id}`, e.views[id].filter);
      else local.remove(`mq.explorer.filter.${id}`);
      set({ explorer: { ...e, views: { ...e.views, [id]: { ...e.views[id], pinnedFilter: pinned } }, version: e.version + 1 } });
    },
    saveScope: (name, filter) => {
      const e = get().explorer;
      const rest = e.scopes.filter((s) => s.name !== name);
      const scopes = filter ? [...rest, scopeOf(name, filter)].sort((a, b) => a.name.localeCompare(b.name)) : rest;
      local.setJson("mq.explorer.scopes", scopes);
      set({ explorer: { ...e, scopes } });
    },
    toggleFavorite: (id) => {
      const e = get().explorer;
      const favorites = e.favorites.includes(id) ? e.favorites.filter((x) => x !== id) : [...e.favorites, id];
      local.setJson("mq.favorites", favorites);
      set({ explorer: { ...e, favorites } });
    },
    touchExplorer: () => set({ explorer: { ...get().explorer, version: get().explorer.version + 1 } }),
    select: (ids, focus, explorer) => {
      // A selection is not an open: the Recent strip (3.3) changes only when an element is opened, so a click on a
      // tree row never grows the strip and shifts the tree under the pointer between the two clicks of a double click.
      set({
        selection: ids,
        selectionBy: { ...get().selectionBy, [explorer ?? get().explorer.active]: ids },
        selectionFrom: explorer ?? get().explorer.active,
        explorerItem: null,
        inspectedTable: null,
        focus: ids.length === 1 && focus ? { id: ids[0], pointer: focus.pointer } : null,
        history: visit(get().history, ids),
      });
    },
    pruneSelection: (exists) => {
      const s = get();
      let changed = false;
      const selectionBy: EditorState["selectionBy"] = {};
      for (const [view, ids] of Object.entries(s.selectionBy) as [SidebarView, string[]][]) {
        const kept = ids.filter(exists);
        if (kept.length !== ids.length) changed = true;
        selectionBy[view] = kept.length === ids.length ? ids : kept;
      }
      const selection = s.selection.filter(exists);
      if (selection.length !== s.selection.length) changed = true;
      if (!changed) return;
      set({
        selectionBy,
        selection: selection.length === s.selection.length ? s.selection : selection,
        focus: s.focus && !exists(s.focus.id) ? null : s.focus,
      });
    },
    setActiveDiagram: (id) => set({ activeDiagram: id }),
    setExplorerItem: (key) => set({ explorerItem: key }),
    setDatabaseTable: (key) => set({ databaseTable: key }),
    inspectTable: (table, item) => {
      if (!table) {
        set({ inspectedTable: null, ...(item === undefined ? {} : { explorerItem: item }) });
        return;
      }
      const was = get().inspectedTable;
      const same = !!was && was.database === table.database && was.key === table.key;
      const asColumn = table.part?.kind === "column" ? table.part.id : undefined;
      const column = asColumn ?? (table.column !== undefined ? table.column : table.part ? null : same ? was.column : null);
      const part =
        asColumn !== undefined || table.column ? null : table.part !== undefined ? table.part : same && table.column === undefined ? (was.part ?? null) : null;
      // The table is the Databases side's selection now: the explorer's element selection gives way to it.
      set({
        inspectedTable: { database: table.database, key: table.key, column, part },
        selectionBy: { ...get().selectionBy, databases: [] },
        selectionFrom: "databases",
        ...(item === undefined ? {} : { explorerItem: item }),
      });
    },
    inspectColumn: (column) => {
      const t = get().inspectedTable;
      if (t && (t.column !== column || (column && t.part))) set({ inspectedTable: { ...t, column, part: column ? null : (t.part ?? null) } });
    },
    inspectPart: (part) => {
      const t = get().inspectedTable;
      if (!t) return;
      if (part?.kind === "column") set({ inspectedTable: { ...t, column: part.id, part: null } });
      else set({ inspectedTable: { ...t, column: null, part } });
    },
    setActiveDatabase: (id) => set({ activeDatabase: id }),
    setBottomTab: (tab) => set({ bottomTab: tab, bottomCollapsed: false, autoPanels: withoutAuto(get().autoPanels, "bottom") }),
    toggle: (panel, collapsed) => {
      const key = `${panel}Collapsed` as const;
      set({
        [key]: collapsed ?? !get()[key],
        autoPanels: withoutAuto(get().autoPanels, panel),
        // The user's own choice ends a wait after Reset layout.
        ...(panel === "inspector" ? { inspectorWait: null } : {}),
      } as Partial<EditorState>);
    },
    inspectorContent: (content) => {
      const wait = get().inspectorWait;
      if (wait) {
        // The selection, not what the screen shows: a screen switch after the reset brings no new selection.
        const s = get();
        const selection = JSON.stringify([s.selectionBy, s.inspectedTable, s.editors.active]);
        // The first report after a reset is what was already there: it does not open the inspector.
        if (wait.selection === undefined) return set({ inspectorWait: { selection } });
        if (wait.selection === selection) return;
        set({ inspectorWait: null });
      }
      if (content !== null && get().autoPanels.includes("inspector")) get().toggle("inspector", false);
    },
    decideProblems: (found) => {
      if (get().problemsDecided) return;
      set({ problemsDecided: true });
      if (found && get().autoPanels.includes("bottom")) get().toggle("bottom", false);
    },
    resetLayout: () => {
      clearLayout();
      const d = DEFAULT_LAYOUT;
      set({
        explorerSize: d.explorerSize,
        inspectorSize: d.inspectorSize,
        bottomSize: d.bottomSize,
        explorerCollapsed: false,
        inspectorCollapsed: d.collapsed.inspector,
        bottomCollapsed: d.collapsed.bottom,
        autoPanels: [...d.auto],
        problemsDecided: false,
        inspectorWait: {},
        tabsCollapsed: false,
        topbarCollapsed: false,
        tablesCollapsed: d.collapsed.tables,
        ddlCollapsed: d.collapsed.ddl,
        packFilesCollapsed: false,
        templatePreviewCollapsed: false,
        unitHelpCollapsed: false,
        packFilesSize: d.packFilesSize,
        templatePreviewSize: d.templatePreviewSize,
        unitHelpSize: d.unitHelpSize,
        tablesSize: d.tablesSize,
        ddlSize: d.ddlSize,
        explorer: { ...get().explorer, pinned: null },
      });
    },
    setSettingsTab: (tab) => set({ settingsTab: tab }),
    setTheme: (theme) => {
      local.set("mq.theme", theme);
      set({ theme });
    },
    setPaletteOpen: (open) => set(open ? { paletteOpen: true, quickOpen: false } : { paletteOpen: false }),
    setQuickOpen: (open) => set(open ? { quickOpen: true, paletteOpen: false } : { quickOpen: false }),
    setAssistantOpen: (open) => set({ assistantOpen: open }),
    noteRecent: (id) => set({ recent: withRecent(get().recent, id) }),
    clearRecent: (ids) => {
      const drop = ids ? new Set(ids) : null;
      const recent = drop ? get().recent.filter((x) => !drop.has(x)) : [];
      local.setJson("mq.recent", recent.slice(0, 20));
      set({ recent });
    },
    clearFavorites: (ids) => {
      const e = get().explorer;
      const drop = ids ? new Set(ids) : null;
      const favorites = drop ? e.favorites.filter((x) => !drop.has(x)) : [];
      local.setJson("mq.favorites", favorites);
      set({ explorer: { ...e, favorites } });
    },
    pruneRecent: (exists) => {
      const recent = get().recent;
      const kept = recent.filter(exists);
      if (kept.length === recent.length) return;
      local.setJson("mq.recent", kept.slice(0, 20));
      set({ recent: kept });
    },
    travel: (direction) => {
      const next = travel(get().history, direction);
      if (!next?.current) return null;
      set({ history: next, selection: next.current, selectionBy: { ...get().selectionBy, [get().explorer.active]: next.current }, focus: null });
      return next.current;
    },
    showReferences: (id) =>
      set({ references: id, ...(id ? { bottomTab: "references" as const, bottomCollapsed: false, autoPanels: withoutAuto(get().autoPanels, "bottom") } : {}) }),
    // A go-to (a definition, a where-used row, a breadcrumb, back and forward) opens the element: it is a recent one.
    requestCenter: (id) => set({ centerRequest: { id, nonce: (get().centerRequest?.nonce ?? 0) + 1 }, recent: withRecent(get().recent, id) }),
    // The dialogs that write: none opens while a snapshot is shown read-only.
    requestNew: (request) => (request && refusedAsOf(set) ? undefined : set({ newElement: request })),
    requestNewDatabaseObject: (request) => (request && refusedAsOf(set) ? undefined : set({ newDatabaseObject: request })),
    requestForeignKeyDialog: (request) => (request && refusedAsOf(set) ? undefined : set({ foreignKeyDialog: request })),
    requestPartDelete: (request) =>
      request && refusedAsOf(set) ? undefined : set({ partDelete: request ? { ...request, nonce: (get().partDelete?.nonce ?? 0) + 1 } : null }),
    requestStorage: (request) =>
      request && refusedAsOf(set) ? undefined : set({ storageRequest: request ? { ...request, nonce: (get().storageRequest?.nonce ?? 0) + 1 } : null }),
    requestTypeAction: (request) =>
      request && refusedAsOf(set) ? undefined : set({ typeAction: request ? { ...request, nonce: (get().typeAction?.nonce ?? 0) + 1 } : null }),
    requestCommand: (name) => set({ command: name ? { name, nonce: (get().command?.nonce ?? 0) + 1 } : null }),
    updateEditors: (update) => {
      const before = get().editors;
      const next = update(before);
      if (next === before) return;
      // A pinned open (Enter, a double click, the menu's Open, a new element) is a recent one (3.3); a preview open,
      // a tab switch and the General-mode tab following the selection are not.
      const shown = activeTab(next);
      const opened =
        shown && shown.kind !== "rows" && shown.pinned && !shown.follow && !before.tabs.some((t) => t.key === shown.key && t.id === shown.id && t.pinned);
      set(opened ? { editors: next, recent: withRecent(get().recent, shown.id) } : { editors: next });
    },
    // An edit pins the element's preview tab (3.6).
    setDraft: (draft) => set((s) => ({ drafts: { ...s.drafts, [draft.id]: draft }, editors: pinElement(s.editors, draft.id) })),
    patchDraft: (id, patch) => {
      const current = get().drafts[id];
      if (current) set({ drafts: { ...get().drafts, [id]: { ...current, ...patch } } });
    },
    removeDraft: (id) => {
      const next = { ...get().drafts };
      delete next[id];
      set({ drafts: next });
    },
    pushUndo: (entry) => set({ undo: [...get().undo, entry].slice(-UNDO_LIMIT), redo: [] }),
    setStacks: (undo, redo) => set({ undo, redo }),
    setPresence: (entries) => set({ presence: entries }),
    setBanner: (banner) => set({ banner }),
    notify: (text, level = "info") => set({ notice: { id: ++noticeId, text, level } }),
    log: (level, text, jobId) =>
      set({
        output: [...get().output, { id: ++outputId, time: new Date().toISOString(), level, text, jobId }].slice(-500),
      }),
    showDiff: (diff) =>
      set({ diff, ...(diff ? { bottomTab: "diff" as const, bottomCollapsed: false, autoPanels: withoutAuto(get().autoPanels, "bottom") } : {}) }),
    setConnection: (connection) => set({ connection }),
    setGeneration: (patch) => set({ generation: { ...get().generation, ...patch } }),
  }));
}

type LayoutFields = Pick<
  EditorState,
  | "explorerSize"
  | "inspectorSize"
  | "bottomSize"
  | "explorerCollapsed"
  | "inspectorCollapsed"
  | "bottomCollapsed"
  | "autoPanels"
  | "tabsCollapsed"
  | "topbarCollapsed"
  | "tablesCollapsed"
  | "ddlCollapsed"
  | "packFilesCollapsed"
  | "templatePreviewCollapsed"
  | "unitHelpCollapsed"
  | "packFilesSize"
  | "templatePreviewSize"
  | "unitHelpSize"
  | "tablesSize"
  | "ddlSize"
  | "explorer"
>;

/** The layout part of the editor state. */
export function layoutOf(state: LayoutFields): Layout {
  return {
    collapsed: {
      explorer: state.explorerCollapsed,
      inspector: state.inspectorCollapsed,
      bottom: state.bottomCollapsed,
      tabs: state.tabsCollapsed,
      topbar: state.topbarCollapsed,
      tables: state.tablesCollapsed,
      ddl: state.ddlCollapsed,
      packFiles: state.packFilesCollapsed,
      templatePreview: state.templatePreviewCollapsed,
      unitHelp: state.unitHelpCollapsed,
    },
    explorerSize: state.explorerSize,
    inspectorSize: state.inspectorSize,
    bottomSize: state.bottomSize,
    packFilesSize: state.packFilesSize,
    templatePreviewSize: state.templatePreviewSize,
    unitHelpSize: state.unitHelpSize,
    tablesSize: state.tablesSize,
    ddlSize: state.ddlSize,
    pinned: state.explorer.pinned,
    auto: state.autoPanels,
  };
}

/** Persists the layout per browser. */
export function saveLayout(state: LayoutFields): void {
  writeLayout(layoutOf(state));
}

/** Keeps the saved layout in step with the store: a panel opening or closing (or the pinned explorer) is written at
 * once, a resize `delay` ms after the last move. Returns the unsubscribe. */
export function watchLayout(store: EditorStore, delay = 300): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const sizes = (s: LayoutFields) =>
    `${s.explorerSize},${s.inspectorSize},${s.bottomSize},${s.packFilesSize},${s.templatePreviewSize},${s.unitHelpSize},${s.tablesSize},${s.ddlSize}`;
  const shape = (s: LayoutFields) =>
    JSON.stringify(
      layoutOf({
        ...s,
        explorerSize: 0,
        inspectorSize: 0,
        bottomSize: 0,
        packFilesSize: 0,
        templatePreviewSize: 0,
        unitHelpSize: 0,
        tablesSize: 0,
        ddlSize: 0,
      }),
    );
  const unsubscribe = store.subscribe((state, previous) => {
    if (shape(state) !== shape(previous)) {
      if (timer) clearTimeout(timer);
      timer = null;
      saveLayout(state);
    } else if (sizes(state) !== sizes(previous)) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        saveLayout(store.getState());
      }, delay);
    }
  });
  return () => {
    if (timer) {
      clearTimeout(timer);
      saveLayout(store.getState());
    }
    unsubscribe();
  };
}

export function useEditor<T>(store: EditorStore, selector: (state: EditorState & EditorActions) => T): T {
  return useStore(store, selector);
}
