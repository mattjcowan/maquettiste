// The context menu of a row or of a multi-selection (explorer-redesign.md 1.8), opened by a right click, the
// context-menu key or Shift+F10, at the pointer or at the row. The items come from menus.ts; the editor tabs reuse it
// with their own items.
import { Fragment } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/menu";
import type { MenuActionId, MenuItem } from "./menus";

/** What the menu needs of an item: menus.ts's items have it, and so do the editor tabs' own. */
export interface RowMenuItem<Id extends string = string> {
  id: Id;
  label: string;
  /** Drawn in the danger colour, after a separator. */
  danger?: boolean;
  /** Shown but not offered: the note says why. */
  disabledNote?: string;
  /** Shown but not offered, without a note. */
  disabled?: boolean;
  /** A separator comes before the item. */
  separator?: boolean;
  /** A test id for the item. */
  testId?: string;
  /** The submenu the item is in ("New"): items next to each other with the same submenu show in one, under an item of that name. */
  submenu?: string;
}

export interface RowMenuState<Item extends RowMenuItem = MenuItem> {
  x: number;
  y: number;
  title: string;
  items: Item[];
}

export function RowMenu<Id extends string = MenuActionId>({
  menu,
  onClose,
  onRun,
  testId = "row-menu",
  onCloseAutoFocus,
}: {
  menu: RowMenuState<RowMenuItem<Id>> | null;
  onClose: () => void;
  onRun: (id: Id) => void;
  testId?: string;
  /** Where focus goes when the menu closes; by default, back to the hidden anchor's place. */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <DropdownMenu open={!!menu} onOpenChange={(open) => !open && onClose()} modal={false}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menu?.x ?? 0, top: menu?.y ?? 0 }} />
      </DropdownMenuTrigger>
      {menu ? (
        <DropdownMenuContent align="start" aria-label={`Actions: ${menu.title}`} data-testid={testId} onCloseAutoFocus={onCloseAutoFocus}>
          <DropdownMenuLabel>{menu.title}</DropdownMenuLabel>
          {menu.items.length === 0 ? <p className="px-2 py-1 text-12 text-secondary">No action applies to every selected row</p> : null}
          {groups(menu.items).map(({ name, items, at }) => {
            const lead = items[0];
            const separator = (lead.danger || lead.separator) && at > 0 ? <DropdownMenuSeparator /> : null;
            if (!name)
              return (
                <Fragment key={lead.id}>
                  {separator}
                  {entry(lead, onRun)}
                </Fragment>
              );
            return (
              <Fragment key={`sub:${name}:${lead.id}`}>
                {separator}
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger data-testid={`${testId}-sub-${name.toLowerCase()}`}>{name}</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent aria-label={name} data-testid={`${testId}-sub-${name.toLowerCase()}-items`}>
                    {items.map((item) => (
                      <Fragment key={item.id}>{entry(item, onRun)}</Fragment>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </Fragment>
            );
          })}
        </DropdownMenuContent>
      ) : null}
    </DropdownMenu>
  );
}

/** The menu's rows: an item alone, or the run of items next to each other in the same submenu (`at`: the first item's place). */
function groups<Item extends RowMenuItem>(items: Item[]): { name: string | null; items: Item[]; at: number }[] {
  const out: { name: string | null; items: Item[]; at: number }[] = [];
  items.forEach((item, at) => {
    const last = out[out.length - 1];
    if (item.submenu && last?.name === item.submenu) last.items.push(item);
    else out.push({ name: item.submenu ?? null, items: [item], at });
  });
  return out;
}

function entry<Id extends string>(item: RowMenuItem<Id>, onRun: (id: Id) => void) {
  return (
    <DropdownMenuItem
      className={item.danger ? "text-danger" : undefined}
      disabled={!!item.disabledNote || !!item.disabled}
      title={item.disabledNote}
      data-testid={item.testId}
      onSelect={() => onRun(item.id)}
    >
      {item.label}
      {item.disabledNote ? <span className="ml-2 text-12 text-secondary">{item.disabledNote}</span> : null}
    </DropdownMenuItem>
  );
}
