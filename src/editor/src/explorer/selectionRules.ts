// The explorer's multi-selection (explorer-redesign.md 1.8): Ctrl or Cmd+click and Space toggle a row, Shift+click and
// Shift+arrows select a range. Since 2026-12-11 the owner allows rows of different kinds together (bulk-editing-design.md
// decision 1): the menu then offers what every selected row offers.

/** Ctrl or Cmd+click, or Space: the selection with the element added, or taken out when it was in it. */
export function toggleSelected(own: readonly string[], id: string): string[] {
  return own.includes(id) ? own.filter((x) => x !== id) : [...own, id];
}

/**
 * Shift+click or Shift+arrows: the row keys from `from` to `to` (either order) that are the same type of row as the row at
 * `to`. Element rows of every kind mix; a range never mixes element rows with the domains, folders or databases between them.
 */
export function rangeKeys<T extends { key: string }>(rows: readonly T[], from: number, to: number, typeOf: (row: T) => string | undefined): string[] {
  const target = rows[to];
  if (!target) return [];
  const type = typeOf(target);
  return rows
    .slice(Math.min(from, to), Math.max(from, to) + 1)
    .filter((r) => typeOf(r) === type)
    .map((r) => r.key);
}
