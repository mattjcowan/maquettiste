// One explorer (explorer-redesign.md 1.0, 1.1, 1.8, 1.9, 3.4, 4.3): a header naming it with its totals, the tree
// filter, and a virtualized WAI-ARIA tree rendered from explorer/tree.ts. Expansion, filter and scroll live in the
// store per explorer, so each keeps its own while another shows. Expanding and collapsing splice the cached rows;
// the rows are rebuilt only when the forest, the filter or a bulk change (collapse all, reveal) asks for it.
import { rowHeight as densityRowHeight } from "@/design/density";
import { ContentLocaleChip } from "@/l10n/LocaleSwitcher";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { MoreHorizontal, Plus } from "lucide-react";
import {
  elementQuery,
  keys,
  prefetchAllTables,
  prefetchElement,
  tableDetailQuery,
  tablesQuery,
  useElement,
  useElements,
  useIndex,
  useSettings,
  useValidation,
  type TablesState,
} from "@/api/queries";
import { editorPerf, perfOnce, perfStart, perfSync } from "@/lib/perf";
import type { CategoryTreeDoc, Diagnostic, ElementDocument, ElementSummary } from "@/api/types";
import { mergeCategoryTrees, type CategoryMaps } from "@/model/vocabularies";
import { EmptyState, Spinner } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/menu";
import { useEditor } from "@/state/store";
import { PanelToggle } from "@/app/panels";
import { pageChanged } from "@/state/pageState";
import { EXPLORER_LABELS } from "@/model/labels";
import { useServices } from "@/app/context";
import { useEditorNavigation } from "@/app/navigation";
import { activeTab, hasEditor, openTab, setView } from "@/editors/tabs";
import { useDelayedPrefetch } from "./prefetch";
import { isFiltering, type ExplorerFilter } from "./filter";
import { FilterBar } from "./FilterBar";
import { FavoritesStrip } from "./Favorites";
import { searchClient, useSearchRows, useSearchVersion } from "@/search/client";
import { indexPatchOf } from "@/api/indexPatch";
import { useCanEdit } from "@/api/access";
import { SEARCH_PLACES, type SearchPlace } from "@/search/engine";
import { parseQuery } from "@/search/query";
import {
  EXPLORERS,
  collapseAt,
  databaseOf,
  documentChildren,
  libraryPartIds,
  type LibraryDoc,
  needsDocument,
  rowsNeedingDocuments,
  tableChildren,
  errorCounts,
  expandAt,
  filteredRows,
  forestOf,
  isExpandable,
  nodeOf,
  readAheadIdOf,
  positionOf,
  processSecondary,
  prebuild,
  presenceCounts,
  relatedCounts,
  canvasCounts,
  relatedKeys,
  pathOf,
  placeIn,
  visibleRows,
  childKeys,
  type ExplorerId,
  type Forest,
  type IndexRow,
  type TablesInput,
  type TreeNode,
  type VisibleRow,
  type DatabaseInfo,
  schemaNameOf,
} from "./tree";
import { schemasOf } from "@/model/databaseSchemas";
import { soleSubject } from "@/model/process";
import { TreeRow } from "./TreeRow";
import { RowMenu, type RowMenuState } from "./RowMenu";
import {
  menuFor,
  viewOnlyItems,
  ROW_KINDS,
  WHOLE_MODEL_ACTIONS,
  WHOLE_MODEL_LABELS,
  isMovable,
  isRenamable,
  type MenuActionId,
  type MenuTarget,
  type WholeModelAction,
} from "./menus";
import { useTreeKeyboard, type KeyRow, type TreeAction } from "./useTreeKeyboard";
import { useExplorerActions } from "./actions";
import { loadTableExtras, useTableRowActions } from "./tableRows";
import { openTableEditor } from "@/workspaces/database/openTableEditor";
import type { TablePartKind } from "@/workspaces/database/tableParts";
import { AddRelatedDialog, MoveDialog } from "./dialogs";
import { DeleteProcessDialog, ImportXStateDialog, useCommit } from "./processDialogs";
import { deleteProcessOps } from "./processCreate";
import { exportProcess, useScenarioStatuses, verifyLines, verifyScenarios } from "./processApi";
import { focusProcess, tabOfRow } from "@/app/processFocus";
import { requestSimulation } from "@/editors/process/simulation/requests";
import { DATABASE_CREATE, DATABASE_CREATE_LABELS, type DatabaseObjectKind } from "./databaseCreate";
import { MarkDialog, PromoteDialog } from "./markDialogs";
import { rangeKeys, toggleSelected } from "./selectionRules";
import type { MarkKind } from "./marks";
import { ImportCsvDialog, ImportSeedsDialog } from "@/workspaces/reference-data/dialogs";
import { exportAllSeeds } from "@/workspaces/reference-data/seedBundle";
import { createTargetSeed } from "@/workspaces/reference-data/seedTargets";
import { CREATE_LABELS, domainOfKey, EXPLORER_CREATE, processOfKey, startDomain, type CreateKind } from "./create";
import { CreateButtons } from "./NewElementDialog";
import { ExportRowsDialog, ImportRowsDialog } from "./rowsDialogs";
import { openTableTarget } from "@/bulk/table";
import { rowKindOf } from "@/bulk/rows";
import { domainsUnder, FindReplaceDialog, type FindScope } from "@/bulk/FindReplaceDialog";
import { isStorageAction, runStorageAction } from "@/editors/storage/menuItems";
import { useStorageChipIds } from "@/editors/storage/useStorage";
import { StorageNewMenuItems } from "@/editors/storage/StorageNewMenu";
import { useStereotypes } from "@/editors/process/ProcessControls";
import { addToDiagram } from "@/workspaces/entities/actions";
import { isProcessDiagram } from "@/canvas/statechart/diagram";
import { ELEMENTS_MIME, relatedWithin, relationLookup, type RelationLookup } from "@/canvas/model";

const EMPTY_TABLES = new Map<string, TablesInput | undefined>();

// The forest's inputs are derived once per source object and shared, so two explorers on screen (the pinned one)
// hand `forestOf` the same inputs and share one forest.
const derived = new WeakMap<object, unknown>();
function once<T>(source: object | undefined | null, build: () => T): T | undefined {
  if (!source) return undefined;
  if (!derived.has(source)) derived.set(source, build());
  return derived.get(source) as T;
}
let lastErrors: { report: object; rows: unknown; map: Map<string, number> } | null = null;
/** The error counts, shared by every explorer on screen for one report and one index. */
function errorsOf(report: { diagnostics: readonly Diagnostic[] } | undefined, rows: readonly ElementSummary[] | undefined): Map<string, number> | undefined {
  if (!report) return undefined;
  if (lastErrors?.report !== report || lastErrors.rows !== rows) lastErrors = { report, rows, map: errorCounts(report.diagnostics, rows) };
  return lastErrors.map;
}
let lastStereotypeKeys: { signature: string; map: Map<string, string> } | null = null;
let lastDatabases: { signature: string; map: Map<string, DatabaseInfo> } | null = null;
let lastTables: { signature: string; map: Map<string, TablesInput | undefined> } | null = null;
const NOT_IN_DOMAIN = "@domain-model/not-in-domain";

/** The longest pause between the two clicks of a double click on a tree row. */
export const DOUBLE_CLICK_MS = 500;
/** How far, in pixels, the second click of a double click may land from the first. */
const DOUBLE_CLICK_SLOP = 4;
/** The last plain click on a tree row (its row, time and position), and when a double click was last handled from it.
 * Module state, not a row's or the explorer's: the first click changes the selection, and before the second click
 * arrives the row (or the explorer) may re-render or re-mount, and the tree may move, so the browser's dblclick cannot
 * be relied on to reach the row the user double-clicked, nor the second click to land on a row at all. */
const rowClicks = { explorer: "", key: "", at: 0, x: 0, y: 0, doubled: 0 };

/** The first table (or view) file an entity's bindings name, from its index row's boundTo. */
function boundTableRow(forest: Forest, entity: string): IndexRow | undefined {
  for (const id of forest.byId.get(entity)?.boundTo ?? []) {
    const row = forest.byId.get(id);
    if (row && (row.kind === "table" || row.kind === "view")) return row;
  }
  return undefined;
}

/** The forest every explorer renders, from the index, the validation report, the table summaries and the settings. */
export function useForest(): { forest: Forest | null; rows: readonly ElementSummary[] | undefined; pending: boolean; error: Error | null } {
  const index = useIndex();
  const validation = useValidation();
  const settings = useSettings();
  const qc = useQueryClient();
  const rows = index.data;
  const databaseIds = useMemo(() => (rows ?? []).filter((r) => r.kind === "database").map((r) => r.id), [rows]);
  const tableResults = useQueries({ queries: databaseIds.map((id) => ({ ...tablesQuery(qc, id), enabled: false })) });
  const tablesSignature = tableResults.map((r) => r.dataUpdatedAt).join(",");
  const signature = `${databaseIds.join(",")}|${tablesSignature}`;
  const tables = useMemo(() => {
    if (!databaseIds.length) return EMPTY_TABLES;
    if (lastTables?.signature === signature) return lastTables.map;
    const map = new Map<string, TablesInput | undefined>();
    databaseIds.forEach((id, i) => {
      const data = tableResults[i]?.data as TablesState | undefined;
      map.set(id, data ? { tables: data.tables, stale: data.stale } : undefined);
    });
    lastTables = { signature, map };
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the signature stands for the results
  }, [signature]);
  const errors = useMemo(() => errorsOf(validation.data, rows), [validation.data, rows]);
  const folders = useMemo(
    () =>
      once(settings.data, () =>
        settings.data?.json.explorer?.folders?.map((f) => ({
          ...f,
          icon: f.icon ?? null,
          match: { stereotype: f.match.stereotype ?? null, tag: f.match.tag ?? null, category: f.match.category ?? null },
        })),
      ),
    [settings.data],
  );
  // Every category tree, the global one first, then each domain's (§1.11): the filter's sub-categories and the
  // project-defined folders follow the domain-scoped trees too.
  const categoryTreeIds = useMemo(
    () =>
      (rows ?? [])
        .filter((r) => r.kind === "category-tree")
        .sort((a, b) => Number(!!a.package) - Number(!!b.package) || a.id.localeCompare(b.id))
        .map((r) => r.id),
    [rows],
  );
  const categoryTrees = useElements(categoryTreeIds);
  // Each database's declared schemas and default (erratum E26): the tree shows every declared schema as a row.
  const databaseDocs = useElements(databaseIds);
  const databaseSignature = databaseIds.map((x) => databaseDocs.byId.get(x)?.hash ?? "").join(",");
  const databases = useMemo(() => {
    // Shared across every useForest caller (as the tables are), so the forest cache sees one map per signature.
    if (lastDatabases?.signature === databaseSignature) return lastDatabases.map;
    const map = new Map<string, DatabaseInfo>();
    for (const x of databaseIds) {
      const json = databaseDocs.byId.get(x)?.json as Record<string, unknown> | undefined;
      if (!json) continue;
      map.set(x, {
        dialect: String(json.dialect ?? ""),
        defaultSchema: typeof json.defaultSchema === "string" ? json.defaultSchema : null,
        schemas: schemasOf(json).map((s) => s.name),
      });
    }
    lastDatabases = { signature: databaseSignature, map };
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the signature stands for the documents
  }, [databaseSignature]);
  const categoryDocs = categoryTreeIds.map((x) => categoryTrees.byId.get(x)?.json as CategoryTreeDoc | undefined);
  const categoryMaps = categoryMapsOf(categoryDocs);
  const categoryParents = categoryMaps?.parents;
  const categoryNames = categoryMaps?.names;
  const { store } = useServices();
  const referenceFlat = useEditor(store, (s) => s.explorer.referenceFlat);
  const scenarioStatus = useScenarioStatuses();
  // Stereotype keys come from the stereotype documents (a file is not always named for its key), shared across callers like the databases.
  const stereotypes = useStereotypes();
  const stereotypeSignature = stereotypes.map((x) => `${x.id}=${x.key}`).join(",");
  const stereotypeKeys = useMemo(() => {
    if (lastStereotypeKeys?.signature === stereotypeSignature) return lastStereotypeKeys.map;
    const map = new Map(stereotypes.map((x) => [x.id, x.key] as const));
    lastStereotypeKeys = { signature: stereotypeSignature, map };
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the signature stands for the documents
  }, [stereotypeSignature]);
  // The search worker takes the same rows, table summaries and categories (3.1).
  useSearchRows(rows);
  useEffect(() => {
    const client = searchClient();
    for (const [db, input] of tables) client.setTables(db, input?.tables);
  }, [tables]);
  useEffect(() => {
    searchClient().setCategories(categoryMaps?.list);
  }, [categoryMaps]);
  const forest = useMemo(
    () =>
      rows
        ? perfSync(
            "explorer:build",
            () => forestOf({ rows, tables, databases, errors, folders, categoryParents, categoryNames, referenceFlat, scenarioStatus, stereotypeKeys }),
            // `patched`: the rows came from a model.changed or save patch, which forestOf applies in place (4.4).
            () => ({ elements: rows.length, patched: !!indexPatchOf(rows) }),
          )
        : null,
    [rows, tables, databases, errors, folders, categoryParents, categoryNames, referenceFlat, scenarioStatus, stereotypeKeys],
  );
  // In idle time, build the folders the first paint left pending (4.3), so a first search or expand finds them built.
  useEffect(() => {
    if (!forest) return;
    // A forest with nothing pending is settled at once; one with pending folders when its prebuild ends (the scale project
    // waits on this flag: a forest patched from a prebuilt one can have nothing pending and so records no prebuilt entry).
    if (!forest.pending.size) {
      editorPerf().explorerSettled = true;
      return;
    }
    editorPerf().explorerSettled = false;
    let handle = 0;
    const idle = (cb: (deadline: { timeRemaining(): number }) => void) =>
      typeof requestIdleCallback === "function" ? requestIdleCallback(cb, { timeout: 2000 }) : window.setTimeout(() => cb({ timeRemaining: () => 8 }), 50);
    const cancel = (h: number) => (typeof cancelIdleCallback === "function" ? cancelIdleCallback(h) : window.clearTimeout(h));
    const started = perfStart("explorer:prebuilt");
    const step = (deadline: { timeRemaining(): number }) => {
      const sliceEnd = performance.now() + 4;
      if (prebuild(forest, () => deadline.timeRemaining() > 2 && performance.now() < sliceEnd)) handle = idle(step);
      else {
        started({ rows: forest.nodes.size });
        editorPerf().explorerSettled = true;
      }
    };
    handle = idle(step);
    return () => cancel(handle);
  }, [forest]);
  return { forest, rows, pending: index.isPending, error: (index.error as Error | null) ?? null };
}

/** The search worker's answer for one filter (3.1). */
interface FilterResult {
  filter: ExplorerFilter;
  ids: string[];
  counts: Record<SearchPlace, number>;
  tablesLoading: boolean;
  /** The worker's time for it. */
  ms: number;
}

/**
 * One derived value per set of category-tree documents, module-wide like `once`: the forest is cached on the maps'
 * identity, so every explorer on screen (and one mounted after a rail switch) shares the same forest.
 */
let lastCategories: { docs: (CategoryTreeDoc | undefined)[]; maps: CategoryMaps | undefined } | null = null;
function categoryMapsOf(docs: (CategoryTreeDoc | undefined)[]): CategoryMaps | undefined {
  if (!lastCategories || lastCategories.docs.length !== docs.length || lastCategories.docs.some((d, i) => d !== docs[i]))
    lastCategories = { docs, maps: mergeCategoryTrees(docs) };
  return lastCategories.maps;
}

const NO_MEMBERS: ReadonlySet<string> = new Set();
const NO_IDS: string[] = [];

/**
 * The elements on the active canvas (explorer-redesign.md 3.5, membership dots): a diagram's members (its draft while
 * one is open), or a domain view's entities.
 */
function useCanvasMembers(): ReadonlySet<string> {
  const { store } = useServices();
  const active = useEditor(store, (s) => s.activeDiagram);
  const diagramId = active && !active.startsWith("pkg:") ? active : null;
  const doc = useElement(diagramId);
  const draft = useEditor(store, (s) => (diagramId ? s.drafts[diagramId]?.json : undefined));
  const index = useIndex();
  return useMemo(() => {
    if (!active) return NO_MEMBERS;
    if (!diagramId) {
      const pkg = active.slice(4);
      return new Set((index.data ?? []).filter((r) => r.kind === "entity" && r.package === pkg).map((r) => r.id));
    }
    const json = (draft ?? doc.data?.json) as { members?: { element: string }[] } | undefined;
    return new Set((json?.members ?? []).map((m) => m.element));
  }, [active, diagramId, draft, doc.data, index.data]);
}

/**
 * The relation walk over the index rows of the forest (no document loads). It walks the entities a relation lists, as the canvas does:
 * a stereotype entry's carriers are not added as cards, since the relation's box stands for them (several-types-design.md section 11).
 */
const lookupsOfForest = new WeakMap<Forest, RelationLookup>();
const relationsIn = (forest: Forest): RelationLookup => {
  let lookup = lookupsOfForest.get(forest);
  if (!lookup) {
    lookup = relationLookup([...forest.byId.values()]);
    lookupsOfForest.set(forest, lookup);
  }
  return lookup;
};

/**
 * The chip data the worker cannot see (3.2): the elements with errors (Has errors) and the chosen diagram's members
 * (On this diagram). Undefined while the chip is off, so a validation run does not re-ask an unrelated filter.
 */
function useChipData(filter: ExplorerFilter): { errorIds?: string[]; members?: string[]; storageIds?: string[] } {
  const validation = useValidation();
  const index = useIndex();
  const diagram = useElement(filter.diagram);
  const errorIds = useMemo(
    () => (filter.errors ? [...errorCounts(validation.data?.diagnostics, index.data).keys()] : undefined),
    [filter.errors, validation.data, index.data],
  );
  const members = useMemo(() => {
    if (!filter.diagram) return undefined;
    const json = diagram.data?.json as { members?: { element: string }[] } | undefined;
    return (json?.members ?? []).map((m) => m.element);
  }, [filter.diagram, diagram.data]);
  const storageIds = useStorageChipIds(filter.storage);
  return useMemo(() => ({ errorIds, members, storageIds }), [errorIds, members, storageIds]);
}

/** Asks the worker for the filter's matches; the answer of the latest filter wins. Re-asks when the data changes. */
function useTreeFilter(id: ExplorerId, filter: ExplorerFilter): FilterResult | null {
  const version = useSearchVersion();
  const [result, setResult] = useState<FilterResult | null>(null);
  const filtering = isFiltering(filter);
  const chipData = useChipData(filter);
  // A layout effect: the question leaves right after the commit, not after the next paint.
  useLayoutEffect(() => {
    if (!filtering) return;
    let live = true;
    void searchClient()
      .filter(filter.text, id, {
        tags: filter.tags,
        categories: filter.categories,
        stereotypes: filter.stereotypes,
        kinds: filter.kinds,
        domain: filter.domain,
        errorIds: chipData.errorIds,
        members: chipData.members,
        storageIds: chipData.storageIds,
      })
      .then((a) => {
        // Painted in this task: a scheduled render would wait for the next frame.
        if (live) flushSync(() => setResult({ filter, ids: a.ids, counts: a.counts, tablesLoading: a.tablesLoading, ms: a.ms }));
      });
    return () => {
      live = false;
    };
  }, [filter, filtering, id, version, chipData]);
  return filtering ? result : null;
}

interface RowCache {
  forest: Forest | null;
  filter: ExplorerFilter | null;
  answer: FilterResult | null;
  /** In filter mode, per container: how many of its direct children are shown. */
  shown: Map<string, number> | null;
  rows: VisibleRow[];
  /** The expanded set the rows were walked with: the view's, or in filter mode the matches' ancestors. */
  open: Set<string>;
  filtering: boolean;
}

export function Explorer({ id, pinned = false }: { id: ExplorerId; pinned?: boolean }) {
  const services = useServices();
  const { store, realtime, queryClient } = services;
  const { forest, rows: indexRows, pending, error } = useForest();
  const canEdit = useCanEdit();
  const selection = useEditor(store, (s) => s.selection);
  // Each explorer's own selection (the rows it shows selected, what a Ctrl+click extends): the store records every
  // selection under the explorer it was made in. The related highlight and follow-selection read the global one.
  const own = useEditor(store, (s) => s.selectionBy[id] ?? NO_IDS);
  const drafts = useEditor(store, (s) => s.drafts);
  const presence = useEditor(store, (s) => s.presence);
  const view = useEditor(store, (s) => s.explorer.views[id]);
  const highlight = useEditor(store, (s) => s.explorer.highlightRelated);
  const referenceFlat = useEditor(store, (s) => s.explorer.referenceFlat);
  const followSelection = useEditor(store, (s) => s.explorer.followSelection);
  const pinnedId = useEditor(store, (s) => s.explorer.pinned);
  const { reveal, select: selectIn, openDatabase, openTable, openWorkspace, openDiagram, openEditor, openSeedData } = useEditorNavigation();
  // The pinned second explorer keeps its own selection (1.0); the inspector follows it while it is pinned.
  const select = useCallback((ids: string[]) => selectIn(ids, null, pinned ? id : undefined), [selectIn, pinned, id]);
  const [importingSeeds, setImportingSeeds] = useState(false);
  const [rowsDialog, setRowsDialog] = useState<{ mode: "export" | "import"; domain: string | null } | null>(null);
  const [finding, setFinding] = useState<FindScope | null>(null);
  /** The whole-model rows and find actions (the header's "..." menu and Ctrl+K): no domain, no selection. */
  const wholeModel = useCallback((action: WholeModelAction) => {
    if (action === "find-replace") setFinding({ scope: "model" });
    else setRowsDialog({ mode: action === "export-rows" ? "export" : "import", domain: null });
  }, []);
  const command = useEditor(store, (s) => s.command);
  useEffect(() => {
    if (id !== "domain-model" || !command || !(WHOLE_MODEL_ACTIONS as readonly string[]).includes(command.name)) return;
    store.getState().requestCommand(null);
    wholeModel(command.name as WholeModelAction);
  }, [command, id, store, wholeModel]);
  const [importingCsv, setImportingCsv] = useState<{ id: string; name: string } | null>(null);
  const exportSeeds = (domain?: { id: string; name: string }) =>
    void exportAllSeeds(services, domain)
      .then((n) =>
        store
          .getState()
          .notify(
            n
              ? `Exported ${n} ${n === 1 ? "seed" : "seeds"} to ${domain ? `${domain.name} seed data.zip` : "seed-data.zip"}.`
              : domain
                ? `${domain.name} has no seed data yet.`
                : "The model has no seed data yet.",
          ),
      )
      .catch((e: Error) => store.getState().notify(e.message, "error"));
  /** Import seed CSV… on an entity: into its seed (New seed first when it has none), shown on its Seed data tab. */
  const importSeedCsv = async (entity: ElementSummary) => {
    const existing = (indexRows ?? []).filter((r) => r.kind === "seed" && r.target === entity.id).sort((a, b) => a.name.localeCompare(b.name));
    const seed = existing.find((r) => r.name === entity.name) ?? existing[0];
    const id = seed?.id ?? (await createTargetSeed(services, entity.id));
    if (!id) return;
    openSeedData(entity);
    setImportingCsv({ id, name: seed?.name ?? entity.name });
  };
  const canvasMembers = useCanvasMembers();
  const [addingRelated, setAddingRelated] = useState<string[] | null>(null);
  const actions = useExplorerActions();
  const tableRows = useTableRowActions();
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [anchorKey, setAnchorKey] = useState<string | null>(null);
  // The forest the menu was opened over: a part row (a column, a key, an index) lives only in the forest that loaded its
  // table's detail, and a rebuild between the right-click and the choice (the save of another part, a table stored as a
  // file) makes a new forest whose rows under that table are read again; the menu's part actions resolve in the old one.
  const [menu, setMenu] = useState<(RowMenuState & { keys: string[]; forest: Forest }) | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [loading, setLoading] = useState<ReadonlySet<string>>(new Set());
  const [moving, setMoving] = useState<string[] | null>(null);
  const [marking, setMarking] = useState<{ kind: MarkKind; ids: string[] } | null>(null);
  const [promoting, setPromoting] = useState<string | null>(null);
  const [importingInto, setImportingInto] = useState<{ domain: string | null } | null>(null);
  const [deletingProcess, setDeletingProcess] = useState<string | null>(null);
  const commit = useCommit();
  const [dropKey, setDropKey] = useState<string | null>(null);
  const dragged = useRef<string[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const cache = useRef<RowCache>({ forest: null, filter: null, answer: null, shown: null, rows: [], open: view.expanded, filtering: false });
  const filter = view.filter;
  const searchRef = useRef<HTMLInputElement>(null);
  const result = useTreeFilter(id, filter);
  const filteringNow = isFiltering(filter);

  // ------------------------------------------------------------------ rows
  // Filter mode shows the worker's answer for the current filter; until it arrives the previous rows stay.
  const c = cache.current;
  const answer = filteringNow && result?.filter === filter ? result : null;
  if (forest) {
    if (answer) {
      if (c.forest !== forest || c.answer !== answer) {
        const { rows, open, shown } = perfSync(
          "explorer:filter",
          () => filteredRows(forest, id, answer.ids),
          (r) => ({ matches: answer.ids.length, rows: r.rows.length, workerMs: Math.round(answer.ms * 10) / 10 }),
        );
        cache.current = { forest, filter, answer, shown, rows, open, filtering: true };
      }
    } else if (!filteringNow) {
      if (c.forest !== forest || c.filtering || c.filter !== filter)
        cache.current = { forest, filter, answer: null, shown: null, rows: visibleRows(forest, id, view.expanded), open: view.expanded, filtering: false };
    } else if (c.forest !== forest) {
      cache.current = { forest, filter, answer: null, shown: null, rows: visibleRows(forest, id, view.expanded), open: view.expanded, filtering: false };
    }
  }
  const rows = cache.current.rows;
  const open = cache.current.open;
  const rebuild = useCallback(() => {
    cache.current.forest = null;
    bump();
  }, []);

  // Expansion survives a reload (3.3) as page state, per project: announced whenever the rows change outside filter mode.
  useEffect(() => {
    if (cache.current.filtering) return;
    pageChanged();
  }, [version, id, view]);

  // A collapsed lifecycle row says Subject.attribute too (phase-3-design.md 6.1): the attribute's name is in the subject's
  // document, read (from the cache when it is there) once per forest for each visible lifecycle row.
  useEffect(() => {
    if (!forest || id !== "processes") return;
    const done = labelledProcesses.get(forest) ?? new Set<string>();
    labelledProcesses.set(forest, done);
    const todo = rows.flatMap((r) => {
      const node = nodeOf(forest, r.key);
      const row = node?.kind === "process" && node.id ? forest.byId.get(node.id) : undefined;
      return node && row?.use === "lifecycle" && row.subject && !done.has(r.key) ? [{ node, row }] : [];
    });
    if (!todo.length) return;
    void Promise.all(
      todo.map(async ({ node, row }) => {
        done.add(node.key);
        const doc = await queryClient.fetchQuery(elementQuery(row.id)).catch(() => null);
        const bound = soleSubject(doc?.json)?.boundAttribute;
        if (!bound || !row.subject) return false;
        const subject = await queryClient.fetchQuery(elementQuery(row.subject)).catch(() => null);
        const attribute = ((subject?.json as { attributes?: { id?: string; name?: string }[] } | undefined)?.attributes ?? []).find(
          (a) => a?.id === bound,
        )?.name;
        if (!attribute) return false;
        const entity = forest.byId.get(row.subject);
        node.secondary = processSecondary(row, entity ? entity.displayName || entity.name : undefined, attribute);
        return true;
      }),
    ).then((changed) => {
      if (changed.some(Boolean)) bump();
    });
  }, [forest, id, rows, version, queryClient]);

  // Each forest the tree commits, patched or built (the scale project times model.changed → tree updated with it).
  useLayoutEffect(() => {
    if (forest) perfStart("explorer:commit")({ nodes: forest.nodes.size });
  }, [forest]);

  // The first rows painted from the index (4.5, "first rows").
  const firstRows = useRef<ReturnType<typeof perfStart> | null>(null);
  if (!firstRows.current && rows.length > 0) firstRows.current = perfStart("explorer:first-rows");
  useLayoutEffect(() => {
    const end = firstRows.current;
    if (end && rows.length > 0) perfOnce("explorer:first-rows", () => end({ rows: rows.length }));
  }, [rows]);

  // Right after the first paint, the table summaries of every database, in the background (4.2).
  const tablesStarted = useRef(false);
  useEffect(() => {
    if (!indexRows || tablesStarted.current) return;
    tablesStarted.current = true;
    prefetchAllTables(queryClient, indexRows);
  }, [indexRows, queryClient]);

  const others = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of presence) {
      if (p.connectionId === realtime.connectionId || !p.elementId) continue;
      const list = map.get(p.elementId);
      const who = p.displayName || p.user;
      if (!list) map.set(p.elementId, [who]);
      else if (!list.includes(who)) list.push(who);
    }
    return map;
  }, [presence, realtime.connectionId]);
  // The "n people here" roll-up on collapsed containers (1.10).
  const peopleHere = useMemo(() => (forest && others.size ? presenceCounts(forest, others) : new Map<string, number>()), [forest, others]);
  const favorites = useEditor(store, (s) => s.explorer.favorites);
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const onToggleFavorite = useCallback(
    (key: string) => {
      const x = forest ? nodeOf(forest, key)?.id : undefined;
      if (x) store.getState().toggleFavorite(x);
    },
    [forest, store],
  );

  const selected = useMemo(() => new Set(own), [own]);
  const keyIndex = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r, i) => map.set(r.key, i));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rows is spliced in place; the version re-runs it
  }, [rows, version]);
  const active = activeKey !== null ? (keyIndex.get(activeKey) ?? 0) : 0;

  const rowHeight = useMemo(() => densityRowHeight(), []);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
    initialOffset: view.scroll,
  });
  useEffect(() => {
    const el = scrollRef.current;
    return () => {
      // The store's current view object: a filter change replaces it.
      if (el) store.getState().explorer.views[id].scroll = el.scrollTop;
    };
  }, [store, id, pending]);

  // ------------------------------------------------------------------ selection follows the active tab (1.0, 3.5)
  useEffect(() => {
    if (!forest || !followSelection || selection.length !== 1 || cache.current.filtering) return;
    const key = placeIn(forest, id, selection[0]);
    if (!key || forest.nodes.get(key)?.explorer !== id) return;
    let added = false;
    for (const k of pathOf(forest, key).slice(0, -1))
      if (!k.startsWith("@") || forest.nodes.get(k)?.type !== "root")
        if (!view.expanded.has(k)) {
          view.expanded.add(k);
          added = true;
        }
    if (added) rebuild();
    setActiveKey(key);
  }, [forest, selection, followSelection, id, view, rebuild, filteringNow]);
  // A row made active by a pointer click is on screen already: scrolling to it would move another row under the
  // pointer between the two clicks of a double click.
  const pointerActive = useRef<string | null>(null);
  useEffect(() => {
    if (activeKey === null) return;
    if (pointerActive.current === activeKey) {
      pointerActive.current = null;
      return;
    }
    pointerActive.current = null;
    const i = keyIndex.get(activeKey);
    if (i !== undefined) virtualizer.scrollToIndex(i, { align: "auto" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scroll only when the active row changes
  }, [activeKey]);

  // ------------------------------------------------------------------ related highlighting (1.9)
  // A selected table or column (explorerItem) takes the place of the element selection: its "mapped by" rows (1.3).
  const explorerItem = useEditor(store, (s) => s.explorerItem);
  const selectedKey = forest && selection.length === 1 ? (placeIn(forest, id, selection[0]) ?? forest.place.get(selection[0])) : undefined;
  const focusKey = forest && explorerItem && forest.nodes.has(explorerItem) ? explorerItem : selectedKey;
  const related = useMemo(() => (forest && highlight && focusKey ? relatedKeys(forest, focusKey) : new Set<string>()), [forest, highlight, focusKey]);
  const onCanvasCount = useMemo(
    () => (forest && canvasMembers.size ? canvasCounts(forest, canvasMembers) : new Map<string, number>()),
    [forest, canvasMembers],
  );
  const relatedCount = useMemo(() => (forest && related.size ? relatedCounts(forest, related) : new Map<string, number>()), [forest, related]);
  // The commit that paints a new highlight (the scale project times selection -> related rows highlighted with it).
  useLayoutEffect(() => {
    if (related.size) perfStart("explorer:highlight")({ related: related.size });
  }, [related]);

  // ------------------------------------------------------------------ expand and collapse
  /** Adds a row's children from its element's document: the cached one when it is the version the index lists, else
   * read again (a renamed state or attribute never shows stale). */
  const loadDocument = useCallback(
    async (f: Forest, key: string, node: TreeNode) => {
      const id = node.id!;
      const hash = f.byId.get(id)?.hash;
      const cached = queryClient.getQueryData<ElementDocument>(keys.element(id));
      const doc = cached && (!hash || cached.hash === hash) ? cached : await queryClient.fetchQuery({ ...elementQuery(id), staleTime: 0 });
      // A lifecycle row says Subject.attribute: the attribute's name is in the subject's document.
      const sole = node.kind === "process" ? soleSubject(doc.json) : undefined;
      let attribute: string | undefined;
      if (sole?.boundAttribute && sole.entity) {
        const subject = await queryClient.fetchQuery(elementQuery(sole.entity)).catch(() => null);
        const list = ((subject?.json as { attributes?: { id?: string; name?: string }[] } | undefined)?.attributes ?? []).filter(Boolean);
        attribute = list.find((a) => a.id === sole.boundAttribute)?.name;
      }
      // The library parts a process names (a guard, an action or a gate policy that its document does not define).
      let libraries: LibraryDoc[] = [];
      if (node.kind === "process" && libraryPartIds(doc.json).length) {
        const rows = [...f.byId.values()].filter((r) => r.kind === "process" && r.use === "library" && r.id !== id);
        const docs = await Promise.all(rows.map((r) => queryClient.fetchQuery(elementQuery(r.id)).catch(() => null)));
        libraries = rows.flatMap((r, i) => (docs[i] ? [{ id: r.id, name: r.displayName || r.name, json: docs[i]!.json }] : []));
      }
      documentChildren(f, key, doc, attribute, libraries);
    },
    [queryClient],
  );
  /** Adds a table row's children (1.3): its detail (E5f, else the database read) as Columns, keys and indexes. */
  const loadTable = useCallback(
    async (f: Forest, key: string, node: TreeNode, database: string) => {
      const [view, extras] = await Promise.all([
        queryClient.fetchQuery(tableDetailQuery(database, node.table!.key)),
        loadTableExtras(queryClient, database, node).catch(() => ({})),
      ]);
      if (view) tableChildren(f, key, view, extras);
      loadedTables.add(node);
    },
    [queryClient],
  );
  const expand = useCallback(
    async (key: string) => {
      if (!forest) return;
      const node = nodeOf(forest, key);
      if (!node || !isExpandable(forest, key)) return;
      const database = tableDatabaseOf(forest, key, node);
      if (database || needsDocument(forest, key)) {
        setLoading((s) => new Set(s).add(key));
        try {
          if (database) await loadTable(forest, key, node, database);
          else await loadDocument(forest, key, node);
        } catch {
          // The row expands with the children the index answers.
        } finally {
          setLoading((s) => {
            const next = new Set(s);
            next.delete(key);
            return next;
          });
        }
      }
      const { rows: list, open: set, forest: shown } = cache.current;
      // A new forest arrived while the children were read (a save elsewhere, the table summaries read again): the rows on
      // screen are its rows, and the children just added belong to the old one, so they must not be spliced in. The row is
      // marked open and the rows are made again from the new forest, whose expanded rows read their children again.
      if (shown !== forest) {
        set.add(key);
        rebuild();
        return;
      }
      const i = list.findIndex((r) => r.key === key);
      if (set.has(key) || i < 0) return;
      set.add(key);
      expandAt(forest, list, i, set);
      bump();
    },
    [forest, loadDocument, loadTable, rebuild],
  );
  // A new forest (a rebuild, such as the one adding a chart's diagram causes, or a patch that replaced a changed row)
  // has no document children on the rows it made: every expanded row that takes them (a process's States and Events,
  // an entity's Attributes, an enum's Members) gets them again from its document, read again when it changed. An
  // expanded table gets its Columns, keys and indexes again from its detail (a table stored as a file, or a part added,
  // rebuilds the forest; without this the row stays expanded with nothing under it).
  const forestNow = useRef(forest);
  forestNow.current = forest;
  const reloading = useRef(new Set<string>());
  const failedDocs = useRef(new WeakSet<TreeNode>());
  useEffect(() => {
    if (!forest || cache.current.filtering) return;
    const tables = rows.flatMap((r) => {
      const node = open.has(r.key) ? nodeOf(forest, r.key) : undefined;
      return node && tableDatabaseOf(forest, r.key, node) ? [r.key] : [];
    });
    const todo = [...rowsNeedingDocuments(forest, rows, open), ...tables].filter((key) => {
      const node = nodeOf(forest, key);
      return !reloading.current.has(key) && !!node && !failedDocs.current.has(node);
    });
    if (!todo.length) return;
    void Promise.all(
      todo.map(async (key) => {
        const node = nodeOf(forest, key)!;
        const database = tableDatabaseOf(forest, key, node);
        reloading.current.add(key);
        try {
          if (database) await loadTable(forest, key, node, database);
          else await loadDocument(forest, key, node);
          return true;
        } catch {
          failedDocs.current.add(node);
          return false;
        } finally {
          reloading.current.delete(key);
        }
      }),
    ).then((done) => {
      if (done.some(Boolean) && forestNow.current === forest) rebuild();
    });
  }, [forest, rows, open, loadDocument, loadTable, rebuild]);
  const collapse = useCallback((key: string) => {
    const { rows: list, open: set } = cache.current;
    const i = list.findIndex((r) => r.key === key);
    if (!set.has(key) || i < 0) return;
    set.delete(key);
    collapseAt(list, i);
    bump();
  }, []);
  const toggle = useCallback((key: string) => (cache.current.open.has(key) ? collapse(key) : void expand(key)), [expand, collapse]);
  const expandAll = useCallback(
    (key: string) => {
      if (!forest) return;
      const stack = [key];
      for (let guard = 0; stack.length && guard < 20_000; guard++) {
        const k = stack.pop()!;
        if (!isExpandable(forest, k)) continue;
        cache.current.open.add(k);
        const node = forest.nodes.get(k);
        if (node && (node.type === "element" || node.type === "table")) continue;
        stack.push(...childKeys(forest, k));
      }
      rebuild();
    },
    [forest, rebuild],
  );
  const collapseAll = useCallback(() => {
    view.expanded.clear();
    rebuild();
  }, [view, rebuild]);

  // ------------------------------------------------------------------ selection (1.8; kinds mix since 2026-12-11)
  const kindOf = useCallback((key: string) => (forest ? nodeOf(forest, key)?.kind : undefined), [forest]);
  const idOf = useCallback(
    (key: string) => {
      const node = forest ? nodeOf(forest, key) : undefined;
      return node?.home && node.id && forest?.byId.has(node.id) ? node.id : undefined;
    },
    [forest],
  );
  const selectKeys = useCallback(
    (keys: string[]) => {
      const ids = keys.map(idOf).filter((x): x is string => !!x);
      select(ids);
    },
    [idOf, select],
  );

  /** A single click ("click"), or Enter, a double click and the menu's Open ("open"): an element with an editor
   * opens pinned in its editor tab on "open", and in the preview tab on a click while an editor tab shows (3.6). */
  const openRow = useCallback(
    (key: string, how: "click" | "open" = "click") => {
      if (!forest) return;
      const node = nodeOf(forest, key);
      if (!node) return;
      // A state, event or scenario row of the Processes explorer opens its process's editor on that tab (6.1).
      const tab = node.explorer === "processes" ? tabOfRow(node.kind) : null;
      if (tab) {
        let up: string | undefined = node.parent;
        while (up && forest.nodes.get(up)?.kind !== "process") up = forest.nodes.get(up)?.parent;
        const process = up ? forest.nodes.get(up)?.id : undefined;
        const summary = process ? (forest.byId.get(process) as ElementSummary | undefined) : undefined;
        if (summary) {
          // A library has no editor: select it and point the inspector at the part.
          if (!hasEditor("process", summary)) {
            selectIn([summary.id], node.pointer ?? null, pinned ? id : undefined);
            return;
          }
          if (node.kind === "scenario" && node.id) select([node.id]);
          // A guard, action or gate: the Transitions tab, on the first transition that uses it (the tab alone when none does).
          const toTransition = (node.kind === "guard" || node.kind === "action" || node.kind === "gate") && node.transition;
          focusProcess(
            summary.id,
            toTransition ? "transitions" : tab,
            toTransition ? node.transition! : node.kind === "scenario" || node.kind === "state" || node.kind === "event" ? (node.id ?? null) : null,
          );
          store.getState().updateEditors((e) => openTab(setView(e, "process", tab), { id: summary.id, kind: "process" }, { pin: how === "open" }));
          return;
        }
      }
      // A participant row opens its scenario's editor on the Participants tab.
      if (node.kind === "participant") {
        let up: string | undefined = node.parent;
        while (up && forest.nodes.get(up)?.kind !== "scenario") up = forest.nodes.get(up)?.parent;
        const scenario = up ? forest.nodes.get(up)?.id : undefined;
        const summary = scenario ? (forest.byId.get(scenario) as ElementSummary | undefined) : undefined;
        if (summary) {
          store.getState().updateEditors((e) => openTab(setView(e, "scenario", "participants"), { id: summary.id, kind: "scenario" }, { pin: how === "open" }));
          select([summary.id]);
          return;
        }
      }
      const targetId = node.target ? forest.nodes.get(node.target)?.id : undefined;
      // Opening (not a click, which only selects) makes the element a recent one (3.3).
      const opened = targetId ?? node.id;
      if (how === "open" && opened && forest.byId.has(opened)) store.getState().noteRecent(opened);
      if (targetId && forest.byId.has(targetId)) {
        reveal(forest.byId.get(targetId) as ElementSummary);
        return;
      }
      if (node.type === "domain" && node.id && forest.byId.has(node.id)) {
        // The domain editor (1.11): General, Tags, Categories; pinned on Open (Enter, a double click, the menu).
        openEditor(forest.byId.get(node.id) as ElementSummary, how === "open");
        return;
      }
      // A table is the same thing by every path: a click shows the TABLE in the inspector (by its key, a file or not), and
      // the Database screen follows when it shows that database; opening it (Enter, a double click, the menu's Open) shows it
      // in its table editor (every table has one).
      const database = node.type === "table" && node.table ? databaseOf(forest, key) : undefined;
      if (database && node.table) {
        if (how === "open") {
          if (node.id && forest.byId.has(node.id)) store.getState().noteRecent(node.id);
          openTableEditor(store, database, node.table.key, { explorerItem: key });
          return;
        }
        const s = store.getState();
        // An editor in front follows the click (the preview tab), as it does for an element row.
        if (s.editors.active !== null) {
          openTableEditor(store, database, node.table.key, { explorerItem: key, pin: false });
          return;
        }
        s.inspectTable({ database, key: node.table.key, column: null }, key);
        if (s.workspace === "database" && s.activeDatabase === database) s.setDatabaseTable(node.table.key);
        return;
      }
      // A row under a table (a column, a key, an index, a check, a foreign key pointing at it): the inspector shows it alone;
      // opening it (or its folder) shows the table editor on its tab with it picked.
      if (node.part && (node.type === "item" || how === "open") && tableRows.openPart(forest, key, how)) return;
      if (node.id && forest.byId.has(node.id) && node.home) {
        const summary = forest.byId.get(node.id) as ElementSummary;
        if (how === "open" && hasEditor(summary.kind, summary)) openEditor(summary, true);
        else if (hasEditor(summary.kind, summary) && store.getState().editors.active !== null) openEditor(summary, false);
        else reveal(summary);
        return;
      }
      // A table or a column is selected in place: its "mapped by" rows are highlighted in the Domain model (1.3).
      if (node.type === "table" || (node.type === "item" && node.attribute !== undefined)) {
        store.getState().setExplorerItem(key);
        return;
      }
      toggle(key);
    },
    [forest, reveal, toggle, openEditor, store, select, selectIn, pinned, id, tableRows],
  );
  /** A double click: opens the row pinned (as Enter does). A folder, a schema or a database only toggles, which the
   * first click did already (a table's part folder also opens the table editor on its tab); a domain opens its editor
   * without toggling again. */
  const doubleClickRow = useCallback(
    (key: string) => {
      if (!forest) return;
      const node = nodeOf(forest, key);
      if (node?.type === "folder" && node.part) {
        tableRows.openPart(forest, key, "open");
        return;
      }
      const type = node?.type;
      if (type === "folder" || type === "group" || type === "schema" || type === "database") return;
      openRow(key, "open");
    },
    [forest, openRow, tableRows],
  );
  /** The browser's dblclick: ignored when the second click already handled the double click, which it does unless
   * the two clicks came without a click before (a synthetic double click). */
  const onRowDoubleClick = useCallback(
    (key: string) => {
      if (performance.now() - rowClicks.doubled < DOUBLE_CLICK_MS) return;
      openRow(key, "open");
    },
    [openRow],
  );

  /** True when a plain click at `now` may be the second click of a double click on the last clicked row. A folder, a
   * schema or a database has no double-click action, so every click on one toggles it, however fast. */
  const awaitsSecondClick = useCallback(
    (now: number) => {
      if (!forest || !rowClicks.key || rowClicks.explorer !== id || now - rowClicks.at >= DOUBLE_CLICK_MS) return false;
      const firstType = nodeOf(forest, rowClicks.key)?.type;
      return !(firstType === "folder" || firstType === "group" || firstType === "schema" || firstType === "database");
    },
    [forest, id],
  );
  /** The second click of a double click, whatever is under the pointer now: the first click may have grown the strip
   * above the tree or moved the tree, so the second one can land on something that is not a row. Caught on the way down
   * (the capture phase) at the explorer, it opens the first row and goes no further. */
  const onSectionClickCapture = useCallback(
    (e: MouseEvent) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      // Only the browser's own second click counts here (detail 2): a fresh single click that happens to land where
      // the last row was, after a search narrowed the tree, is a plain click on the row now there.
      if (e.detail < 2) return;
      const now = performance.now();
      if (!awaitsSecondClick(now)) return;
      if (Math.abs(e.clientX - rowClicks.x) > DOUBLE_CLICK_SLOP || Math.abs(e.clientY - rowClicks.y) > DOUBLE_CLICK_SLOP) return;
      e.stopPropagation();
      const first = rowClicks.key;
      rowClicks.at = 0;
      rowClicks.doubled = now;
      doubleClickRow(first);
    },
    [awaitsSecondClick, doubleClickRow],
  );

  const onRowClick = useCallback(
    (key: string, e: MouseEvent) => {
      if (!forest) return;
      const plain = !e.ctrlKey && !e.metaKey && !e.shiftKey;
      const now = performance.now();
      if (plain && awaitsSecondClick(now)) {
        // The second click of a double click on the same row, even when its element was re-rendered in between or it
        // moved away from the first click's place (a click where the first one was is caught by the explorer first).
        const inPlace = Math.abs(e.clientX - rowClicks.x) <= DOUBLE_CLICK_SLOP && Math.abs(e.clientY - rowClicks.y) <= DOUBLE_CLICK_SLOP;
        if (rowClicks.key === key || (e.detail >= 2 && inPlace)) {
          const first = rowClicks.key;
          rowClicks.at = 0;
          rowClicks.doubled = now;
          doubleClickRow(first);
          return;
        }
      }
      Object.assign(rowClicks, { explorer: id, key: plain ? key : "", at: now, x: e.clientX, y: e.clientY });
      pointerActive.current = key;
      setActiveKey(key);
      const node = nodeOf(forest, key);
      if (!node) return;
      const elementId = idOf(key);
      if ((e.ctrlKey || e.metaKey) && elementId) {
        select(toggleSelected(own, elementId));
        setAnchorKey(key);
        return;
      }
      if (e.shiftKey && elementId && anchorKey) {
        const from = keyIndex.get(anchorKey) ?? 0;
        const to = keyIndex.get(key) ?? 0;
        selectKeys(rangeKeys(cache.current.rows, from, to, (r) => nodeOf(forest, r.key)?.type));
        return;
      }
      setAnchorKey(key);
      if (node.type === "folder" || node.type === "group" || node.type === "schema") toggle(key);
      else if (node.type === "domain" || node.type === "database") {
        toggle(key);
        if (elementId) select([elementId]);
      } else openRow(key);
    },
    [forest, id, idOf, own, select, anchorKey, keyIndex, selectKeys, toggle, openRow, doubleClickRow, awaitsSecondClick],
  );

  // ------------------------------------------------------------------ menus
  const targetOf = useCallback(
    (key: string): MenuTarget | null => {
      const node = forest ? nodeOf(forest, key) : undefined;
      if (!node || !forest) return null;
      // An entity has a table through its binding: a loaded table node, else the bound table's own row (tables load with their database).
      const linked =
        node.kind === "entity" ? !!node.id && ((forest.related.tablesOf.get(node.id)?.length ?? 0) > 0 || !!boundTableRow(forest, node.id)) : false;
      const element = idOf(key);
      const domainGroup = node.type === "group" && !!node.id && forest.byId.get(node.id)?.kind === "package";
      const creates = node.type === "group" && !domainGroup && (key === NOT_IN_DOMAIN_KEY || node.explorer !== "domain-model");
      return {
        type: node.type,
        kind: node.kind,
        element: !!element,
        linked,
        favorite: !!element && favoriteSet.has(element),
        domainGroup,
        explorer: creates || domainGroup ? node.explorer : undefined,
        processDiagram: node.kind === "diagram" && !!element && isProcessDiagram(forest.byId.get(element)),
        home: node.explorer,
        designed: node.type === "table" && !!element && !!node.table,
        part: node.part?.kind,
        incoming: !!node.partTable || key.endsWith("/referenced-by"),
      };
    },
    [forest, idOf, favoriteSet],
  );
  const openMenu = useCallback(
    (key: string, at: { x: number; y: number }) => {
      if (!forest) return;
      const id = idOf(key);
      const keys = id && selected.has(id) && own.length > 1 ? own.map((s) => forest.place.get(s)).filter((k): k is string => !!k) : [key];
      if (id && !selected.has(id)) select([id]);
      const targets = keys.map(targetOf).filter((t): t is MenuTarget => !!t);
      const title = keys.length > 1 ? `${keys.length} selected` : (nodeOf(forest, key)?.label ?? "");
      setMenu({ ...at, title, items: canEdit ? menuFor(targets) : viewOnlyItems(menuFor(targets)), keys, forest });
    },
    [forest, idOf, selected, own, select, targetOf, canEdit],
  );
  const onContextMenu = useCallback(
    (key: string, e: MouseEvent) => {
      e.preventDefault();
      setActiveKey(key);
      openMenu(key, { x: e.clientX, y: e.clientY });
    },
    [openMenu],
  );
  const menuAtRow = (key: string) => {
    const el = document.getElementById(domIdOf(id, key));
    const box = el?.getBoundingClientRect();
    openMenu(key, { x: (box?.left ?? 0) + 24, y: (box?.bottom ?? 0) - 4 });
  };

  const namesOf = (ids: readonly string[]) => new Map(ids.map((x) => [x, forest?.byId.get(x)?.name ?? x]));
  const kindsOf = (ids: readonly string[]) => new Map(ids.map((x) => [x, forest?.byId.get(x)?.kind ?? ""]));

  /** Add to diagram, and Add with related… at a depth (1.8): entities, relationships (with their ends), and the
   * relationships between everything then on the active diagram. */
  const activeDiagram = useEditor(store, (s) => s.activeDiagram);
  const diagramOpen = activeDiagram && !activeDiagram.startsWith("pkg:") ? activeDiagram : null;
  const addTo = async (ids: readonly string[], depth: number) => {
    const s = store.getState();
    if (!forest) return;
    if (!diagramOpen) {
      s.notify("Open a diagram first: a domain's view already shows all of its entities.", "error");
      return;
    }
    const lookup = relationsIn(forest);
    const kind = (x: string) => forest.byId.get(x)?.kind;
    const relations = ids.filter((x) => kind(x) === "relation");
    const start = [...ids.filter((x) => kind(x) === "entity"), ...relations.flatMap((r) => lookup.endsOf(r) ?? [])];
    const entities = depth > 0 ? relatedWithin(start, depth, lookup) : start;
    const added = await addToDiagram(services, diagramOpen, { entities, relations, lookup });
    const name = forest.byId.get(diagramOpen)?.name ?? "the diagram";
    s.notify(added.length ? `Added ${added.length === 1 ? "1 element" : `${added.length} elements`} to ${name}.` : `Already on ${name}.`);
    if (start[0]) s.requestCenter(start[0]);
  };

  const run = (action: MenuActionId, keys: string[], opened: Forest | null = forest) => {
    if (!forest) return;
    const parts = opened ?? forest;
    if (action.startsWith("type:")) {
      const ids = keys.map(idOf).filter((x): x is string => !!x);
      select(ids.slice(0, 1));
      if (store.getState().workspace !== "reference-data") openWorkspace("reference-data");
      store.getState().requestTypeAction({ action: action.slice(5), ids });
      return;
    }
    if (isStorageAction(action))
      return runStorageAction(
        store,
        action,
        keys.map(idOf).filter((x): x is string => !!x),
        (x) => forest.byId.get(x)?.kind,
      );
    if (action.startsWith("new-db:")) {
      const database = databaseOf(forest, keys[0]);
      if (database) store.getState().requestNewDatabaseObject({ kind: action.slice(7) as DatabaseObjectKind, database, schema: schemaNameOf(forest, keys[0]) });
      return;
    }
    if (action.startsWith("new-part:")) {
      void tableRows.newPart(parts, keys[0], action.slice(9) as TablePartKind);
      return;
    }
    if (action.startsWith("new:")) {
      const kind = action.slice(4) as CreateKind;
      // New scenario… from a process's row or its Scenarios folder starts on that process.
      const source = kind === "scenario" ? (processOfKey(forest, keys[0]) ?? undefined) : undefined;
      store.getState().requestNew({ kind, domain: domainOfKey(forest, keys[0]), ...(source ? { source } : {}) });
      return;
    }
    const key = keys[0];
    const node = nodeOf(forest, key);
    const ids = keys.map(idOf).filter((x): x is string => !!x);
    switch (action) {
      case "open":
        openRow(key, "open");
        break;
      case "search-in-domain":
        if (node?.id) setFilter({ ...filter, domain: node.id });
        searchRef.current?.focus();
        break;
      case "favorite":
        for (const x of ids) store.getState().toggleFavorite(x);
        break;
      case "open-database":
        if (node?.id) openDatabase(node.id);
        break;
      case "rename-part":
        setRenaming(key);
        break;
      case "delete-part":
        void tableRows.deletePart(parts, key);
        break;
      case "show-in-database": {
        const database = databaseOf(forest, key);
        if (database && node?.table) openTable(database, node.table.key);
        break;
      }
      case "show-on-canvas": {
        const target = ids[0];
        if (!target) break;
        const row = forest.byId.get(target);
        if (canvasMembers.has(target)) openWorkspace("entities");
        else if (row?.kind === "entity" && row.package) openDiagram(`pkg:${row.package}`);
        else {
          store.getState().notify(`${row?.name ?? "The element"} is not on the canvas. Add it to a diagram first.`, "error");
          break;
        }
        select(ids);
        store.getState().requestCenter(target);
        break;
      }
      case "add-to-diagram":
        void addTo(ids, 0);
        break;
      case "add-with-related":
        setAddingRelated(ids);
        break;
      case "where-used":
        if (ids[0]) store.getState().showReferences(ids[0]);
        break;
      case "go-to-table": {
        const table = node?.id ? forest.related.tablesOf.get(node.id)?.[0] : undefined;
        if (table) {
          store.getState().setSidebar("databases");
          // The table itself, by its key (a file or not), as a click on its row shows it.
          const t = forest.nodes.get(table);
          const database = databaseOf(forest, table);
          if (t?.table && database) store.getState().inspectTable({ database, key: t.table.key, column: null }, table);
          else if (t?.id) select([t.id]);
        } else {
          // The database's tables are not loaded yet: the bound table's file, by its id, which is its key.
          const row = node?.id ? boundTableRow(forest, node.id) : undefined;
          if (row?.database) {
            store.getState().setSidebar("databases");
            store.getState().inspectTable({ database: row.database, key: row.id, column: null }, null);
          }
        }
        break;
      }
      case "go-to-ends": {
        const end = node?.id ? forest.related.endsOf.get(node.id)?.[0] : undefined;
        if (end) select([end]);
        break;
      }
      case "duplicate":
        if (ids[0]) void actions.duplicate(ids[0]);
        break;
      case "select-all":
        selectKeys([...childKeys(forest, key)]);
        break;
      case "expand-all":
        expandAll(key);
        break;
      case "move":
        setMoving(ids);
        break;
      case "apply-stereotype":
      case "tag":
      case "set-category":
        if (ids.length) setMarking({ kind: action === "apply-stereotype" ? "stereotype" : action === "tag" ? "tag" : "category", ids });
        break;
      case "promote":
        if (ids[0]) setPromoting(ids[0]);
        break;
      case "edit-seed-data":
        if (ids[0] && forest.byId.has(ids[0])) openSeedData(forest.byId.get(ids[0]) as ElementSummary);
        break;
      case "import-seed-csv":
        if (ids[0] && forest.byId.has(ids[0])) void importSeedCsv(forest.byId.get(ids[0]) as ElementSummary);
        break;
      case "export-seeds": {
        const domain = ids[0] ? forest.byId.get(ids[0]) : undefined;
        exportSeeds(domain ? { id: domain.id, name: domain.name } : undefined);
        break;
      }
      case "import-seeds":
        setImportingSeeds(true);
        break;
      case "export-rows":
      case "import-rows":
        setRowsDialog({ mode: action === "export-rows" ? "export" : "import", domain: node?.type === "domain" && node.id ? node.id : null });
        break;
      case "open-as-table": {
        // A kind folder opens its kind in its domain; a domain opens its most common kind (the table's Kind list changes it).
        const domain = node?.type === "domain" && node.id ? node.id : domainOfKey(forest, key);
        // The table of a domain reads the domains under it too, so a domain that holds only sub-domains opens their most common kind.
        const within = domain ? new Set(domainsUnder([...forest.byId.values()], domain)) : null;
        const members = [...forest.byId.values()].filter((r) => (!within || (r.package !== null && within.has(r.package))) && ROW_KINDS.has(r.kind));
        const first =
          node?.type === "folder"
            ? childKeys(forest, key)
                .map((k) => nodeOf(forest, k)?.id)
                .find((id) => id && forest.byId.has(id))
            : undefined;
        const counts = new Map<string, number>();
        for (const r of members) counts.set(rowKindOf(r), (counts.get(rowKindOf(r)) ?? 0) + 1);
        const common = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
        const kind = first ? rowKindOf(forest.byId.get(first) as ElementSummary) : node?.type === "folder" && node.kind ? node.kind : common;
        if (kind) store.getState().updateEditors((e) => openTab(e, openTableTarget({ domain, kind, list: "" }), { pin: true }));
        break;
      }
      case "find-replace":
        setFinding(
          node?.type === "root"
            ? { scope: "model" }
            : node?.type === "domain" && node.id && ids.length <= 1
              ? { scope: "domain", domain: node.id }
              : { scope: "selection", ids },
        );
        break;
      case "rename":
        setRenaming(key);
        break;
      case "delete":
        if (ids.length === 1 && forest.byId.get(ids[0])?.kind === "process") setDeletingProcess(ids[0]);
        else if (ids.length) void actions.remove(ids, namesOf(ids));
        break;
      case "open-new-tab": {
        const row = ids[0] ? forest.byId.get(ids[0]) : undefined;
        if (row) store.getState().updateEditors((e) => openTab(e, { id: row.id, kind: row.kind as "process" }, { pin: true }));
        break;
      }
      case "verify-scenarios":
        if (ids[0]) void verifyProcess(ids[0]);
        break;
      case "export-xstate":
        if (ids[0]) void exportXState(ids[0]);
        break;
      case "import-xstate":
        setImportingInto({ domain: node?.id && forest.byId.get(node.id)?.kind === "package" ? node.id : null });
        break;
      case "simulate": {
        // Simulate (6.1): the process editor, pinned, on its Chart tab with the simulation panel shown.
        const row = ids[0] ? forest.byId.get(ids[0]) : undefined;
        if (row?.kind === "process") {
          requestSimulation(row.id);
          focusProcess(row.id, "chart", null, "simulate");
          openEditor(row as ElementSummary, true);
        }
        break;
      }
    }
  };

  /** Verify scenarios (6.1): runs verify and shows the result in the Output panel. */
  const verifyProcess = async (process: string) => {
    const s = store.getState();
    const name = forest?.byId.get(process)?.name ?? process;
    try {
      const result = await verifyScenarios(process);
      const [head, ...rest] = verifyLines(name, result);
      s.log(result.passed ? "success" : "error", head);
      for (const line of rest) s.log(line.trimStart().startsWith("✓") ? "info" : "error", line);
      s.setBottomTab("output");
      s.notify(head, result.passed ? undefined : "error");
    } catch (e) {
      s.notify(`Verify failed: ${(e as Error).message}`, "error");
    }
  };

  /** Export XState (6.1): downloads the process's statechart config. */
  const exportXState = async (process: string) => {
    const name = forest?.byId.get(process)?.name ?? "process";
    try {
      const text = await exportProcess(process);
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${name}.xstate.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      store.getState().notify(`Exported ${name}.`);
    } catch (e) {
      store.getState().notify(`Export failed: ${(e as Error).message}`, "error");
    }
  };

  /** Delete a process and its scenarios, in one batch. */
  const deleteProcess = async (process: string) => {
    if (!forest) return;
    // Its scenarios and its diagram (the statechart's arrangement) go with it, in the same batch.
    const scenarioIds = [...forest.byId.values()].filter((r) => (r.kind === "scenario" || r.kind === "diagram") && r.process === process).map((r) => r.id);
    const docs = await Promise.all([process, ...scenarioIds].map((x) => queryClient.fetchQuery({ ...elementQuery(x), staleTime: 0 })));
    const [own, ...scenarios] = docs;
    const ops = deleteProcessOps(
      { id: process, hash: own.hash },
      scenarios.map((d, i) => ({ id: scenarioIds[i], hash: d.hash })),
    );
    const all = [process, ...scenarioIds];
    const before = ops.map((o) => docs[all.indexOf((o as { id: string }).id)]?.json as Record<string, unknown>);
    const failed = await commit(`Delete ${forest.byId.get(process)?.name ?? "process"}`, ops, before);
    if (failed) store.getState().notify(`Not deleted: ${failed}`, "error");
    else select([]);
  };

  // ------------------------------------------------------------------ keyboard (3.4)
  const keyRows = useCallback(
    (): KeyRow[] =>
      forest
        ? cache.current.rows.map((r) => {
            const node = forest.nodes.get(r.key);
            return {
              key: r.key,
              depth: r.depth,
              label: node?.label ?? "",
              kind: node?.kind,
              expandable: isExpandable(forest, r.key),
              expanded: cache.current.open.has(r.key),
            };
          })
        : [],
    [forest],
  );
  const apply = (a: TreeAction) => {
    const list = cache.current.rows;
    if (a.type === "move") {
      const key = list[a.index]?.key;
      if (!key) return;
      setActiveKey(key);
      if (a.extend) {
        const from = keyIndex.get(anchorKey ?? activeKey ?? key) ?? a.index;
        selectKeys(rangeKeys(list, from, a.index, (r) => (forest ? nodeOf(forest, r.key)?.type : undefined)));
      } else setAnchorKey(key);
      return;
    }
    const key = "index" in a ? list[a.index]?.key : undefined;
    if (a.type === "expand" && key) void expand(key);
    else if (a.type === "collapse" && key) collapse(key);
    else if (a.type === "expand-siblings" && key && forest) {
      const parent = forest.parent.get(key);
      for (const k of parent ? childKeys(forest, parent) : []) if (isExpandable(forest, k)) cache.current.open.add(k);
      rebuild();
    } else if (a.type === "open" && key) openRow(key, "open");
    else if (a.type === "toggle-select" && key) {
      const id = idOf(key);
      if (!id) return;
      select(toggleSelected(own, id));
    } else if (a.type === "rename" && canEdit && key && isRenamable(kindOf(key), forest?.nodes.get(key)?.explorer) && idOf(key)) setRenaming(key);
    else if (
      a.type === "rename" &&
      canEdit &&
      key &&
      forest?.nodes.get(key)?.part &&
      forest.nodes.get(key)?.type === "item" &&
      !forest.nodes.get(key)?.partTable
    )
      setRenaming(key);
    else if (a.type === "delete" && canEdit) {
      const ids = own.filter(
        (s) => forest?.byId.has(s) && (forest.nodes.get(forest.place.get(s) ?? "")?.explorer === id || (!!key && forest.nodes.get(key)?.id === s)),
      );
      if (ids.length === 1 && forest?.byId.get(ids[0])?.kind === "process") setDeletingProcess(ids[0]);
      else if (ids.length) void actions.remove(ids, namesOf(ids));
    } else if (a.type === "menu" && key) menuAtRow(key);
  };
  const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? 600) / rowHeight) - 1);
  const onKeyDown = useTreeKeyboard({ rows: keyRows, active, page, apply });

  // ------------------------------------------------------------------ drag to move to a domain
  const onDragStart = useCallback(
    (key: string, e: DragEvent) => {
      const id = idOf(key);
      if (!id) return;
      dragged.current = selected.has(id) ? own.filter((s) => isMovable(forest?.byId.get(s)?.kind)) : [id];
      e.dataTransfer.effectAllowed = "copyMove";
      e.dataTransfer.setData("text/plain", dragged.current.join(","));
      // Onto the canvas (3.5): the entities and relationships among the dragged rows.
      const onCanvas = dragged.current.filter((x) => ["entity", "relation"].includes(forest?.byId.get(x)?.kind ?? ""));
      if (onCanvas.length) e.dataTransfer.setData(ELEMENTS_MIME, JSON.stringify(onCanvas));
    },
    [idOf, selected, own, forest],
  );
  const dropTargetOf = useCallback(
    (key: string): string | null | undefined => {
      if (!forest || !dragged.current.length) return undefined;
      const node = nodeOf(forest, key);
      if (key === NOT_IN_DOMAIN) return null;
      if (node?.type !== "domain" || !node.id || !forest.byId.has(node.id)) return undefined;
      // Not into itself or one of its own sub-domains.
      for (let k: string | undefined = key, guard = 0; k && guard < 256; k = forest.parent.get(k), guard++) {
        const n = forest.nodes.get(k);
        if (n?.id && dragged.current.includes(n.id)) return undefined;
      }
      return node.id;
    },
    [forest],
  );
  const onDragOver = useCallback(
    (key: string, e: DragEvent) => {
      if (dropTargetOf(key) === undefined) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropKey(key);
    },
    [dropTargetOf],
  );
  const onDrop = useCallback(
    (key: string, e: DragEvent) => {
      const target = dropTargetOf(key);
      setDropKey(null);
      if (target === undefined) return;
      e.preventDefault();
      const ids = dragged.current;
      dragged.current = [];
      void actions.move(ids, new Map(ids.map((x) => [x, forest?.byId.get(x)?.kind ?? ""])), target);
    },
    [dropTargetOf, actions, forest],
  );

  const onRename = useCallback(
    (key: string, name: string | null) => {
      setRenaming(null);
      const id = idOf(key);
      const node = forest?.nodes.get(key);
      if (forest && node?.part && node.type === "item" && name && name !== node.label) void tableRows.renameRow(forest, key, name);
      else if (forest && node?.type === "table" && name && name !== node.label) void tableRows.renameTable(forest, key, name);
      else if (id && name && name !== node?.label) void actions.rename(id, name);
    },
    [idOf, forest, actions, tableRows],
  );

  // ------------------------------------------------------------------ render
  const setFilter = (next: ExplorerFilter) => store.getState().setExplorerFilter(id, next);
  const title = EXPLORER_LABELS[id];
  const activeRow = rows[active];
  // Read ahead (EX 3.5, 4.2): the focused row after 300 ms; with the General-mode editor showing, the rows beside it.
  const focusPrefetch = useDelayedPrefetch();
  const readAhead = useQueryClient();
  const following = useEditor(store, (s) => activeTab(s.editors)?.follow === true);
  useEffect(() => {
    const idAt = (i: number) => {
      const row = rows[i];
      const node = row && forest ? nodeOf(forest, row.key) : undefined;
      return node ? readAheadIdOf(node) : undefined;
    };
    const own = idAt(active);
    if (own) focusPrefetch.start(own);
    else focusPrefetch.cancel();
    if (!following) return;
    for (const i of [active - 1, active + 1]) {
      const next = idAt(i);
      if (next) prefetchElement(readAhead, next);
    }
  }, [active, rows, forest, following, focusPrefetch, readAhead]);
  const shown = cache.current.shown;
  // The highlight follows the answer shown, so the rows re-render once per answer, not once per keystroke.
  const shownText = cache.current.answer?.filter.text;
  const query = useMemo(() => (shownText ? parseQuery(shownText) : undefined), [shownText]);

  // The search box's keys (3.1): Enter moves to the first match, Down into the tree, Esc clears and reveals the selection.
  const focusTree = () => scrollRef.current?.focus();
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!activeKey && rows[0]) setActiveKey(rows[0].key);
      focusTree();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const matched = new Set(answer?.ids ?? []);
      const first = rows.find((r) => {
        const node = forest?.nodes.get(r.key);
        return !!node && ((!!node.id && matched.has(node.id)) || matched.has(r.key));
      });
      if (first) setActiveKey(first.key);
      focusTree();
    } else if (e.key === "Escape" && filter.text) {
      e.preventDefault();
      e.stopPropagation();
      setFilter({ ...filter, text: "" });
      focusTree();
    }
  };
  const onSectionKey = (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !(target instanceof HTMLInputElement) && !(target instanceof HTMLTextAreaElement)) {
      e.preventDefault();
      searchRef.current?.focus();
    }
  };

  return (
    <section
      aria-label={`${title} explorer`}
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-surface"
      data-testid={`explorer-${id}`}
      onKeyDown={onSectionKey}
      onClickCapture={onSectionClickCapture}
    >
      <ExplorerHeader
        id={id}
        title={title}
        totals={forest?.headers[id] ?? ""}
        pinned={pinned}
        pinnedId={pinnedId}
        highlight={highlight}
        referenceFlat={referenceFlat}
        onCollapseAll={collapseAll}
        onExportSeeds={() => exportSeeds()}
        onImportSeeds={() => setImportingSeeds(true)}
        onWholeModel={wholeModel}
        database={
          id === "databases" && forest
            ? ((selection[0] && forest.byId.get(selection[0])?.kind === "database" ? selection[0] : undefined) ??
              (selection[0] && forest.byId.get(selection[0])?.database) ??
              (activeRow ? databaseOf(forest, activeRow.key) : undefined) ??
              null)
            : null
        }
        onNewInDatabase={(kind, database) => store.getState().requestNewDatabaseObject({ kind, database })}
        onNew={(kind) => {
          const key = selection[0] && forest ? forest.place.get(selection[0]) : undefined;
          const current = forest && key && forest.nodes.get(key)?.explorer === id ? domainOfKey(forest, key) : null;
          store.getState().requestNew({ kind, domain: startDomain(kind, current) });
        }}
      />
      <FilterBar id={id} filter={filter} rows={indexRows} setFilter={setFilter} inputRef={searchRef} onKeyDown={onSearchKey} />
      {forest && !cache.current.filtering ? <FavoritesStrip forest={forest} id={id} onOpen={(key) => openRow(key, "open")} /> : null}
      {pending ? (
        <div className="p-2">
          <Spinner label="Loading the model" />
        </div>
      ) : error ? (
        <EmptyState title="The model index could not be loaded">{error.message}</EmptyState>
      ) : rows.length === 0 ? (
        <div data-testid="explorer-empty" data-filter={cache.current.answer ? cache.current.answer.filter.text : undefined}>
          <EmptyState title={cache.current.filtering ? "Nothing matches the search" : `Nothing in ${title} yet`}>
            {cache.current.filtering || pending || error ? null : <CreateButtons kinds={EXPLORER_CREATE[id]} testid="explorer-create" />}
          </EmptyState>
        </div>
      ) : (
        <div
          ref={scrollRef}
          role="tree"
          aria-label={title}
          aria-multiselectable="true"
          tabIndex={0}
          aria-activedescendant={activeRow ? domIdOf(id, activeRow.key) : undefined}
          onKeyDown={onKeyDown}
          onDragLeave={() => setDropKey(null)}
          className="min-h-0 flex-1 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
          data-testid="explorer-tree"
          data-filter={cache.current.answer ? cache.current.answer.filter.text : undefined}
        >
          <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
            {forest
              ? virtualizer.getVirtualItems().map((item) => {
                  const row = rows[item.index];
                  const node = nodeOf(forest, row.key) as TreeNode;
                  const { pos, size } = positionOf(forest, row.key);
                  const elementId = node.home && node.id ? node.id : undefined;
                  return (
                    <TreeRow
                      key={row.key}
                      node={node}
                      secondary={node.secondary}
                      domId={domIdOf(id, row.key)}
                      depth={row.depth}
                      pos={pos}
                      size={size}
                      expandable={isExpandable(forest, row.key)}
                      expanded={open.has(row.key)}
                      shown={shown?.get(row.key)}
                      search={query}
                      selected={(!!elementId && selected.has(elementId)) || row.key === explorerItem}
                      active={item.index === active}
                      related={related.has(row.key)}
                      onCanvas={!!elementId && canvasMembers.has(elementId)}
                      onCanvasCount={onCanvasCount.get(row.key) ?? 0}
                      relatedCount={relatedCount.get(row.key) ?? 0}
                      draft={!!elementId && !!drafts[elementId]}
                      presence={elementId ? others.get(elementId) : undefined}
                      peopleHere={peopleHere.get(row.key) ?? 0}
                      favorite={elementId && forest.byId.has(elementId) ? favoriteSet.has(elementId) : undefined}
                      onToggleFavorite={onToggleFavorite}
                      loading={loading.has(row.key)}
                      renaming={renaming === row.key}
                      dropTarget={dropKey === row.key}
                      draggable={canEdit && !!elementId && isMovable(node.kind) && forest.byId.has(elementId)}
                      rowHeight={item.size}
                      style={{ position: "absolute", top: 0, left: 0, right: 0, height: item.size, transform: `translateY(${item.start}px)` }}
                      onRowClick={onRowClick}
                      onRowDoubleClick={onRowDoubleClick}
                      onToggle={toggle}
                      onContextMenu={onContextMenu}
                      onRename={onRename}
                      onDragStart={onDragStart}
                      onDragOver={onDragOver}
                      onDrop={onDrop}
                    />
                  );
                })
              : null}
          </div>
        </div>
      )}
      {answer ? <AlsoMatches id={id} answer={answer} filter={filter} /> : null}
      <RowMenu
        menu={menu}
        onClose={() => setMenu(null)}
        onRun={(action) => {
          const keys = menu?.keys ?? [];
          setMenu(null);
          run(action, keys, menu?.forest);
        }}
      />
      {forest ? (
        <>
          <ImportSeedsDialog open={importingSeeds} onOpenChange={setImportingSeeds} />
          {rowsDialog ? <RowsDialogs forest={forest} request={rowsDialog} onClose={() => setRowsDialog(null)} /> : null}
          {finding ? <FindReplaceDialog scope={finding} onClose={() => setFinding(null)} /> : null}
          {importingCsv ? <ImportCsvDialog open onOpenChange={(o) => !o && setImportingCsv(null)} seed={importingCsv} /> : null}
          {marking ? <MarkDialog forest={forest} request={marking} onClose={() => setMarking(null)} /> : null}
          {promoting ? (
            <PromoteDialog
              id={promoting}
              onClose={() => setPromoting(null)}
              onDone={(entity) => {
                setPromoting(null);
                select([entity]);
              }}
            />
          ) : null}
          <MoveDialog
            forest={forest}
            ids={moving}
            onClose={() => setMoving(null)}
            onMove={(domain) => {
              const ids = moving ?? [];
              setMoving(null);
              void actions.move(ids, kindsOf(ids), domain);
            }}
          />
          <AddRelatedDialog
            names={addingRelated ? addingRelated.map((x) => namesOf([x]).get(x)!) : null}
            diagram={diagramOpen ? (forest.byId.get(diagramOpen)?.name ?? "the diagram") : null}
            onClose={() => setAddingRelated(null)}
            onAdd={(depth) => {
              const ids = addingRelated ?? [];
              setAddingRelated(null);
              void addTo(ids, depth);
            }}
          />
          {importingInto ? <ImportXStateDialog domain={importingInto.domain} forest={forest} onClose={() => setImportingInto(null)} /> : null}
          {deletingProcess ? (
            <DeleteProcessDialog
              name={namesOf([deletingProcess]).get(deletingProcess)!}
              scenarios={[...forest.byId.values()].filter((r) => r.kind === "scenario" && r.process === deletingProcess).length}
              onClose={() => setDeletingProcess(null)}
              onDelete={() => {
                const target = deletingProcess;
                setDeletingProcess(null);
                void deleteProcess(target);
              }}
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/** Table rows whose detail children were added, per node (as document children are, tree.ts `needsDocument`): a rebuilt
 * forest makes new nodes and starts over, a patched one keeps the rows it did not replace. */
const loadedTables = new WeakSet<TreeNode>();
/** The database of a table row whose detail children are still to be added, or undefined (loaded, or not a table row). */
function tableDatabaseOf(forest: Forest, key: string, node: TreeNode): string | undefined {
  return node.load === "table" && node.table && !loadedTables.has(node) ? databaseOf(forest, key) : undefined;
}
/** The process rows whose Subject.attribute secondary text was read, per forest. */
const labelledProcesses = new WeakMap<Forest, Set<string>>();

const NOT_IN_DOMAIN_KEY = "@domain-model/not-in-domain";

const domIdOf = (explorer: string, key: string) => `tree-${explorer}-${key.replace(/[^A-Za-z0-9_-]/g, "_")}`;

function ExplorerHeader(props: {
  id: ExplorerId;
  title: string;
  totals: string;
  pinned: boolean;
  pinnedId: ExplorerId | null;
  highlight: boolean;
  referenceFlat: boolean;
  onCollapseAll: () => void;
  onNew: (kind: CreateKind) => void;
  /** The database the New menu's database actions (New schema…, New table…, … New SQL object…) add to (a database row or a
   * row inside one), if any. */
  database?: string | null;
  onNewInDatabase?: (kind: DatabaseObjectKind, database: string) => void;
  onExportSeeds: () => void;
  onImportSeeds: () => void;
  onWholeModel: (action: WholeModelAction) => void;
}) {
  const { store } = useServices();
  const canEdit = useCanEdit();
  const others = EXPLORERS.filter((e) => e !== props.id);
  return (
    <header className="flex h-6 shrink-0 items-center gap-2 border-b border-default px-2" data-testid="explorer-header">
      <h2 className="text-11 font-semibold uppercase tracking-wide text-secondary">{props.title}</h2>
      <ContentLocaleChip />
      {/* The first count (the domains, the processes...) fits the header; the full totals are in the tooltip. */}
      <span className="min-w-0 flex-1 truncate text-11 text-secondary" data-testid="explorer-totals" title={props.totals}>
        {shortTotals(props.totals)}
      </span>
      {canEdit ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" label={`New in ${props.title}`} title="New…" data-testid="explorer-new">
              <Plus />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {EXPLORER_CREATE[props.id].map((kind) => (
              <DropdownMenuItem key={kind} onSelect={() => props.onNew(kind)}>
                {CREATE_LABELS[kind]}
              </DropdownMenuItem>
            ))}
            {props.id === "domain-model" ? <StorageNewMenuItems /> : null}
            {props.database
              ? DATABASE_CREATE.map((kind) => (
                  <DropdownMenuItem key={kind} onSelect={() => props.onNewInDatabase?.(kind, props.database!)} data-testid={`explorer-new-${kind}`}>
                    {DATABASE_CREATE_LABELS[kind]}
                  </DropdownMenuItem>
                ))
              : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" label={`${props.title} actions`} data-testid="explorer-header-menu">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={props.onCollapseAll}>Collapse all</DropdownMenuItem>
          <DropdownMenuSeparator />
          {props.pinned || props.pinnedId ? (
            <DropdownMenuItem onSelect={() => store.getState().pinExplorer(null)}>Unpin the second explorer</DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuLabel>Pin beside…</DropdownMenuLabel>
              {others.map((e) => (
                <DropdownMenuItem key={e} onSelect={() => store.getState().pinExplorer(e)}>
                  {EXPLORER_LABELS[e]}
                </DropdownMenuItem>
              ))}
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem checked={props.highlight} onCheckedChange={(on) => store.getState().setHighlightRelated(!!on)}>
            Highlight related elements
          </DropdownMenuCheckboxItem>
          {props.id === "domain-model" ? (
            <>
              <DropdownMenuSeparator />
              {WHOLE_MODEL_ACTIONS.filter((action) => canEdit || action === "export-rows").map((action) => (
                <DropdownMenuItem key={action} onSelect={() => props.onWholeModel(action)} data-testid={`explorer-${action}`}>
                  {WHOLE_MODEL_LABELS[action]}
                </DropdownMenuItem>
              ))}
            </>
          ) : null}
          {props.id === "reference-data" ? (
            <DropdownMenuCheckboxItem
              checked={props.referenceFlat}
              onCheckedChange={(on) => store.getState().setReferenceFlat(!!on)}
              data-testid="reference-flat"
            >
              Types A to Z (no categories)
            </DropdownMenuCheckboxItem>
          ) : null}
          {props.id === "reference-data" ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={props.onExportSeeds} data-testid="export-all-seeds">
                Export all seed data
              </DropdownMenuItem>
              {canEdit ? (
                <DropdownMenuItem onSelect={props.onImportSeeds} data-testid="import-seeds">
                  Import seed data…
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {props.pinned ? null : <PanelToggle panel="explorer" />}
    </header>
  );
}

/**
 * Below the filtered tree (3.1): the matches in the other explorers and in Settings, each a button that goes there
 * with the same search; and a line while table names are still loading (the filter re-runs when they land).
 */
function AlsoMatches({ id, answer, filter }: { id: ExplorerId; answer: FilterResult; filter: ExplorerFilter }) {
  const { store } = useServices();
  const { openSettings } = useEditorNavigation();
  const others = SEARCH_PLACES.filter((p) => p !== id && answer.counts[p] > 0);
  if (!others.length && !answer.tablesLoading) return null;
  const go = (place: SearchPlace) => {
    if (place === "settings") {
      openSettings("tags");
      return;
    }
    store.getState().setExplorerFilter(place, { ...filter });
    store.getState().setSidebar(place);
  };
  return (
    <div className="flex flex-col gap-1 border-t border-default p-2 text-12 text-secondary" data-testid="explorer-also" aria-label="Also matches">
      {others.length ? (
        <div className="flex flex-wrap items-center gap-1">
          <span>Also</span>
          {others.map((p) => (
            <button
              key={p}
              type="button"
              className="rounded-control px-1 text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => go(p)}
              data-testid={`explorer-also-${p}`}
            >
              {answer.counts[p].toLocaleString("en-US")} in {p === "settings" ? "Settings" : EXPLORER_LABELS[p]}
            </button>
          ))}
        </div>
      ) : null}
      {answer.tablesLoading ? <span data-testid="explorer-tables-loading">Table names still loading</span> : null}
    </div>
  );
}

/** The kinds present in the model, or in one domain and the domains under it, for the rows dialogs (seeds have their own CSV, on
 * the reference type). */
function RowsDialogs({ forest, request, onClose }: { forest: Forest; request: { mode: "export" | "import"; domain: string | null }; onClose(): void }) {
  const present = new Set<string>();
  const within = request.domain ? new Set(domainsUnder([...forest.byId.values()], request.domain)) : null;
  for (const row of forest.byId.values()) if ((!within || (row.package != null && within.has(row.package))) && row.kind !== "seed") present.add(row.kind);
  const kinds = [...present].sort();
  const domain = request.domain ? forest.byId.get(request.domain) : undefined;
  return request.mode === "export" ? (
    <ExportRowsDialog kinds={kinds} domain={domain ? { id: domain.id, name: domain.name } : null} onClose={onClose} />
  ) : (
    <ImportRowsDialog kinds={kinds} onClose={onClose} />
  );
}

/** The first count that is not zero ("2 domains · 8 entities" gives "2 domains"; "0 types · 12 rows" gives "12 rows"); the header's tooltip has them all. */
function shortTotals(totals: string): string {
  const parts = totals.split(" · ");
  return parts.find((part) => !/^0\b/.test(part)) ?? parts[0] ?? "";
}
