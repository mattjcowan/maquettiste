// The attribute grid (S14 "spreadsheet-style attribute grid with keyboard entry"): TanStack Table
// for the columns; arrow keys move, Enter or F2 edits (Enter again commits and saves), Escape
// cancels, Tab moves right, Ctrl+Enter adds a row, Ctrl+Delete removes the selected rows. Shift+click or Shift+arrows select a
// range, Ctrl/Cmd+click adds a row, Escape clears; Ctrl+C copies the selected rows (with a header line of the column names) and
// Ctrl+V pastes from a spreadsheet; Alt+Up and Alt+Down (or the handle on the left) move the rows; Ctrl+D duplicates them; Space
// on a yes/no column flips it on every selected row. Each of these is one save and one undo step. Edits go through the
// element's draft, so the canvas card changes as you type. The last two columns are each attribute's display name and
// description (what the field means), shown in full as the cell's tooltip; a description edits in a text area where
// Shift+Enter adds a line, and one kept in a sidecar file is shown, not edited, here.
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type MouseEvent } from "react";
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useCanEdit } from "@/api/access";
import { GripVertical, KeyRound, Plus, Trash2 } from "lucide-react";
import type { AttributeDoc, ElementSummary, ModelJson } from "@/api/types";
import { isBuiltin } from "@/model/model";
import { useOptionalServices } from "@/app/context";
import { copyText, mapPaste, pasteNotice, selectOne, selectRange, selectedRows, toggleRow, toggleTarget, yesNo, type RowSelection } from "@/grids/gridOps";
import {
  applyAttributeField,
  applyAttributeType,
  deleteAttributes,
  dragAttributes,
  duplicateAttributes,
  moveAttributes,
  parseDefault,
  pasteAttributes,
  setAttributeFlags,
  sidecar,
  type AttributeColumnKey,
  type AttributeFlag,
} from "./attributeEdits";
import { TypePicker, type TypePick } from "./TypePicker";
import { newId } from "@/lib/ids";
import { cn } from "@/lib/cn";
import { Button, iconLabel } from "@/components/ui/button";
import type { Diagnostic } from "@/api/types";

type ColumnKey = AttributeColumnKey;

export { parseDefault };

/** The columns that hold an attribute's display name and description. */
const TEXT_COLUMNS: ReadonlySet<ColumnKey> = new Set(["displayName", "description"]);

const COLUMNS: { key: ColumnKey; label: string; kind: "toggle" | "text" | "long" | "number" | "type" | "key"; width: string }[] = [
  { key: "key", label: "Key", kind: "key", width: "w-9" },
  { key: "name", label: "Name", kind: "text", width: "min-w-28" },
  { key: "type", label: "Type", kind: "type", width: "min-w-28" },
  { key: "length", label: "Len", kind: "number", width: "w-14" },
  { key: "precision", label: "Prec", kind: "number", width: "w-14" },
  { key: "scale", label: "Scale", kind: "number", width: "w-14" },
  { key: "required", label: "Req", kind: "toggle", width: "w-10" },
  { key: "unique", label: "Uniq", kind: "toggle", width: "w-10" },
  { key: "indexed", label: "Idx", kind: "toggle", width: "w-10" },
  { key: "default", label: "Default", kind: "text", width: "min-w-20" },
  { key: "displayName", label: "Display name", kind: "text", width: "min-w-24" },
  { key: "description", label: "Description", kind: "long", width: "min-w-40 max-w-80" },
];

export interface AttributeGridProps {
  /** The element the attributes belong to: a different one resets the active cell and closes the editor. */
  owner?: string;
  label: string;
  attributes: AttributeDoc[];
  keyIds?: string[];
  typeOptions: ElementSummary[];
  /** Go to definition on a type cell (F12, Ctrl/Cmd+click; inspector/definition.ts); true when handled. */
  definition?: {
    onKey(target: string | undefined, e: KeyboardEvent<HTMLElement>): boolean;
    onClick(target: string | undefined, e: MouseEvent<HTMLElement>): boolean;
  };
  diagnostics?: Diagnostic[];
  pointerBase?: string;
  onChange: (update: (json: ModelJson) => void, commit: boolean) => void;
  /** The JSON array the rows live in ("attributes"). */
  field?: "attributes";
  withKey?: boolean;
  /** The Display name and Description columns (on by default). */
  withTexts?: boolean;
}

function typeRefId(a: AttributeDoc): string | undefined {
  return isBuiltin(a.type) ? undefined : (a.type as { ref?: string } | undefined)?.ref;
}

function typeValue(a: AttributeDoc): string {
  return isBuiltin(a.type) ? a.type : `ref:${typeRefId(a) ?? ""}`;
}

/** An attribute's type as the grid shows it (`decimal`, `Money[]`, `→ Unit of measure`). */
export function attributeTypeLabel(a: AttributeDoc, typeOptions: ElementSummary[]): string {
  return display(a, "type", typeOptions);
}

function display(a: AttributeDoc, key: ColumnKey, typeOptions: ElementSummary[]): string {
  switch (key) {
    case "type": {
      const many = a.collection ? "[]" : "";
      if (isBuiltin(a.type)) return a.type + many;
      const t = typeOptions.find((o) => o.id === typeRefId(a));
      if (!t) return "?";
      // A reference-typed attribute shows `→ Unit of measure` (RT 1.9).
      return t.kind === "reference-type" ? `→ ${t.displayName || t.name}${many}` : t.name + many;
    }
    case "default":
      return a.default === undefined ? "" : typeof a.default === "string" ? a.default : JSON.stringify(a.default);
    case "length":
    case "precision":
    case "scale":
      return a[key] === undefined ? "" : String(a[key]);
    case "name":
      return a.name;
    case "displayName":
      return a.displayName ?? "";
    case "description": {
      const file = sidecar(a);
      if (file) return `(in ${file})`;
      return typeof a.description === "string" ? a.description : "";
    }
    default:
      return "";
  }
}

const helper = createColumnHelper<AttributeDoc>();

export function AttributeGrid({
  label,
  attributes,
  keyIds = [],
  typeOptions,
  diagnostics = [],
  pointerBase = "/attributes",
  onChange,
  withKey = true,
  withTexts = true,
  definition,
  owner,
}: AttributeGridProps) {
  const columns = useMemo(() => COLUMNS.filter((c) => (withKey || c.key !== "key") && (withTexts || !TEXT_COLUMNS.has(c.key))), [withKey, withTexts]);
  const table = useReactTable({
    data: attributes,
    columns: columns.map((c) => helper.display({ id: c.key, header: c.label })),
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
  });
  const [active, setActive] = useState<{ row: number; col: number }>({ row: 0, col: withKey ? 1 : 0 });
  // `select` selects the editor's text when it opens (a new row's generated name is replaced by typing).
  const [editing, setEditing] = useState<{ value: string; select?: boolean } | null>(null);
  // The selected rows (a click, Shift, Ctrl/Cmd, Shift+arrows); the active row alone until more are picked.
  const [sel, setSel] = useState<RowSelection>(() => selectOne(0));
  const [dragging, setDragging] = useState(false);
  const canEdit = useCanEdit();
  const services = useOptionalServices();
  const notify = (text: string, error = false) => services?.store.getState().notify(text, error ? "error" : "info");
  // The entity editor keeps the grid mounted from one entity to the next (General mode, §4.5): another owner starts
  // on its first row with no cell open (state reset during render, before the stale cell could show).
  const [shownOwner, setShownOwner] = useState(owner);
  if (owner !== shownOwner) {
    setShownOwner(owner);
    setActive({ row: 0, col: withKey ? 1 : 0 });
    setEditing(null);
    setSel(selectOne(0));
  }
  const gridRef = useRef<HTMLTableElement>(null);
  // Focus follows the grid state after React renders it: the active cell, or its editor while editing. The request
  // stays pending until the target exists, so a row added through the draft is focused once it is rendered.
  const pendingFocus = useRef(false);

  useEffect(() => {
    if (!pendingFocus.current) return;
    const cell = gridRef.current?.querySelector<HTMLElement>(`[data-cell="${active.row}:${active.col}"]`);
    const target = editing ? cell?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea") : cell;
    if (!target) return;
    pendingFocus.current = false;
    target.focus();
    if (editing?.select && target instanceof HTMLInputElement) target.select();
  });

  const invalidAt = (row: number, key: ColumnKey) =>
    diagnostics.some((d) => d.jsonPointer === `${pointerBase}/${row}/${key}` || (key === "name" && d.jsonPointer === `${pointerBase}/${row}`));

  const focusCell = (row: number, col: number, keepSelection = false) => {
    setActive({ row, col });
    if (!keepSelection) setSel(selectOne(row));
    pendingFocus.current = true;
  };

  const keySet = new Set(keyIds);
  /** One committed change; true when the update ran (as of a snapshot, or with a draft in conflict, nothing is edited). */
  const change = (update: (json: ModelJson) => void): boolean => {
    let ran = false;
    onChange((json) => {
      ran = true;
      update(json);
    }, true);
    return ran;
  };
  const chosen = () => selectedRows(sel, attributes.length, active.row);
  const chosenIds = () => new Set(chosen().map((r) => attributes[r]?.id));
  const isChosen = (r: number) => sel.rows.size > 1 && sel.rows.has(r);

  const apply = (row: number, key: ColumnKey, raw: string | boolean, commit: boolean) => {
    const id = attributes[row]?.id;
    onChange((json) => applyAttributeField(json, id, key, raw), commit);
  };

  const applyType = (row: number, pick: TypePick) => {
    const id = attributes[row]?.id;
    onChange((json) => applyAttributeType(json, id, pick), true);
  };

  const addRow = () => {
    if (!canEdit) return;
    const id = newId();
    const used = new Set(attributes.map((a) => a.name));
    let n = attributes.length + 1;
    while (used.has(`attribute${n}`)) n++;
    onChange((json) => {
      const record = json as { attributes?: AttributeDoc[] };
      record.attributes = [...(record.attributes ?? []), { id, name: `attribute${n}`, type: "string" }];
    }, false);
    focusCell(attributes.length, withKey ? 1 : 0);
    setEditing({ value: `attribute${n}`, select: true });
  };

  const removeRows = (rows: number[]) => {
    if (!canEdit) return;
    const ids = new Set(rows.map((r) => attributes[r]?.id).filter((id): id is string => !!id));
    if (!ids.size) return;
    if (!change((json) => deleteAttributes(json, ids))) return;
    const at = Math.max(0, Math.min((rows[0] ?? 0) - 1, attributes.length - ids.size - 1));
    focusCell(at, active.col);
  };

  const startEdit = (row: number, col: number, initial?: string) => {
    const column = columns[col];
    const a = attributes[row];
    if (!canEdit || !a || !column) return;
    if (column.kind === "toggle") {
      apply(row, column.key, !(a as unknown as Record<string, unknown>)[column.key], true);
      return;
    }
    if (column.kind === "key") {
      apply(row, "key", true, true);
      return;
    }
    if (column.key === "description" && sidecar(a)) return;
    setEditing({ value: initial ?? (column.kind === "type" ? typeValue(a) : display(a, column.key, typeOptions)) });
    pendingFocus.current = true;
  };

  // "blur" commits without taking focus back: focus already moved somewhere else.
  const commit = (move: "down" | "right" | "left" | "none" | "blur") => {
    if (!editing) return;
    const column = columns[active.col];
    apply(active.row, column.key, editing.value, true);
    setEditing(null);
    if (move === "down") focusCell(Math.min(attributes.length - 1, active.row + 1), active.col);
    else if (move === "right") focusCell(active.row, Math.min(columns.length - 1, active.col + 1));
    else if (move === "left") focusCell(active.row, Math.max(0, active.col - 1));
    else if (move === "none") focusCell(active.row, active.col);
  };

  /** Alt+Up, Alt+Down: the selected rows move one place; the selection goes with them. */
  const moveRows = (delta: -1 | 1) => {
    if (!canEdit) return;
    const ids = chosenIds();
    const rows = chosen();
    const edge = rows[delta < 0 ? 0 : rows.length - 1];
    if (edge === undefined || edge + delta < 0 || edge + delta >= attributes.length) return;
    if (!change((json) => void moveAttributes(json, ids, delta))) return;
    setActive({ row: active.row + delta, col: active.col });
    setSel({ anchor: sel.anchor + delta, rows: new Set(rows.map((r) => r + delta)) });
    pendingFocus.current = true;
  };

  const dragFrom = useRef<number | null>(null);

  /** A drop on row `to`: the selected rows go there (a dragged row that is not selected goes alone). */
  const dropOn = (to: number) => {
    const from = canEdit ? dragFrom.current : null;
    dragFrom.current = null;
    if (from === null) return;
    const rows = sel.rows.has(from) ? chosen() : [from];
    const ids = new Set(rows.map((r) => attributes[r]?.id));
    if (ids.has(attributes[to]?.id)) return;
    if (!change((json) => void dragAttributes(json, ids, to))) return;
    const rest = attributes.filter((a) => !ids.has(a.id));
    const at = rest.indexOf(attributes[to]) + (Math.min(...rows) < to ? 1 : 0);
    setSel({ anchor: at, rows: new Set(rows.map((_, i) => at + i)) });
    setActive({ row: at, col: active.col });
  };

  const duplicateRows = () => {
    if (!canEdit) return;
    const ids = chosenIds();
    const rows = chosen();
    if (!rows.length) return;
    if (!change((json) => void duplicateAttributes(json, ids as Set<string>, newId))) return;
    const first = rows[rows.length - 1] + 1;
    setSel({ anchor: first, rows: new Set(rows.map((_, i) => first + i)) });
    focusCell(first, active.col, true);
  };

  /** Space on a yes/no column over many rows: all yes, unless every one is yes already. */
  const toggleRows = (col: number) => {
    if (!canEdit) return;
    const flag = columns[col].key as AttributeFlag;
    const rows = chosen();
    const on = toggleTarget(
      rows.map((r) => (flag === "key" ? keySet.has(attributes[r].id) : (attributes[r] as unknown as Record<string, unknown>)[flag] === true)),
    );
    const ids = new Set(rows.map((r) => attributes[r].id));
    change((json) => setAttributeFlags(json, ids, flag, on));
  };

  const cellText = (a: AttributeDoc, key: ColumnKey): string => {
    if (key === "key") return yesNo(keySet.has(a.id));
    if (key === "required" || key === "unique" || key === "indexed") return yesNo((a as unknown as Record<string, unknown>)[key] === true);
    // A description kept in a file shows as "(in file)": that is not text to paste back.
    if (key === "description" && sidecar(a)) return "";
    return display(a, key, typeOptions);
  };

  const copyRows = () => {
    const rows = chosen();
    const text = copyText(
      columns.map((c) => c.label),
      rows.map((r) => columns.map((c) => cellText(attributes[r], c.key))),
    );
    const count = `${rows.length} ${rows.length === 1 ? "row" : "rows"}`;
    if (!navigator.clipboard) return notify("The clipboard is not available here.", true);
    navigator.clipboard.writeText(text).then(
      () => notify(`Copied ${count}.`),
      () => notify("The clipboard did not take the copy.", true),
    );
  };

  const onPaste = (e: ClipboardEvent<HTMLElement>) => {
    if (editing || !canEdit) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    const paste = mapPaste(
      text,
      columns.map((c) => ({ key: c.key, label: c.label })),
      active.col,
    );
    if (!paste.rows.length) return;
    let outcome = { changed: 0, added: 0, leftOut: 0, readOnly: 0 };
    if (
      !change((json) => {
        outcome = pasteAttributes(json, active.row, paste, typeOptions, newId);
      })
    )
      return;
    setSel({ anchor: active.row, rows: new Set(Array.from({ length: paste.rows.length }, (_, i) => active.row + i)) });
    const note = pasteNotice(outcome);
    notify(note.text, note.error);
  };

  const onCellKeyDown = (e: KeyboardEvent<HTMLElement>, row: number, col: number) => {
    if (editing) return;
    if (columns[col]?.kind === "type" && attributes[row] && definition?.onKey(typeRefId(attributes[row]), e)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === "Enter") {
      e.preventDefault();
      addRow();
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
      const to = Math.max(0, Math.min(attributes.length - 1, row + dr));
      const next = Math.max(0, Math.min(columns.length - 1, col + dc));
      if (e.shiftKey && dr !== 0) {
        setSel(selectRange(sel, to));
        focusCell(to, next, true);
      } else focusCell(to, next, dr === 0);
      return;
    }
    if (e.key === "Tab" && !e.shiftKey && col < columns.length - 1) {
      e.preventDefault();
      focusCell(row, col + 1, true);
      return;
    }
    if (e.key === "Tab" && e.shiftKey && col > 0) {
      e.preventDefault();
      focusCell(row, col - 1, true);
      return;
    }
    if (e.key === " " && !mod && (columns[col].kind === "toggle" || columns[col].kind === "key") && chosen().length > 1) {
      e.preventDefault();
      toggleRows(col);
      return;
    }
    if (e.key === "Enter" || e.key === "F2" || e.key === " ") {
      e.preventDefault();
      startEdit(row, col);
      return;
    }
    if (e.key.length === 1 && !mod && !e.altKey && ["text", "long", "number"].includes(columns[col].kind)) {
      e.preventDefault();
      startEdit(row, col, e.key);
    }
  };

  const onEditorKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Enter" && e.shiftKey && e.currentTarget instanceof HTMLTextAreaElement) return; // a new line in the text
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
    <div className="flex flex-col gap-1">
      <div className="overflow-x-auto rounded-control border border-default">
        <table
          ref={gridRef}
          role="grid"
          aria-label={label}
          aria-multiselectable
          className="w-full border-collapse text-12"
          data-testid="attribute-grid"
          onPaste={onPaste}
        >
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id} className="bg-app">
                <th className="w-4" aria-label="Move" />
                {group.headers.map((h, i) => (
                  <th key={h.id} scope="col" className={cn("h-7 px-1.5 text-left text-11 font-semibold text-secondary", columns[i].width)}>
                    {flexRender(h.column.columnDef.header, h.getContext())}
                  </th>
                ))}
                <th className="w-8" aria-label="Actions" />
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row, r) => {
              const a = row.original;
              return (
                <tr
                  key={row.id}
                  className={cn("h-[var(--mq-row-h)] border-t border-default", isChosen(r) && "bg-accent-subtle")}
                  aria-rowindex={r + 2}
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
                      draggable={canEdit}
                      data-testid={`attribute-handle-${a.name}`}
                      {...iconLabel("Drag to move the row", "Alt+Up, Alt+Down move the selected rows")}
                      className={cn("inline-flex text-secondary", canEdit && "cursor-grab")}
                      onDragStart={(e) => {
                        dragFrom.current = r;
                        setDragging(true);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", a.name);
                      }}
                      onDragEnd={() => setDragging(false)}
                    >
                      {canEdit ? <GripVertical className="size-3" aria-hidden /> : null}
                    </span>
                  </td>
                  {columns.map((column, c) => {
                    const isActive = active.row === r && active.col === c;
                    const isEditing = isActive && editing !== null;
                    const record = a as unknown as Record<string, unknown>;
                    const invalid = invalidAt(r, column.key);
                    return (
                      <td
                        key={column.key}
                        role="gridcell"
                        data-cell={`${r}:${c}`}
                        data-column={column.key}
                        tabIndex={isActive && !isEditing ? 0 : -1}
                        aria-selected={isActive}
                        aria-invalid={invalid || undefined}
                        onClick={(e) => {
                          const mod = e.ctrlKey || e.metaKey;
                          setActive({ row: r, col: c });
                          if (e.shiftKey) setSel(selectRange(sel, r));
                          else if (mod) setSel(toggleRow(sel, r));
                          else setSel(selectOne(r));
                          if (e.shiftKey || mod) return;
                          // One click flips a yes/no cell (and keeps focus on it); Space and Enter still do.
                          if (column.kind === "toggle" || column.kind === "key") {
                            startEdit(r, c);
                            focusCell(r, c);
                          }
                        }}
                        title={
                          column.kind === "type" && typeRefId(a)
                            ? "F12: go to the type"
                            : TEXT_COLUMNS.has(column.key)
                              ? display(a, column.key, typeOptions) || undefined
                              : undefined
                        }
                        onDoubleClick={column.kind === "toggle" || column.kind === "key" ? undefined : () => startEdit(r, c)}
                        onKeyDown={(e) => onCellKeyDown(e, r, c)}
                        className={cn(
                          "h-[var(--mq-row-h)] px-1.5 align-middle outline-none",
                          isActive && "bg-accent-subtle ring-1 ring-inset ring-accent",
                          invalid && "text-danger ring-1 ring-inset ring-danger",
                          column.kind === "number" && "text-right font-mono",
                          column.key === "type" && "font-mono",
                        )}
                      >
                        {isEditing ? (
                          column.kind === "type" ? (
                            <TypePicker
                              label={`Type of ${a.name}`}
                              value={typeValue(a)}
                              collection={a.collection === true}
                              required={a.required === true}
                              options={typeOptions}
                              onPick={(pick, move) => {
                                applyType(r, pick);
                                setEditing(null);
                                if (move === "down") focusCell(Math.min(attributes.length - 1, r + 1), c);
                                else if (move === "right") focusCell(r, Math.min(columns.length - 1, c + 1));
                                else if (move === "left") focusCell(r, Math.max(0, c - 1));
                                else focusCell(r, c);
                              }}
                              onCancel={(refocus) => {
                                setEditing(null);
                                if (refocus) focusCell(r, c);
                              }}
                            />
                          ) : column.kind === "long" ? (
                            <textarea
                              aria-label={`${column.label} of ${a.name}`}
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
                              aria-label={`${column.label} of ${a.name}`}
                              className="h-6 w-full rounded-[4px] border border-input bg-surface px-1 text-12"
                              value={editing.value}
                              onChange={(e) => setEditing({ value: e.target.value })}
                              onKeyDown={onEditorKeyDown}
                              onBlur={() => commit("blur")}
                            />
                          )
                        ) : column.kind === "key" ? (
                          keySet.has(a.id) ? (
                            <KeyRound className="size-3.5 text-accent" aria-label="key" />
                          ) : (
                            <span className="sr-only">not key</span>
                          )
                        ) : column.kind === "toggle" ? (
                          <span
                            aria-label={record[column.key] ? "yes" : "no"}
                            className={cn("inline-block size-3 rounded-[3px] border border-input", record[column.key] === true && "border-accent bg-accent")}
                          />
                        ) : (
                          <span className={cn("block truncate", column.key === "description" && sidecar(a) && "italic text-secondary")}>
                            {display(a, column.key, typeOptions)}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-1">
                    {canEdit ? (
                      <Button variant="ghost" size="icon-row" label={`Remove attribute ${a.name}`} onClick={() => removeRows([r])} tabIndex={-1}>
                        <Trash2 />
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between">
        {canEdit ? (
          <Button size="sm" variant="ghost" onClick={addRow}>
            <Plus /> Add attribute
          </Button>
        ) : (
          <span />
        )}
        <span className="text-11 text-secondary">
          {canEdit
            ? "Enter edits · Tab moves · Shift selects rows · Space toggles a check box · Ctrl+C/V copy and paste · Ctrl+Enter adds · Ctrl+D duplicates · Alt+Up/Down moves · Ctrl+Delete removes"
            : "Tab and the arrow keys move · Shift selects rows · Ctrl+C copies"}
        </span>
      </div>
    </div>
  );
}
