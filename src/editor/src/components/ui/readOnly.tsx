// Read-only regions: while a snapshot is shown "as of" (docs/engineering/snapshots.md section 4) the shell marks the
// explorer, the screen, the inspector and the bottom panel read-only, and the text controls in them (Input, Textarea,
// the code editors) take `readOnly`. Search and filter fields (`type="search"`) stay usable: they change the view only.
import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from "react";

const ReadOnlyContext = createContext(false);

export const ReadOnlyProvider = ReadOnlyContext.Provider;

/** True inside a read-only region. */
export function useReadOnly(): boolean {
  return useContext(ReadOnlyContext);
}

const FIELDS = 'input, select, textarea, [role="checkbox"], [role="switch"], [role="radio"]';
const TEXT_INPUT = new Set(["text", "search", "number", "email", "password", "url", "tel", "date", "datetime-local", "time"]);
// A button that changes data says so first: "Add column", "New relation", "Delete 3", "Remove tag x", "Rename…", "Import rows"...
const CHANGING_BUTTON =
  /^\s*(add|new|create|remove|delete|rename|duplicate|move|import|insert|clear|declare|reset|save|apply|replace|promote|unlink|edit|drag)\b/i;

/** Turns every control under `root` that can change data into a disabled (or, for text, read-only) one; `data-view` marks one that only changes the view. */
function lock(root: HTMLElement) {
  for (const el of root.querySelectorAll<HTMLElement>(`${FIELDS}, button`)) {
    if (el.closest("[data-view]") || el.closest('[role="dialog"], [role="alertdialog"]')) continue;
    if (el instanceof HTMLButtonElement) {
      if (CHANGING_BUTTON.test(el.getAttribute("aria-label") ?? el.textContent ?? "") && el.getAttribute("role") !== "tab") el.disabled = true;
    } else if (el instanceof HTMLInputElement && TEXT_INPUT.has(el.type)) {
      if (el.type !== "search") el.readOnly = true;
    } else if (el instanceof HTMLTextAreaElement) el.readOnly = true;
    else if ("disabled" in el) (el as HTMLSelectElement).disabled = true;
    else el.setAttribute("aria-disabled", "true");
  }
}

/**
 * A screen of forms for someone who may not edit (a viewer, a snapshot shown as of): its buttons, check boxes, selects and
 * text fields cannot change anything. The screens' own controls honor the read-only context where they can; this covers
 * the plain elements of a screen made of many small forms. A control or a region with `data-view` stays as it is (a list that
 * selects, a filter, a tab).
 */
export function ReadOnlyPane({ readOnly, className, children }: { readOnly: boolean; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!readOnly || !root) return;
    lock(root);
    const observer = new MutationObserver(() => lock(root));
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [readOnly]);
  return (
    <div ref={ref} className={className} data-read-only={readOnly || undefined}>
      {children}
    </div>
  );
}
