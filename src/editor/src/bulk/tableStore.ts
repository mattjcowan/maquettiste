// What each open table view holds while it is not shown (the centre area mounts only the shown tab): the rows read, the next page,
// the columns picked and the pending changes. A tiny external store, so the tab bar can mark a table with pending changes.
import { useSyncExternalStore } from "react";
import type { Pending, TableRow } from "./table";

export interface TableState {
  /** The tab id the state belongs to (a table whose kind or list changes starts over). */
  id: string;
  /** Every column of the row set, and the ones picked (the `fields` of the reads). */
  allColumns: string[];
  columns: string[];
  rows: TableRow[];
  /** The next page's cursor; null when every row is read. */
  next: string | null;
  pending: Pending;
  /** The signature of the table's scope (`tableScope`) when its rows were read: a change reads them again. */
  readAt?: string;
  /** The elements in the table's scope when its rows were read: one not among them was added since. */
  seen?: string[];
}

const states = new Map<string, TableState>();
const listeners = new Set<() => void>();
let version = 0;

export function tableState(key: string): TableState | undefined {
  return states.get(key);
}

export function setTableState(key: string, state: TableState | null): void {
  if (state) states.set(key, state);
  else states.delete(key);
  version++;
  for (const l of listeners) l();
}

/** Whether a table tab has changes not applied yet. */
export const hasPendingTable = (key: string): boolean => (states.get(key)?.pending.size ?? 0) > 0;

/** Whether any table has changes not applied yet (a reload would lose them). */
export const anyPendingTable = (): boolean => [...states.keys()].some(hasPendingTable);

/** The tabs that hold a table state. */
export const tableKeys = (): string[] => [...states.keys()];

/** Asks before a table tab with changes not applied closes; true when it may close. */
export function confirmCloseTable(key: string, ask: (message: string) => boolean = (m) => window.confirm(m)): boolean {
  const cells = [...(states.get(key)?.pending.values() ?? [])].reduce((n, c) => n + Object.keys(c).length, 0);
  if (!cells) return true;
  return ask(`Close the table? ${cells} changed ${cells === 1 ? "cell is" : "cells are"} not applied and will be lost.`);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-renders when any table's state changes; returns a number that changes with it. */
export function useTableStates(): number {
  return useSyncExternalStore(subscribe, () => version);
}
