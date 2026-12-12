// The panel for many selected elements (bulk-editing-design.md section 3): counts per kind, stereotypes and tags in three states,
// the plain fields every selected kind has, and the row sets that change them. Pure.
import type { ElementSummary } from "@/api/types";
import { KIND_LABELS } from "@/model/labels";
import { KIND_FIELDS, type KindField } from "./kindFields";
import type { RowSetJson } from "./rows";

export type MarkField = "tags" | "stereotypes";

/** A stereotype or tag over the selection: on all of the elements that can carry it, or on some. */
export interface MarkChip {
  key: string;
  /** How many selected elements carry it. */
  count: number;
  /** How many selected elements can carry it. */
  of: number;
  state: "all" | "some";
}

type Row = Pick<ElementSummary, "id" | "kind" | "tags" | "stereotypes">;

/** Whether elements of this kind can carry the mark (their schema has the member). */
export const supports = (kind: string, field: MarkField): boolean => KIND_FIELDS[kind]?.[field] ?? false;

/** The marks on the selection, most used first, then by key. */
export function markChips(rows: readonly Row[], field: MarkField): MarkChip[] {
  const able = rows.filter((r) => supports(r.kind, field));
  const counts = new Map<string, number>();
  for (const r of able) for (const key of new Set(r[field] ?? [])) counts.set(key, (counts.get(key) ?? 0) + 1);
  return [...counts]
    .map(([key, count]) => ({ key, count, of: able.length, state: count === able.length ? ("all" as const) : ("some" as const) }))
    .sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** How many selected elements cannot carry the mark (their kind lacks it): a change leaves them out. */
export const leftOut = (rows: readonly Pick<ElementSummary, "kind">[], field: MarkField): number => rows.filter((r) => !supports(r.kind, field)).length;

/** Why a stereotype cannot be added to all of them: the selected kinds it does not apply to; null when it applies to every one. */
export function stereotypeBlock(key: string, appliesTo: readonly string[] | null | undefined, kinds: readonly string[]): string | null {
  if (!appliesTo?.length) return null;
  const out = kinds.filter((k) => !appliesTo.includes(k));
  if (!out.length) return null;
  return `«${key}» does not apply to ${out.map((k) => KIND_LABELS[k as keyof typeof KIND_LABELS] ?? k).join(", ")}.`;
}

/** "Entities 8", "Enums 4": the count of each kind in the selection, most first. */
export function kindCounts(rows: readonly Pick<ElementSummary, "kind">[]): { kind: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
  return [...counts]
    .map(([kind, count]) => ({ kind, label: KIND_LABELS[kind as keyof typeof KIND_LABELS] ?? kind, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Members of the panel never offered: a stereotype's key is its identity, like a name. */
const NOT_SHARED = new Set(["key"]);

/**
 * The plain fields every selected kind's schema has (same name, same shape), in the first kind's order. Of the references by id
 * only the category is offered: it has a picker, and the others point at one particular element (bulk-editing-design.md).
 */
export function sharedFields(kinds: readonly string[]): KindField[] {
  if (kinds.length === 0) return [];
  const shapes = kinds.map((k) => KIND_FIELDS[k]?.fields ?? []);
  const same = (a: KindField, b: KindField) => a.type === b.type && JSON.stringify(a.values ?? null) === JSON.stringify(b.values ?? null);
  return shapes[0].filter(
    (f) => !NOT_SHARED.has(f.name) && (f.type !== "ref" || f.name === "category") && shapes.every((s) => s.some((g) => g.name === f.name && same(f, g))),
  );
}

/** A field over the selection: the one value every element has (undefined when none has one), or mixed. */
export function fieldState(values: readonly unknown[]): { mixed: boolean; value: unknown } {
  if (values.length === 0) return { mixed: false, value: undefined };
  const first = JSON.stringify(values[0] ?? null);
  return values.every((v) => JSON.stringify(v ?? null) === first) ? { mixed: false, value: values[0] ?? undefined } : { mixed: true, value: undefined };
}

/** The new list of marks with `key` added at the end or taken out; null when it does not change. */
export function withMark(current: unknown, key: string, add: boolean): string[] | null {
  const list = Array.isArray(current) ? (current as string[]) : [];
  if (add) return list.includes(key) ? null : [...list, key];
  return list.includes(key) ? list.filter((k) => k !== key) : null;
}

/**
 * The row sets that add a mark to every element that can carry it, or take it from every one, from the rows read just before
 * (`@id`, `@hash` and the mark's column): only rows that change, an emptied list written as no value.
 */
export function markSets(current: readonly RowSetJson[], field: MarkField, key: string, add: boolean): RowSetJson[] {
  return current
    .filter((set) => supports(set.kind.startsWith("custom") ? "custom" : set.kind, field))
    .map((set) => ({
      kind: set.kind,
      columns: ["@id", "@hash", field],
      rows: set.rows.flatMap((r) => {
        const next = withMark(r[field], key, add);
        if (!next) return [];
        return [{ "@id": r["@id"], "@hash": r["@hash"], ...(next.length ? { [field]: next } : {}) }];
      }),
    }))
    .filter((set) => set.rows.length > 0);
}

/** The row sets that give every element the value (undefined or "" removes the member), only rows that change. */
export function fieldSets(current: readonly RowSetJson[], field: string, value: unknown): RowSetJson[] {
  const none = value === undefined || value === null || value === "";
  return current
    .map((set) => ({
      kind: set.kind,
      columns: ["@id", "@hash", field],
      rows: set.rows.flatMap((r) => {
        const now = r[field];
        if (none ? now === undefined || now === null : JSON.stringify(now) === JSON.stringify(value)) return [];
        return [{ "@id": r["@id"], "@hash": r["@hash"], ...(none ? {} : { [field]: value }) }];
      }),
    }))
    .filter((set) => set.rows.length > 0);
}

/** The ids the sets change (each set holds element rows). */
export const idsOfSets = (sets: readonly RowSetJson[]): string[] => sets.flatMap((s) => s.rows.map((r) => String(r["@id"])));

/** The rows of a selection, grouped by row-set kind (`custom:<type>` for custom elements), in first-seen order. */
export function byRowKind<T extends Pick<ElementSummary, "id" | "kind"> & { type?: string | null }>(rows: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const kind = r.kind === "custom" && r.type ? `custom:${r.type}` : r.kind;
    groups.set(kind, [...(groups.get(kind) ?? []), r]);
  }
  return groups;
}

/** Text for a field value in the panel. */
export function valueText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

/**
 * The text typed in a field's input, as a change: null to leave every element as it is. Over mixed values an empty input means
 * "leave them" (Clear for all removes the value on purpose); over one shared value, typing it again changes nothing.
 */
export function typedFieldChange(state: { mixed: boolean } | null, current: string, text: string): string | null {
  if (!state) return null;
  if (state.mixed) return text === "" ? null : text;
  return text === current ? null : text;
}

/** Whether Clear for all has something to clear: mixed values, or one value every element has. */
export const canClearField = (state: { mixed: boolean; value: unknown } | null): boolean =>
  !!state && (state.mixed || (state.value !== undefined && state.value !== null && state.value !== ""));

/** The value a field's input stands for: text as typed, a number, yes or no, one of a list; "" is no value. */
export function parseFieldInput(field: Pick<KindField, "type">, text: string): unknown {
  if (text === "") return undefined;
  if (field.type === "number") {
    const n = Number(text);
    return Number.isFinite(n) ? n : undefined;
  }
  if (field.type === "boolean") return text === "true";
  return text;
}
