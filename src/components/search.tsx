"use client";

import { cn } from "cn";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Search as SearchIcon, type Icon } from "@/components/icons";

export interface SearchEntry {
  href: string;
  label: string;
  /** Titre du groupe dans la liste : « Pages », « Salariés », « Clients ». */
  group: string;
  icon: Icon;
  /** Précision à droite, facultative. */
  hint?: string;
}

const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const SHOWN = 8;

/**
 * Recherche de la barre du haut : aller à une page, à une fiche salarié ou à un client.
 * Ctrl+K ou « / » y placent le curseur ; les flèches parcourent, Entrée ouvre.
 */
export function Search({ entries, className }: { entries: SearchEntry[]; className?: string }) {
  const router = useRouter();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    if (!words.length) return entries.filter((e) => e.group === entries[0]?.group).slice(0, SHOWN);
    return entries.filter((e) => words.every((w) => plain(e.label).includes(w))).slice(0, SHOWN);
  }, [entries, query]);

  useEffect(() => {
    const focus = (e: globalThis.KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if ((e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);

  const go = (entry: SearchEntry | undefined) => {
    if (!entry) return;
    setOpen(false);
    setQuery("");
    input.current?.blur();
    router.push(entry.href);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (results.length) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      go(results[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div ref={box} className={cn("relative", className)} onBlur={(e) => !box.current?.contains(e.relatedTarget) && setOpen(false)}>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        ref={input} type="text" role="combobox" autoComplete="off" spellCheck={false}
        aria-label="Rechercher une page, un salarié ou un client" aria-expanded={open} aria-controls={id} aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${id}-${active}` : undefined}
        placeholder="Rechercher…" value={query}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
        onFocus={() => setOpen(true)} onKeyDown={onKey}
        className="h-10 w-full rounded-md border border-transparent bg-canvas pr-16 pl-10 text-sm transition-colors outline-none placeholder:text-muted-foreground hover:border-line focus-visible:border-ink focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-brand"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-xs border bg-surface px-1.5 py-0.5 font-sans text-xs text-muted-foreground" aria-hidden>Ctrl K</kbd>
      {open ? (
        <ul id={id} role="listbox" aria-label="Résultats" className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(26rem,70dvh)] min-w-72 overflow-auto rounded-lg bg-surface p-1.5 shadow-lg">
          {results.length ? results.map((r, i) => (
            <Fragment key={r.href + r.label}>
              {i === 0 || results[i - 1]!.group !== r.group ? <li role="presentation" className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">{r.group}</li> : null}
              <li
                id={`${id}-${i}`} role="option" aria-selected={i === active}
                onPointerMove={() => setActive(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => go(r)}
                className={cn("flex h-9 cursor-pointer items-center gap-3 rounded-sm px-2.5 text-sm", i === active && "bg-canvas")}
              >
                <r.icon className="size-4.5 shrink-0 text-coal" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{r.label}</span>
                {r.hint ? <span className="shrink-0 text-xs text-muted-foreground">{r.hint}</span> : null}
              </li>
            </Fragment>
          )) : <li role="presentation" className="px-3 py-3 text-sm text-muted-foreground">Aucun résultat pour « {query.trim()} ».</li>}
        </ul>
      ) : null}
    </div>
  );
}
