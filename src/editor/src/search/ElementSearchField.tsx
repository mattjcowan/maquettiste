// A small element picker: a text box that searches the model by name through the search worker (the same ranked search
// the command palette uses, over the index the page already holds) and lists the first few hits with their kind and domain.
// It never loads documents. An empty value means "none chosen"; the caller says what that stands for.
import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import { useIndex } from "@/api/queries";
import type { ElementKind } from "@/api/types";
import { KindIcon } from "@/app/icons";
import { Input } from "@/components/ui/input";
import { KIND_LABELS } from "@/model/labels";
import { searchClient, useSearchRows, useSearchVersion } from "@/search/client";
import type { SearchHit } from "@/search/engine";
import { cn } from "@/lib/cn";

const SHOWN = 8;

export function ElementSearchField({
  id,
  value,
  onChange,
  placeholder,
  "aria-label": ariaLabel,
}: {
  id?: string;
  /** The chosen element's id, or "". */
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  "aria-label"?: string;
}) {
  const index = useIndex();
  useSearchRows(index.data);
  const version = useSearchVersion();
  const listId = useId();
  const byId = useMemo(() => new Map((index.data ?? []).map((r) => [r.id, r] as const)), [index.data]);
  const [text, setText] = useState<string | null>(null);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [active, setActive] = useState(0);
  const typing = text !== null;
  const shown = typing ? text : (byId.get(value)?.name ?? value);

  useEffect(() => {
    if (!text?.trim()) {
      setHits([]);
      return;
    }
    let live = true;
    void searchClient()
      .rank(text, SHOWN * 2, { domain: null, recent: [] })
      .then((a) => {
        if (!live) return;
        setHits(a.hits.filter((h) => !h.db).slice(0, SHOWN));
        setActive(0);
      });
    return () => {
      live = false;
    };
  }, [text, version]);

  const pick = (hit: SearchHit | undefined) => {
    if (!hit) return;
    onChange(hit.id);
    setText(null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!hits.length) return;
      e.preventDefault();
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length);
    } else if (e.key === "Enter" && typing && hits.length) {
      e.preventDefault();
      pick(hits[active]);
    } else if (e.key === "Escape" && typing) {
      e.stopPropagation();
      setText(null);
    }
  };
  return (
    <div className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={typing && hits.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        autoComplete="off"
        placeholder={placeholder}
        className="h-6 text-12"
        value={shown}
        onFocus={(e) => {
          setText(shown);
          e.currentTarget.select();
        }}
        onBlur={() => setText(null)}
        onChange={(e) => {
          setText(e.target.value);
          if (!e.target.value.trim()) onChange("");
        }}
        onKeyDown={onKeyDown}
      />
      {typing && hits.length ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-0.5 max-h-56 overflow-auto rounded-control border border-default bg-raised shadow-lg"
        >
          {hits.map((hit, i) => (
            <li
              key={hit.id}
              role="option"
              aria-selected={i === active}
              data-testid={`element-hit-${hit.name}`}
              // Before the box loses focus, so the pick lands.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(hit);
              }}
              className={cn("flex h-[var(--mq-row-h)] cursor-pointer items-center gap-1.5 px-1.5 text-12", i === active && "bg-accent-subtle")}
            >
              <KindIcon kind={hit.kind as ElementKind} className="size-3.5 shrink-0 text-secondary" />
              <span className="truncate">{hit.name}</span>
              <span className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5 text-11 text-secondary">
                {hit.path ? <span className="max-w-32 truncate">{hit.path}</span> : null}
                <span>{KIND_LABELS[hit.kind as ElementKind] ?? hit.kind}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
