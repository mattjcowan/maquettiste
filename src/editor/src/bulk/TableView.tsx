// The table view of many elements (bulk-editing-design.md section 4), an editor tab opened from a kind folder's or a domain's
// Open as table: the element rows of one kind in that domain (or the whole model), or the rows of one of its lists, in the rows
// format, read in pages as the table scrolls. A column picker sets the columns read. Edited cells (typing, paste from a
// spreadsheet, fill down with Ctrl+D) wait as pending changes; Review changes runs the rows import's dry run, and Apply runs it
// as one batch and one undo step. A row whose element changed since it was read is refused.
import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Columns3, Loader2 } from "lucide-react";
import { keys, useIndex } from "@/api/queries";
import type { ElementSummary } from "@/api/types";
import * as endpoints from "@/api/endpoints";
import { useServices } from "@/app/context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Select } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/menu";
import { rowHeight } from "@/design/density";
import { retargetTab } from "@/editors/tabs";
import { listsOf } from "@/explorer/rows";
import { cn } from "@/lib/cn";
import { indexLookup } from "@/model/index";
import { fieldWords, KIND_LABELS } from "@/model/labels";
import { gridAction, parseDelimited, toTsv, type GridAction } from "@/workspaces/reference-data/rowsModel";
import { ROW_KINDS } from "@/explorer/menus";
import { applySets, canApply, PAGE_SIZE, previewSets, readRowsOfIds, rowKindOf, type RowSetJson, type SetsPreview } from "./rows";
import { KIND_FIELDS } from "./kindFields";
import { SetsPreviewView } from "./ReviewView";
import {
  afterModelChange,
  appendPage,
  domainsOfSignature,
  cellValue,
  columnType,
  editCell,
  fillDown,
  formatCell,
  parseCell,
  parseTableTabId,
  pasteEdits,
  MAX_SETS,
  pendingCells,
  pendingSets,
  readTablePage,
  refreshIds,
  rereadRows,
  rowKey,
  tableCursor,
  tableScope,
  tableTabId,
  type CellEdit,
  type Pending,
  type TableRow,
  type TableTarget,
} from "./table";
import { setTableState, tableState, type TableState } from "./tableStore";

/** Columns shown when a table first opens: the first ones of the row set, in the schema's order. */
const FIRST_COLUMNS = 6;
/**
 * Columns the first view leaves out (the column picker adds them): the domain is the table's own, an id says little, and an
 * element's name is the pinned first column already.
 */
const hiddenFirst = (column: string, list: string) => column === "package" || (!list && column === "name");
const LONG = new Set(["description", "rationale", "comment"]);
const widthOf = (column: string) => (LONG.has(column) ? 280 : 160);
const kindLabel = (kind: string) => (kind.startsWith("custom:") ? kind.slice(7) : (KIND_LABELS[kind as keyof typeof KIND_LABELS] ?? kind));

/** "Entities in Billing", "Entities: attributes in the whole model" */
export function tableTitle(t: TableTarget, domainName: string | null): string {
  return `${kindLabel(t.kind)}${t.list ? `: ${fieldWords(t.list).toLowerCase()}` : ""} in ${domainName ?? "the whole model"}`;
}

export function TableView({ tabKey, id }: { tabKey: string; id: string }) {
  const target = parseTableTabId(id);
  const services = useServices();
  const { store, queryClient } = services;
  const index = useIndex();
  const lookup = indexLookup(index.data);
  const domainName = target?.domain ? (lookup.byId.get(target.domain)?.name ?? null) : null;
  const kind = target?.kind;
  const domain = target?.domain ?? null;
  // A domain's table reads the domain and every domain under it, as Find and replace does; null reads the whole model. The
  // signature of its elements and domains changes with every save, create or delete there (an undo, a batch): the rows follow.
  const holds = useCallback((r: ElementSummary) => ROW_KINDS.has(r.kind) && rowKindOf(r) === kind, [kind]);
  const scope = useMemo(() => (index.data ? tableScope(index.data, domain, holds) : null), [index.data, domain, holds]);
  const domains = useMemo(() => scope?.domains ?? [domain], [scope, domain]);
  const watched = scope?.signature;
  /** The scope as the index cache holds it now: a read records it, so its own write (patched into the cache) is no outside change. */
  const scopeNow = useCallback(() => {
    const rows = queryClient.getQueryData<ElementSummary[]>(keys.index);
    return rows ? tableScope(rows, domain, holds) : null;
  }, [queryClient, domain, holds]);
  const kinds = useMemo(() => {
    const within = new Set(domains);
    const present = new Set<string>();
    for (const r of index.data ?? []) if ((!domain || (r.package !== null && within.has(r.package))) && ROW_KINDS.has(r.kind)) present.add(rowKindOf(r));
    return [...present].sort();
  }, [index.data, domains, domain]);
  const applying = useRef(false);

  const saved = tableState(tabKey);
  const [state, setState] = useState<TableState | null>(saved && saved.id === id ? saved : null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  // The latest state, for reads that finish later: they merge into it, never into the state they started from.
  const latest = useRef<TableState | null>(state);
  const update = useCallback(
    (next: TableState | null) => {
      latest.current = next;
      setState(next);
      setTableState(tabKey, next);
    },
    [tabKey],
  );

  /** Reads the first page with these columns (none: the first columns of the row set). */
  const start = useCallback(
    async (columns: string[] | null) => {
      if (!target) return;
      setError(null);
      setLoading(true);
      loadingRef.current = true;
      try {
        const at = scopeNow();
        const over = at?.domains ?? domains;
        const list = target.list ? { list: target.list } : {};
        // The columns of the whole row set: of the one domain, or of the kind in the whole model when the table spans several.
        const columnScope = target.domain && over.length === 1 ? { package: target.domain } : {};
        const every = (await endpoints.exportRowsPage(target.kind, { ...list, ...columnScope }, null, 1)).columns.filter((c) => !c.startsWith("@"));
        const picked = (columns ?? every.filter((c) => !hiddenFirst(c, target.list)).slice(0, FIRST_COLUMNS)).filter((c) => every.includes(c));
        const page = await readTablePage(over, tableCursor(0, null), PAGE_SIZE, (d, cursor, limit) =>
          endpoints.exportRowsPage(target.kind, { ...list, ...(d ? { package: d } : {}), fields: picked }, cursor, limit),
        );
        update({ id, allColumns: every, columns: picked, rows: page.rows, next: page.next, pending: new Map(), readAt: at?.signature, seen: at?.owners });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
        loadingRef.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, update, domains, scopeNow],
  );
  // The first read waits for the index: a domain's table needs the domains under it, and the signature its rows follow.
  const indexReady = !!index.data;
  useEffect(() => {
    if (indexReady && (!state || state.id !== id)) void start(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, indexReady]);

  const more = useCallback(async () => {
    const from = latest.current;
    if (!target || !from?.next || loadingRef.current) return;
    const cursor = from.next;
    loadingRef.current = true;
    setLoading(true);
    try {
      const list = target.list ? { list: target.list } : {};
      const page = await readTablePage(domains, cursor, PAGE_SIZE, (d, at, limit) =>
        endpoints.exportRowsPage(target.kind, { ...list, ...(d ? { package: d } : {}), fields: from.columns }, at, limit),
      );
      // Edits made while the page was read stay: only the rows and the next cursor change.
      const now = latest.current;
      if (now) update(appendPage(now, page, cursor));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  }, [target, update, domains]);

  const retarget = (next: TableTarget) => store.getState().updateEditors((e) => retargetTab(e, tabKey, tableTabId(next)));
  const pending: Pending = state?.pending ?? new Map();
  const changed = pendingCells(pending);
  const [review, setReview] = useState<{ preview: SetsPreview; sets: RowSetJson[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const fields = target && !target.list ? KIND_FIELDS[target.kind.startsWith("custom") ? "custom" : target.kind]?.fields : undefined;
  /**
   * Reads the loaded rows again by id, with the elements added since and without those removed; the pages read and the scroll
   * stay. Edits made meanwhile stay over the new values.
   */
  const refresh = useCallback(async () => {
    const now = latest.current;
    const at = scopeNow();
    if (!target || !now || !at || loadingRef.current) return;
    const list = target.list;
    loadingRef.current = true;
    setLoading(true);
    try {
      const loaded = now.rows.map((r) => String(list ? r["@parent"] : r["@id"]));
      const ids = refreshIds(loaded, now.seen ?? [], at.owners);
      const fresh = ids.length ? (await readRowsOfIds(target.kind, ids, { ...(list ? { list } : {}), fields: now.columns })).rows : [];
      const current = latest.current ?? now;
      const again = rereadRows(fresh, current.pending, list);
      update({ ...current, rows: again.rows, pending: again.pending, readAt: at.signature, seen: at.owners });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  }, [target, scopeNow, update]);
  const modelChange = state && watched !== undefined ? afterModelChange(state.readAt, watched, state.pending.size, applying.current || busy) : null;
  useEffect(() => {
    const now = latest.current;
    if (modelChange !== "read" || loadingRef.current || !now) return;
    // Other domains (one added or moved under this one): the pages follow the domains, so the table starts over; else the rows
    // read are read again in place.
    if (domainsOfSignature(now.readAt) !== domainsOfSignature(watched)) void start(now.columns);
    else void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelChange, watched, state?.readAt, loading]);

  if (!target) return null;
  const list = target.list;
  const columns = state?.columns ?? [];
  const rows = state?.rows ?? [];
  const setPending = (next: Pending) => latest.current && update({ ...latest.current, pending: next });
  const applyEdits = (edits: readonly CellEdit[]) => {
    const now = latest.current;
    if (!now) return;
    let next = now.pending;
    for (const e of edits) next = editCell(next, now.rows[e.row], rowKey(now.rows[e.row], list), e.column, e.value);
    setPending(next);
  };
  /** Typed text as a value of its column: the schema's type for a top-level member, else the type of a value read. */
  const parse = (text: string, row: TableRow, column: string) =>
    parseCell(text, cellValue(pending, row, rowKey(row, list), column), columnType(column, fields, rows));
  /** Reads the rows shown again (after a refused apply, say): new values and hashes, the pending edits kept over them. */
  const readAgain = async () => {
    const now = latest.current;
    if (!now) return;
    const at = scopeNow();
    setBusy(true);
    setError(null);
    try {
      const owners = [...new Set(now.rows.map((r) => String(list ? r["@parent"] : r["@id"])))];
      const fresh = await readRowsOfIds(target.kind, owners, { ...(list ? { list } : {}), fields: now.columns });
      const again = rereadRows(fresh.rows, latest.current?.pending ?? now.pending, list);
      update({ ...(latest.current ?? now), rows: again.rows, pending: again.pending, readAt: at?.signature, seen: at?.owners });
      if (again.dropped) store.getState().notify(`${again.dropped} edited ${again.dropped === 1 ? "row is" : "rows are"} gone; their edits were dropped.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const runReview = async () => {
    if (!state) return;
    setBusy(true);
    setError(null);
    try {
      const sets = pendingSets(target.kind, list, rows, pending);
      if (sets.length > MAX_SETS) {
        setError(`The edits touch ${sets.length} different sets of columns; one change takes ${MAX_SETS}. Apply part of them first.`);
        return;
      }
      setReview({ preview: await previewSets(sets), sets });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    if (!state || !review) return;
    setBusy(true);
    applying.current = true;
    try {
      const n = review.preview.answer.changed + review.preview.answer.added;
      const outcome = await applySets(
        services,
        `Edit ${n} ${n === 1 ? "row" : "rows"} of ${kindLabel(target.kind).toLowerCase()}`,
        review.sets,
        review.preview.changing,
      );
      if (!outcome.ok) {
        setError(`${outcome.reason} Read again keeps your edits.`);
        setReview(null);
        return;
      }
      store.getState().notify(`Applied: ${outcome.summary}.`);
      setReview(null);
      // The applied rows are read again in place; the index cache already holds this change, so it is no outside change.
      if (latest.current) update({ ...latest.current, pending: new Map() });
      await refresh();
    } finally {
      applying.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={tableTitle(target, domainName)} data-testid="table-view">
      <div className="flex min-h-8 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-default px-2 py-1 text-12">
        <span className="font-semibold">{domainName ?? "Whole model"}</span>
        <Select
          aria-label="Kind"
          className="h-6 w-40 min-w-32 shrink-0"
          value={target.kind}
          disabled={changed > 0}
          title={changed > 0 ? "Review or discard the changes first" : undefined}
          onChange={(e) => retarget({ ...target, kind: e.target.value, list: "" })}
          data-testid="table-kind"
        >
          {[...new Set([target.kind, ...kinds])].map((k) => (
            <option key={k} value={k}>
              {kindLabel(k)}
            </option>
          ))}
        </Select>
        <Select
          aria-label="List"
          className="h-6 w-40 min-w-32 shrink-0"
          value={list}
          disabled={changed > 0}
          title={changed > 0 ? "Review or discard the changes first" : undefined}
          onChange={(e) => retarget({ ...target, list: e.target.value })}
          data-testid="table-list"
        >
          <option value="">The elements</option>
          {listsOf(target.kind.startsWith("custom") ? "custom" : target.kind).map((l) => (
            <option key={l} value={l}>
              {fieldWords(l)}
            </option>
          ))}
        </Select>
        <ColumnPicker all={state?.allColumns ?? []} picked={columns} disabled={!state || changed > 0} onChange={(next) => void start(next)} />
        <span className="whitespace-nowrap text-secondary" data-testid="table-count">
          {rows.length} {rows.length === 1 ? "row" : "rows"}
          {state?.next ? ", more below" : ""}
        </span>
        {loading ? <Loader2 className="size-3.5 animate-spin text-secondary" aria-label="Reading rows" /> : null}
        <span className="ml-auto whitespace-nowrap text-secondary" data-testid="table-pending">
          {changed ? `${changed} ${changed === 1 ? "cell" : "cells"} changed` : ""}
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={!state || busy}
          title="Read the rows shown again; your edits stay over the new values"
          onClick={() => void readAgain()}
          data-testid="table-read-again"
        >
          Read again
        </Button>
        <Button size="sm" variant="ghost" disabled={!changed || busy} onClick={() => setPending(new Map())} data-testid="table-discard">
          Discard
        </Button>
        <Button size="sm" variant="primary" disabled={!changed || busy} onClick={() => void runReview()} data-testid="table-review">
          Review changes
        </Button>
      </div>
      {modelChange === "note" ? (
        <p role="status" className="border-b border-default px-2 py-1 text-12 text-secondary" data-testid="table-model-changed">
          The model changed. Read again keeps your edits.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="border-b border-default px-2 py-1 text-12 text-danger">
          {error}
        </p>
      ) : null}
      <Grid
        rows={rows}
        columns={columns}
        list={list}
        pending={pending}
        nameOf={(row) => {
          const owner = list ? String(row["@parent"] ?? "") : String(row["@id"] ?? "");
          return lookup.byId.get(owner)?.name ?? owner;
        }}
        parse={parse}
        onEdits={applyEdits}
        onNearEnd={() => void more()}
      />
      {review ? (
        <Dialog open onOpenChange={(o) => !o && setReview(null)}>
          <DialogContent wide title="Review changes" description="What applying the changed cells does. Applying is one change you can undo.">
            <div className="flex max-h-[60vh] flex-col gap-2 overflow-auto" data-testid="table-review-dialog">
              <SetsPreviewView preview={review.preview} />
              <ChangedRows answer={review.preview.answer} />
            </div>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setReview(null)}>Cancel</Button>
              <Button variant="primary" disabled={!canApply(review.preview.answer) || busy} onClick={() => void apply()} data-testid="table-apply">
                Apply
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  );
}

/** The changed rows of a preview: the element or item and the columns it changes. */
export function ChangedRows({ answer }: { answer: SetsPreview["answer"] }) {
  const rows = answer.rows.filter((r) => r.outcome !== "refused").slice(0, 200);
  if (!rows.length) return null;
  return (
    <table className="w-full text-left text-12">
      <thead>
        <tr className="text-secondary">
          <th className="pr-2 font-medium">Name</th>
          <th className="font-medium">Changes</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td className="pr-2 align-top">{r.name || r.id}</td>
            <td className="align-top font-mono text-11">{r.paths.join(", ")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The columns menu: each column checked or not; a change reads the rows again with the columns picked (at least one stays). */
function ColumnPicker({ all, picked, disabled, onChange }: { all: string[]; picked: string[]; disabled: boolean; onChange(next: string[]): void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" disabled={disabled} data-testid="table-columns">
          <Columns3 /> Columns
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 overflow-auto">
        {all.map((c) => (
          <DropdownMenuCheckboxItem
            key={c}
            checked={picked.includes(c)}
            disabled={picked.length === 1 && picked[0] === c}
            onCheckedChange={(on) => onChange(all.filter((x) => (x === c ? on : picked.includes(x))))}
            data-testid={`table-column-${c}`}
          >
            <span className="font-mono text-11">{c}</span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface Cell {
  row: number;
  col: number;
}

function Grid({
  rows,
  columns,
  list,
  pending,
  nameOf,
  parse,
  onEdits,
  onNearEnd,
}: {
  rows: TableRow[];
  columns: string[];
  list: string;
  pending: Pending;
  nameOf(row: TableRow): string;
  parse(text: string, row: TableRow, column: string): unknown;
  onEdits(edits: readonly CellEdit[]): void;
  onNearEnd(): void;
}) {
  const ROW_H = useMemo(() => rowHeight(), []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_H, overscan: 20 });
  const [active, setActive] = useState<Cell>({ row: 0, col: 0 });
  const [anchor, setAnchor] = useState<Cell | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const closing = useRef(false);
  const items = virtualizer.getVirtualItems();
  const last = items.at(-1)?.index ?? 0;
  useEffect(() => {
    if (rows.length && last >= rows.length - 40) onNearEnd();
  }, [last, rows.length, onNearEnd]);

  const valueAt = (r: number, column: string) => cellValue(pending, rows[r], rowKey(rows[r], list), column);
  const range = () => {
    const a = anchor ?? active;
    return { top: Math.min(a.row, active.row), bottom: Math.max(a.row, active.row), left: Math.min(a.col, active.col), right: Math.max(a.col, active.col) };
  };
  const inRange = (r: number, c: number) => {
    const g = range();
    return r >= g.top && r <= g.bottom && c >= g.left && c <= g.right;
  };
  const goTo = (cell: Cell, extend: boolean) => {
    const next = { row: Math.max(0, Math.min(rows.length - 1, cell.row)), col: Math.max(0, Math.min(columns.length - 1, cell.col)) };
    if (extend) setAnchor((a) => a ?? active);
    else setAnchor(null);
    setActive(next);
    virtualizer.scrollToIndex(next.row);
  };
  const commit = (text: string) => {
    const column = columns[active.col];
    if (column && rows[active.row]) onEdits([{ row: active.row, column, value: parse(text, rows[active.row], column) }]);
    setEditing(null);
  };
  const run = (action: GridAction) => {
    const g = range();
    switch (action.type) {
      case "move":
        goTo({ row: active.row + action.dr, col: active.col + action.dc }, action.extend);
        break;
      case "edit":
        setEditing(formatCell(valueAt(active.row, columns[active.col])));
        break;
      case "type":
        setEditing(action.text);
        break;
      case "commit":
        break;
      case "cancel":
        setEditing(null);
        break;
      case "clear": {
        const edits: CellEdit[] = [];
        for (let r = g.top; r <= g.bottom; r++) for (let c = g.left; c <= g.right; c++) edits.push({ row: r, column: columns[c], value: null });
        onEdits(edits);
        break;
      }
      case "duplicate":
        // Ctrl+D fills the range down from its first row, as spreadsheets do.
        onEdits(fillDown(rows, (row, column) => cellValue(pending, row, rowKey(row, list), column), columns.slice(g.left, g.right + 1), g.top, g.bottom));
        break;
      case "copy": {
        const matrix: string[][] = [];
        for (let r = g.top; r <= g.bottom; r++) matrix.push(columns.slice(g.left, g.right + 1).map((c) => formatCell(valueAt(r, c))));
        void navigator.clipboard?.writeText(toTsv(matrix)).catch(() => undefined);
        break;
      }
      default:
        break;
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editing !== null || !rows.length) return;
    const action = gridAction(e, false, { col: active.col, cols: columns.length });
    if (!action) return;
    e.preventDefault();
    run(action);
  };
  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    if (editing !== null || !rows.length) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    onEdits(pasteEdits(rows, columns, active, parseDelimited(text), parse));
  };
  const total = 200 + columns.reduce((n, c) => n + widthOf(c), 0);

  return (
    <div
      ref={scrollRef}
      role="grid"
      aria-label="Rows"
      aria-rowcount={rows.length + 1}
      aria-colcount={columns.length + 1}
      aria-multiselectable
      tabIndex={0}
      className="min-h-0 flex-1 overflow-auto outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent"
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      data-testid="table-grid"
    >
      <div style={{ width: total, minWidth: "100%" }}>
        <div role="row" className="sticky top-0 z-20 flex h-7 border-b border-default bg-app text-11 font-semibold text-secondary">
          <div role="columnheader" className="sticky left-0 z-10 w-[200px] shrink-0 bg-app px-1.5 leading-7">
            {list ? "Element" : "Name"}
          </div>
          {columns.map((c) => (
            <div key={c} role="columnheader" className="shrink-0 truncate px-1.5 font-mono leading-7" style={{ width: widthOf(c) }} title={c}>
              {c}
            </div>
          ))}
        </div>
        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
          {items.map((v) => {
            const row = rows[v.index];
            const r = v.index;
            const key = rowKey(row, list);
            const edited = pending.get(key);
            return (
              <div
                key={key}
                role="row"
                className="absolute left-0 flex border-b border-default text-12"
                style={{ top: 0, height: ROW_H, width: "100%", transform: `translateY(${v.start}px)` }}
                data-testid="table-row"
              >
                <div role="rowheader" className="sticky left-0 z-10 w-[200px] shrink-0 truncate bg-surface px-1.5 leading-6 text-secondary" title={nameOf(row)}>
                  {nameOf(row)}
                </div>
                {columns.map((c, ci) => {
                  const isActive = active.row === r && active.col === ci;
                  const text = formatCell(cellValue(pending, row, key, c));
                  const changed = !!edited && c in edited;
                  return (
                    <div
                      key={c}
                      role="gridcell"
                      aria-selected={inRange(r, ci)}
                      data-cell={`${r}:${c}`}
                      data-changed={changed || undefined}
                      title={text || undefined}
                      className={cn(
                        "shrink-0 truncate px-1.5 leading-6",
                        inRange(r, ci) && "bg-accent-subtle",
                        changed && "font-medium text-accent",
                        isActive && "ring-1 ring-inset ring-accent",
                      )}
                      style={{ width: widthOf(c) }}
                      onMouseDown={(e) => {
                        if (editing !== null) return;
                        e.preventDefault();
                        goTo({ row: r, col: ci }, e.shiftKey);
                        scrollRef.current?.focus();
                      }}
                      onDoubleClick={() => run({ type: "edit" })}
                    >
                      {isActive && editing !== null ? (
                        <input
                          autoFocus
                          aria-label={`${c} of ${nameOf(row)}`}
                          className="h-5 w-full rounded-[4px] border border-input bg-surface px-1 text-12"
                          value={editing}
                          onChange={(e) => setEditing(e.target.value)}
                          onKeyDown={(e) => {
                            const action = gridAction(e, true);
                            if (!action) return;
                            e.preventDefault();
                            e.stopPropagation();
                            // The key ends the edit: the blur that follows must not commit again (or commit a cancelled edit).
                            closing.current = true;
                            if (action.type === "cancel") setEditing(null);
                            else if (action.type === "commit") {
                              commit(e.currentTarget.value);
                              const move = action.move === "down" ? { row: r + 1, col: ci } : { row: r, col: ci + (action.move === "right" ? 1 : -1) };
                              goTo(move, false);
                            }
                            scrollRef.current?.focus();
                          }}
                          onBlur={(e) => {
                            if (closing.current) closing.current = false;
                            else commit(e.currentTarget.value);
                          }}
                        />
                      ) : (
                        text
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
