// A strip of tabs that scrolls sideways without a scrollbar (the open editors, an editor's views): arrows show over its
// ends only when tabs hide past that end, without changing its width; a vertical wheel scrolls it sideways; the shown tab
// is kept in view, clear of the arrows (the strip needs `scroll-px-5`, an arrow's width).
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { iconLabel } from "./button";
import { cn } from "@/lib/cn";

/** The share of the visible width an arrow scrolls the strip by. */
const ARROW_STEP = 0.6;

/**
 * The strip's scrolling: put `ref` on the scrolling element and `arrows` beside it, both inside a `relative` box.
 * `shown` is a selector of the shown tab inside the strip: when it changes, that tab scrolls into view.
 * `name` words the arrows ("Scroll tabs left") and their test ids (`tabs-scroll-left`).
 */
export function useScrollStrip<T extends HTMLElement>({ shown, name }: { shown: string; name: string }): { ref: RefObject<T | null>; arrows: ReactNode } {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
  }, []);
  // Every render: a tab opened, closed or renamed changes the content's width, which no observer of the strip sees.
  useLayoutEffect(measure);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resize?.observe(el);
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * el.clientWidth : e.deltaY;
    };
    el.addEventListener("scroll", measure, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      resize?.disconnect();
      el.removeEventListener("scroll", measure);
      el.removeEventListener("wheel", onWheel);
    };
  }, [measure]);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(shown)?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [shown]);
  const scroll = (direction: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy?.({ left: direction * el.clientWidth * ARROW_STEP, behavior: reduce ? "auto" : "smooth" });
  };
  // Out of the tab order: the keyboard reaches every tab, and the shown one scrolls into view.
  const arrow = (direction: -1 | 1) => {
    const Icon = direction < 0 ? ChevronLeft : ChevronRight;
    const side = direction < 0 ? "left" : "right";
    return (
      <button
        type="button"
        tabIndex={-1}
        {...iconLabel(`Scroll ${name} ${side}`)}
        className={cn(
          "absolute inset-y-0 flex w-5 items-center justify-center border-default bg-surface text-secondary hover:bg-accent-subtle hover:text-primary",
          direction < 0 ? "left-0 border-r" : "right-0 border-l",
        )}
        onClick={() => scroll(direction)}
        data-testid={`${name}-scroll-${side}`}
      >
        <Icon className="size-3.5" />
      </button>
    );
  };
  return {
    ref,
    arrows: (
      <>
        {edges.left ? arrow(-1) : null}
        {edges.right ? arrow(1) : null}
      </>
    ),
  };
}
