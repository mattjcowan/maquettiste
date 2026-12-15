// The Database screen's column editor: the selected table's resolved columns in a dense grid (name, type, length, precision,
// scale, native type, nullable, default, comment, description), each edit written to the table's file through the same path as
// the table inspector (useTableFile), so every committed cell is one save and one undo step. Arrow keys move, Enter or F2 edits (Enter again commits), Escape
// cancels, Tab moves right, Space toggles Null. Like the attribute grid, it selects many rows (click, Shift+click or Shift+arrows,
// Ctrl/Cmd+click, Escape clears), copies them (Ctrl+C, with a header line), pastes from a spreadsheet (Ctrl+V), moves them (Alt+Up,
// Alt+Down, the handle), duplicates them (Ctrl+D), adds a column (Ctrl+Enter) and deletes the selected columns (Ctrl+Delete); each
// of these is one write of the table's file, so one undo step. A column the file has no entry for is read-only here.
import { useCanEdit } from "@/api/access";
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, GripVertical, KeyRound, Link2, Plus, Trash2 } from "lucide-react";
import type { ColumnView, TableView } from "@/api/types";
import { useServices } from "@/app/context";
import { useEditor } from "@/state/store";
import { BUILTIN_TYPES } from "@/model/model";
import { cn } from "@/lib/cn";
import { newId } from "@/lib/ids";
import { Button, iconLabel } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { addTableColumn } from "@/editors/database/databaseDocs";
import {
  copyText,
  mapPaste,
  pasteNotice,
  readOnlyNotice,
  selectOne,
  selectRange,
  selectedRows,
  toggleRow,
  toggleTarget,
  type RowSelection,
} from "@/grids/gridOps";
import { columnEntryOf, columnText, physicalHint, type ColumnField } from "./columnEdits";
import { copiedCell, dragColumns, duplicateColumns, moveColumns, pasteColumns, setNullable, type ColumnPasteOutcome } from "./columnBulk";
import { planColumnsDelete, type ColumnsDeletePlan } from "./columnDelete";
import { useTableFile } from "./useTableFile";
import { tableKeyOf } from "@/search/engine";

type GridColumn = {
  key: ColumnField | "flags";
  label: string;
  title: string;
  width: string;
  kind: "flags" | "text" | "long" | "type" | "toggle";
  /** A physical cell: its hint says what the column's type is. */
  physical?: boolean;
};

export const GRID_COLUMNS: GridColumn[] = [
  { key: "flags", label: "", title: "Primary key or foreign key", width: "w-8", kind: "flags" },
  { key: "name", label: "Name", title: "The column name", width: "min-w-28", kind: "text" },
  { key: "type", label: "Type", title: "The column's built-in type", width: "w-24", kind: "type", physical: true },
  { key: "length", label: "Length", title: "The column's length", width: "w-14", kind: "text", physical: true },
  { key: "precision", label: "Prec.", title: "The column's precision", width: "w-12", kind: "text", physical: true },
  { key: "scale", label: "Scale", title: "The column's scale", width: "w-12", kind: "text", physical: true },
  {
    key: "nativeType",
    label: "Native",
    title: "The database's type: from the type map, or the one typed here (cleared, the type map's again)",
    width: "min-w-24",
    kind: "text",
    physical: true,
  },
  { key: "nullable", label: "Null", title: "Whether the column accepts nulls (click or Space toggles)", width: "w-10", kind: "toggle" },
  { key: "default", label: "Default", title: "The literal default", width: "min-w-20", kind: "text" },
  {
    key: "comment",
    label: "Comment",
    title: "The comment the database gets: an explicit comment, else (with the comments convention) the description",
    width: "min-w-32 max-w-64",
    kind: "text",
  },
  { key: "description", label: "Description", title: "What the column means; Shift+Enter adds a line", width: "min-w-40 max-w-80", kind: "long" },
];

const EDITABLE = (c: GridColumn) => c.kind === "text" || c.kind === "long" || c.kind === "type" || c.kind === "toggle";
const MONO = new Set<GridColumn["key"]>(["name", "type", "nativeType", "length", "precision", "scale"]);

export function ColumnPanel({ table, databaseId }: { table: TableView | null; databaseId: string | null }) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <section
      className={cn("flex shrink-0 flex-col border-t border-default bg-surface", collapsed ? "" : "max-h-[45%] min-h-24")}
      aria-label="Columns"
      data-testid="column-panel"
    >
      <div className="flex h-6 shrink-0 items-center gap-2 border-b border-default px-2 text-12">
        <span className="font-semibold">Columns</span>
        <span className="min-w-0 flex-1 truncate text-secondary" data-testid="column-panel-table">
          {table ? `${table.schema ? `${table.schema}.` : ""}${table.name} · ${table.columns.length} columns` : "Pick a table to edit its columns"}
        </span>
        <Button
          variant="ghost"
          size="icon-row"
          label={collapsed ? "Show columns" : "Hide columns"}
          onClick={() => setCollapsed((c) => !c)}
          data-testid="toggle-columns"
        >
          {collapsed ? <ChevronUp /> : <ChevronDown />}
        </Button>
      </div>
      {!collapsed && table && databaseId ? <ColumnGrid key={table.key} table={table} databaseId={databaseId} /> : null}
    </section>
  );
}

/** The grid of one table's columns: the Database screen's column panel, and the Columns tab of a designed table's editor. */
export function ColumnGrid({ table, databaseId }: { table: TableView; databaseId: string }) {
  const services = useServices();
  const { store } = services;
  const { write, writeTable, fileJson, busy } = useTableFile(table, databaseId);
  const columns = table.columns;
  // The row the inspector shows: the one picked here (a click, the arrow keys), none until then.
  const isThisTable = (shown: { key: string; database: string } | null) => !!shown && shown.database === databaseId && shown.key === table.key;
  const picked = useEditor(store, (s) => (s.inspectedTable && isThisTable(s.inspectedTable) ? s.inspectedTable.column : null));
  const [active, setActiveCell] = useState(() => ({
    row: Math.max(
      0,
      columns.findIndex((c) => c.key === picked),
    ),
    col: 1,
  }));
  // The column the active cell is on, by key: a column that moves (or a row added above it) keeps the cell.
  const activeKey = useRef<string | null>(columns[active.row]?.key ?? null);
  const setActive = (next: { row: number; col: number }) => {
    setActiveCell(next);
    const key = columns[next.row]?.key ?? null;
    activeKey.current = key;
    if (key === picked) return;
    // The table's editor shows the grid without the table inspected yet: the pick inspects it with that column.
    const shown = store.getState().inspectedTable;
    if (isThisTable(shown)) store.getState().inspectColumn(key);
    else store.getState().inspectTable({ database: databaseId, key: table.key, column: key }, tableKeyOf(databaseId, table.key));
  };
  const [editing, setEditing] = useState<{ value: string; select?: boolean } | null>(null);
  // The selected columns, by key (a selected column that moves stays selected); the active row alone until more are picked.
  const [selKeys, setSelKeys] = useState<{ anchor: string | null; keys: ReadonlySet<string> }>(() => {
    const key = columns[Math.max(0, active.row)]?.key ?? null;
    return { anchor: key, keys: new Set(key ? [key] : []) };
  });
  const sel: RowSelection = useMemo(() => {
    const at = new Map(columns.map((c, i) => [c.key, i]));
    const rows = new Set<number>();
    for (const k of selKeys.keys) if (at.has(k)) rows.add(at.get(k) as number);
    return { anchor: (selKeys.anchor !== null ? at.get(selKeys.anchor) : undefined) ?? active.row, rows };
  }, [selKeys, columns, active.row]);
  const setSel = (next: RowSelection) =>
    setSelKeys({
      anchor: columns[next.anchor]?.key ?? null,
      keys: new Set([...next.rows].map((r) => columns[r]?.key).filter((k): k is string => !!k)),
    });
  const selectKeys = (keys: readonly string[]) => setSelKeys({ anchor: keys[0] ?? null, keys: new Set(keys) });
  const canEdit = useCanEdit();
  const [dragging, setDragging] = useState(false);
  const dragFrom = useRef<number | null>(null);
  const [confirm, setConfirm] = useState<{ lines: string[]; warnings: string[]; count: number; run: () => void } | null>(null);
  const qc = useQueryClient();
  const notify = (text: string, error = false) => store.getState().notify(text, error ? "error" : "info");
  // The open editor as of now: a blur that follows a commit (the editor unmounting) must not commit twice.
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const gridRef = useRef<HTMLTableElement>(null);
  // What takes the focus once rendered: the active cell, or the editor just opened (a render that does not show it yet, on a busy
  // screen, leaves the request for the one that does).
  const pendingFocus = useRef<"cell" | "editor" | null>(null);

  // The columns refresh after a write is saved and read again, not at once. Until they do, a bulk key would act on rows that are
  // no longer where the grid shows them (hold Alt+Down, or Ctrl+D then Ctrl+Delete), so bulk keys wait: `flight` is set from the
  // start of a bulk action until the new columns arrive (or a moment after the write ended, for a write that changed nothing).
  const latest = useRef(columns);
  latest.current = columns;
  const flight = useRef<{ columns: readonly ColumnView[]; settled: boolean } | null>(null);
  const track = (work: Promise<unknown>) => {
    const f = { columns, settled: false };
    flight.current = f;
    void work.finally(() => {
      f.settled = true;
      if (latest.current !== f.columns) {
        if (flight.current === f) flight.current = null;
      } else setTimeout(() => (flight.current === f ? (flight.current = null) : undefined), 1500);
    });
  };
  const waiting = () => flight.current !== null;
  // A cell to open once its column is there (a new column's name).
  const pendingEdit = useRef<{ key: string; value: string } | null>(null);

  // After the columns change: the active cell follows its column, a new column's name opens, a bulk action may go on.
  useEffect(() => {
    if (flight.current?.settled && flight.current.columns !== columns) flight.current = null;
    const wanted = pendingEdit.current;
    const at = (key: string | null) => (key === null ? -1 : columns.findIndex((c) => c.key === key));
    if (wanted && at(wanted.key) >= 0) {
      pendingEdit.current = null;
      setActive({ row: at(wanted.key), col: 1 });
      selectKeys([wanted.key]);
      setEditing({ value: wanted.value, select: true });
      pendingFocus.current = "editor";
      return;
    }
    const row = at(activeKey.current);
    if (row >= 0 && row !== active.row) setActiveCell((a) => ({ ...a, row }));
    else if (row < 0 && active.row >= columns.length && columns.length) {
      activeKey.current = columns[columns.length - 1].key;
      setActiveCell((a) => ({ ...a, row: columns.length - 1 }));
    }
  }, [columns]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!pendingFocus.current || (pendingFocus.current === "editor" && !editing)) return;
    const cell = gridRef.current?.querySelector<HTMLElement>(`[data-cell="${active.row}:${active.col}"]`);
    const focusTarget = editing ? cell?.querySelector<HTMLElement>("input, select, textarea") : cell;
    if (!focusTarget) return;
    pendingFocus.current = null;
    focusTarget.focus();
    // The caret goes after the text, so typing over a cell continues the character that opened its editor.
    if (editing?.select && focusTarget instanceof HTMLInputElement) focusTarget.select();
    else if (focusTarget instanceof HTMLInputElement || focusTarget instanceof HTMLTextAreaElement)
      focusTarget.setSelectionRange(focusTarget.value.length, focusTarget.value.length);
  });

  const focusCell = (row: number, col: number, keepSelection = false) => {
    const at = Math.max(0, Math.min(columns.length - 1, row));
    setActive({ row: at, col: Math.max(0, Math.min(GRID_COLUMNS.length - 1, col)) });
    if (!keepSelection) setSel(selectOne(at));
    pendingFocus.current = "cell";
  };

  const keySet = (rows: number[]) => new Set(rows.map((r) => columns[r]?.key).filter((k): k is string => !!k));
  const chosen = () => selectedRows(sel, columns.length, active.row);
  const isChosen = (r: number) => sel.rows.size > 1 && sel.rows.has(r);
  /** The selected rows the file has an entry for (the others are read-only here). */
  const editable = (rows: number[]) => rows.filter((r) => !fileJson || columnEntryOf(fileJson, columns[r]));

  const addColumn = () => {
    if (!canEdit) return;
    if (waiting()) return;
    let made: { id: string; name: string } | null = null;
    const work = writeTable((doc) => {
      const id = addTableColumn(doc, newId);
      made = { id, name: String((doc.columns as { id: string; name?: string }[]).find((c) => c.id === id)?.name ?? "") };
    }).then((ok) => {
      const m = made as { id: string; name: string } | null;
      if (!ok || !m) return;
      // Its name opens once the grid shows it.
      pendingEdit.current = { key: m.id, value: m.name };
      activeKey.current = m.id;
    });
    track(work);
  };

  /** One column goes through the delete plan's dialog; several are planned together, confirmed when more goes, and written as one step. */
  const removeRows = (rows: number[]) => {
    if (!canEdit) return;
    if (!rows.length || waiting()) return;
    const list = editable(rows);
    if (list.length < rows.length) notify(readOnlyNotice("Delete", rows.length - list.length), true);
    if (!list.length) return;
    if (list.length === 1) {
      store.getState().requestPartDelete({ database: databaseId, key: table.key, part: { kind: "column", id: columns[list[0]].key } });
      return;
    }
    const gone = keySet(list);
    const label = `Delete ${list.length} columns of ${table.name}`;
    const survivor = [...columns.slice(0, list[0]).reverse(), ...columns.slice(list[0])].find((c) => !gone.has(c.key));
    const run = (plan: ColumnsDeletePlan) => {
      setConfirm(null);
      track(
        plan.commit().then((why) => {
          if (why !== null) return notify(`${label}: ${why}`, true);
          const more = plan.lines.length;
          notify(`Deleted ${list.length} columns of ${table.name}${more ? `, and ${more} more ${more === 1 ? "thing" : "things"} with them` : ""}.`);
          if (survivor) {
            activeKey.current = survivor.key;
            selectKeys([survivor.key]);
            pendingFocus.current = "cell";
          }
        }),
      );
    };
    track(
      planColumnsDelete(services, qc, { database: databaseId, key: table.key, columns: [...gone], label }, table).then((plan) => {
        if (typeof plan === "string") return notify(`${label}: ${plan}`, true);
        if (plan.lines.length || plan.warnings.length) setConfirm({ lines: plan.lines, warnings: plan.warnings, count: list.length, run: () => run(plan) });
        else run(plan);
      }),
    );
  };

  /** Alt+Up, Alt+Down: the selected columns move one place (the selection and the active cell stay on them). */
  const moveRows = (delta: -1 | 1) => {
    if (!canEdit) return;
    if (waiting()) return;
    const rows = chosen();
    const list = editable(rows);
    if (list.length < rows.length) notify(readOnlyNotice("Move", rows.length - list.length), true);
    const edge = list[delta < 0 ? 0 : list.length - 1];
    if (edge === undefined || edge + delta < 0 || edge + delta >= columns.length) return;
    const ids = keySet(list);
    track(writeTable((doc) => void moveColumns(doc, ids, delta)));
    pendingFocus.current = "cell";
  };

  /** A drop on row `to`: the selected rows go there (a dragged row that is not selected goes alone). */
  const dropOn = (to: number) => {
    const from = dragFrom.current;
    dragFrom.current = null;
    if (from === null || waiting()) return;
    const rows = editable(sel.rows.has(from) ? chosen() : [from]);
    const target = columns[to]?.key;
    if (!rows.length || !target || !editable([to]).length) return;
    const ids = keySet(rows);
    if (ids.has(target)) return;
    selectKeys([...ids]);
    track(writeTable((doc) => void dragColumns(doc, ids, target)));
    pendingFocus.current = "cell";
  };

  const duplicateRows = () => {
    if (!canEdit) return;
    if (waiting()) return;
    const rows = chosen();
    const list = editable(rows);
    if (list.length < rows.length) notify(readOnlyNotice("Duplicate", rows.length - list.length), true);
    if (!list.length) return;
    const ids = keySet(list);
    let made: string[] = [];
    track(
      writeTable((doc) => {
        made = duplicateColumns(doc, ids, newId);
      }).then((ok) => {
        if (!ok || !made.length) return;
        selectKeys(made);
        activeKey.current = made[0];
        pendingFocus.current = "cell";
      }),
    );
  };

  /** Space on Null over many rows: all yes, unless every one is yes already. */
  const toggleRows = () => {
    if (waiting()) return;
    const rows = chosen();
    const list = editable(rows);
    if (list.length < rows.length) notify(readOnlyNotice("Toggle", rows.length - list.length), true);
    const on = toggleTarget(list.map((r) => columns[r].nullable));
    const picked = list.map((r) => columns[r]);
    track(writeTable((doc) => void setNullable(doc, picked, on)));
  };

  const dataColumns = GRID_COLUMNS.filter((c) => c.key !== "flags") as (GridColumn & { key: ColumnField })[];

  const copyRows = () => {
    const rows = chosen();
    const text = copyText(
      dataColumns.map((c) => c.label),
      rows.map((r) => dataColumns.map((c) => copiedCell(columns[r], c.key, columnEntryOf(fileJson, columns[r])))),
    );
    const count = `${rows.length} ${rows.length === 1 ? "row" : "rows"}`;
    if (!navigator.clipboard) return notify("The clipboard is not available here.", true);
    navigator.clipboard.writeText(text).then(
      () => notify(`Copied ${count}.`),
      () => notify("The clipboard did not take the copy.", true),
    );
  };

  const onPaste = (e: ClipboardEvent<HTMLElement>) => {
    if (!canEdit) return;
    if (editing) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    if (waiting()) return;
    // Pasting from the Keys column (the first) starts at Name.
    const from = Math.max(0, active.col - 1);
    const paste = mapPaste(
      text,
      dataColumns.map((c) => ({ key: c.key, label: c.label })),
      from,
    );
    if (!paste.rows.length) return;
    let outcome: ColumnPasteOutcome = { changed: 0, added: 0, leftOut: 0, readOnly: 0, touched: [] };
    track(
      writeTable((doc) => {
        outcome = pasteColumns(doc, columns, active.row, paste, newId);
      }).then((ok) => {
        if (!ok) return;
        selectKeys(outcome.touched);
        const note = pasteNotice(outcome);
        notify(note.text, note.error);
      }),
    );
  };

  const valueOf = (column: ColumnView, key: GridColumn["key"]): string => (key === "flags" || key === "nullable" ? "" : columnText(column, key));

  const startEdit = (row: number, col: number, initial?: string) => {
    if (!canEdit) return;
    const gc = GRID_COLUMNS[col];
    const column = columns[row];
    if (!gc || !column || !EDITABLE(gc)) return;
    if (gc.kind === "toggle") {
      write(column, "nullable", !column.nullable);
      return;
    }
    setEditing({ value: initial ?? valueOf(column, gc.key) });
    pendingFocus.current = "editor";
  };

  const commit = (move: "down" | "right" | "left" | "none" | "blur", value = editingRef.current?.value) => {
    if (editingRef.current === null || value === undefined) return;
    editingRef.current = null;
    const gc = GRID_COLUMNS[active.col];
    const column = columns[active.row];
    setEditing(null);
    if (column && gc && EDITABLE(gc) && gc.key !== "flags" && gc.key !== "nullable" && value !== valueOf(column, gc.key)) write(column, gc.key, value);
    if (move === "down") focusCell(active.row + 1, active.col);
    else if (move === "right") focusCell(active.row, active.col + 1);
    else if (move === "left") focusCell(active.row, active.col - 1);
    else if (move === "none") focusCell(active.row, active.col);
  };

  const onCellKeyDown = (e: KeyboardEvent<HTMLElement>, row: number, col: number) => {
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === "Enter") {
      e.preventDefault();
      addColumn();
      return;
    }
    if (mod && (e.key === "Delete" || e.key === "Backspace")) {
      e.preventDefault();
      removeRows(chosen());
      return;
    }
    if (mod && (e.key === "d" || e.key === "D")) {
      e.preventDefault();
      duplicateRows();
      return;
    }
    if (mod && !e.shiftKey && !e.altKey && (e.key === "c" || e.key === "C")) {
      e.preventDefault();
      copyRows();
      return;
    }
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      moveRows(e.key === "ArrowUp" ? -1 : 1);
      return;
    }
    if (e.key === "Escape" && sel.rows.size > 1) {
      e.preventDefault();
      setSel(selectOne(row));
      return;
    }
    const moves: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dr, dc] = moves[e.key];
      if (e.shiftKey && dr !== 0) {
        const to = Math.max(0, Math.min(columns.length - 1, row + dr));
        setSel(selectRange(sel, to));
        focusCell(to, col + dc, true);
      } else focusCell(row + dr, col + dc, dr === 0);
    } else if (e.key === "Tab" && (e.shiftKey ? col > 0 : col < GRID_COLUMNS.length - 1)) {
      e.preventDefault();
      focusCell(row, col + (e.shiftKey ? -1 : 1), true);
    } else if (e.key === " " && !mod && GRID_COLUMNS[col].kind === "toggle" && chosen().length > 1) {
      e.preventDefault();
      toggleRows();
    } else if (e.key === "Enter" || e.key === "F2" || e.key === " ") {
      e.preventDefault();
      startEdit(row, col);
    } else if (e.key.length === 1 && !mod && !e.altKey && ["text", "long"].includes(GRID_COLUMNS[col].kind)) {
      e.preventDefault();
      startEdit(row, col, e.key);
    }
  };

  const onEditorKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Enter" && e.shiftKey && e.currentTarget instanceof HTMLTextAreaElement) return; // a new line
    if (e.key === "Enter") {
      e.preventDefault();
      commit("down");
    } else if (e.key === "Escape") {
      e.preventDefault();
      setEditing(null);
      focusCell(active.row, active.col);
    } else if (e.key === "Tab") {
      e.preventDefault();
      commit(e.shiftKey ? "left" : "right");
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" aria-busy={busy || undefined}>
      <div className="flex h-6 shrink-0 items-center gap-1 border-b border-default px-1">
        {canEdit ? (
          <>
            <Button size="sm" variant="ghost" label="Add column" shortcut="Ctrl+Enter" onClick={addColumn} data-testid="add-column">
              <Plus /> Add column
            </Button>
            <Button
              size="icon-row"
              variant="ghost"
              label="Delete the selected columns"
              shortcut="Ctrl+Delete"
              disabled={!columns.length}
              onClick={() => removeRows(chosen())}
              data-testid="delete-columns"
            >
              <Trash2 />
            </Button>
          </>
        ) : null}
        <span className="min-w-0 flex-1 truncate text-right text-11 text-secondary">
          Shift selects rows · Ctrl+D duplicates · Alt+Up/Down moves · Ctrl+C and Ctrl+V copy and paste
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table
          ref={gridRef}
          role="grid"
          aria-label={`Columns of ${table.name}`}
          aria-multiselectable
          className="w-full border-collapse text-12"
          data-testid="column-grid"
          onPaste={onPaste}
        >
          <thead className="sticky top-0 z-[1] bg-app">
            <tr>
              <th className="w-4" aria-label="Move" />
              {GRID_COLUMNS.map((gc) => (
                <th key={gc.key} scope="col" title={gc.title} className={cn("h-6 px-1.5 text-left text-11 font-semibold text-secondary", gc.width)}>
                  {gc.label || <span className="sr-only">Keys</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* Rows by position, as the active cell is: a table stored as a file gives its columns new keys, and the row being
              edited keeps its editor. */}
            {columns.map((column, r) => (
              <tr
                key={r}
                className={cn("h-[var(--mq-row-h)] border-t border-default", isChosen(r) && "bg-accent-subtle")}
                data-testid={`column-row-${column.name}`}
                aria-selected={isChosen(r) || undefined}
                data-selected={isChosen(r) || undefined}
                onDragOver={(e: DragEvent) => dragging && e.preventDefault()}
                onDrop={(e: DragEvent) => {
                  e.preventDefault();
                  setDragging(false);
                  dropOn(r);
                }}
              >
                <td className="w-4 px-0 text-center align-middle">
                  <span
                    draggable={canEdit && (!fileJson || !!columnEntryOf(fileJson, column))}
                    data-testid={`column-handle-${column.name}`}
                    {...iconLabel("Drag to move the column", "Alt+Up, Alt+Down move the selected rows")}
                    className="inline-flex cursor-grab text-secondary"
                    onDragStart={(e) => {
                      dragFrom.current = r;
                      setDragging(true);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", column.name);
                    }}
                    onDragEnd={() => setDragging(false)}
                  >
                    <GripVertical className="size-3" aria-hidden />
                  </span>
                </td>
                {GRID_COLUMNS.map((gc, c) => {
                  const isActive = active.row === r && active.col === c;
                  const isEditing = isActive && editing !== null;
                  const text = valueOf(column, gc.key);
                  return (
                    <td
                      key={gc.key}
                      role="gridcell"
                      data-cell={`${r}:${c}`}
                      data-column={gc.key}
                      tabIndex={isActive && !isEditing ? 0 : -1}
                      aria-selected={isActive}
                      aria-readonly={!EDITABLE(gc) || undefined}
                      title={cellTitle(gc, text, column)}
                      onClick={(e) => {
                        const mod = e.ctrlKey || e.metaKey;
                        setActive({ row: r, col: c });
                        if (e.shiftKey) setSel(selectRange(sel, r));
                        else if (mod) setSel(toggleRow(sel, r));
                        else setSel(selectOne(r));
                        if (e.shiftKey || mod) return;
                        // One click flips a yes/no cell (and keeps focus on it); Space and Enter still do.
                        if (gc.kind === "toggle") {
                          startEdit(r, c);
                          focusCell(r, c);
                        }
                      }}
                      onDoubleClick={gc.kind === "toggle" ? undefined : () => startEdit(r, c)}
                      onKeyDown={(e) => onCellKeyDown(e, r, c)}
                      className={cn(
                        "h-[var(--mq-row-h)] px-1.5 align-middle outline-none",
                        isActive && "bg-accent-subtle ring-1 ring-inset ring-accent",
                        MONO.has(gc.key) && "font-mono",
                      )}
                    >
                      {isEditing ? (
                        gc.kind === "type" ? (
                          <select
                            aria-label={`Type of ${column.name}`}
                            className="h-6 w-full rounded-[4px] border border-input bg-surface px-1 text-12"
                            value={editing.value}
                            onChange={(e) => commit("none", e.target.value)}
                            onKeyDown={onEditorKeyDown}
                            onBlur={() => commit("blur")}
                          >
                            {(BUILTIN_TYPES as string[]).includes(editing.value) ? null : (
                              <option value={editing.value} disabled>
                                {editing.value}
                              </option>
                            )}
                            {BUILTIN_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        ) : gc.kind === "long" ? (
                          <textarea
                            aria-label={`${gc.label} of ${column.name}`}
                            title="Shift+Enter adds a line"
                            rows={Math.min(6, Math.max(2, editing.value.split("\n").length))}
                            className="block w-full min-w-48 resize-y rounded-[4px] border border-input bg-surface px-1 text-12 leading-5"
                            value={editing.value}
                            onChange={(e) => setEditing({ value: e.target.value })}
                            onKeyDown={onEditorKeyDown}
                            onBlur={() => commit("blur")}
                          />
                        ) : (
                          <input
                            aria-label={`${gc.label} of ${column.name}`}
                            className="h-6 w-full rounded-[4px] border border-input bg-surface px-1 text-12"
                            value={editing.value}
                            onChange={(e) => setEditing({ value: e.target.value })}
                            onKeyDown={onEditorKeyDown}
                            onBlur={() => commit("blur")}
                          />
                        )
                      ) : gc.kind === "flags" ? (
                        <span className="flex items-center gap-0.5">
                          {column.isPrimaryKey ? <KeyRound className="size-3.5 text-accent" aria-label="primary key" /> : null}
                          {column.isForeignKey ? <Link2 className="size-3.5 text-secondary" aria-label="foreign key" /> : null}
                        </span>
                      ) : gc.kind === "toggle" ? (
                        <span
                          aria-label={column.nullable ? "nullable" : "not null"}
                          className={cn("inline-block size-3 rounded-[3px] border border-input", column.nullable && "border-accent bg-accent")}
                        />
                      ) : (
                        <span className="block truncate">{text}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {confirm ? (
        <Dialog open onOpenChange={(open) => !open && setConfirm(null)}>
          <DialogContent title={`Delete ${confirm.count} columns of ${table.name}?`} className="w-[min(92vw,520px)]">
            <div className="flex flex-col gap-2 overflow-auto" data-testid="columns-delete-plan">
              {confirm.lines.length ? (
                <section aria-label={`What else goes from ${table.name}`}>
                  <p className="font-medium">Also goes from {table.name}:</p>
                  <ul className="list-disc pl-4">
                    {confirm.lines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {confirm.warnings.length ? (
                <section aria-label="To check">
                  <p className="font-medium">To check afterwards:</p>
                  <ul className="list-disc pl-4 text-warning">
                    {confirm.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <p className="text-secondary">Everything listed changes together; undo puts it all back.</p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={confirm.run} data-testid="columns-delete-confirm">
                Delete
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** A cell's hover text: a long text in full; on a physical cell, what the column's type is. */
function cellTitle(gc: GridColumn, text: string, column: ColumnView): string | undefined {
  if (gc.kind === "long" || gc.key === "comment") return text || undefined;
  if (gc.physical) return physicalHint(column);
  return undefined;
}
