"use client";

import { Children, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { Button } from "@/components/kit/core";

/**
 * Liste paginée sur place : les lignes arrivent déjà rendues, on n'en montre que `size` à la fois.
 * La dernière page garde la hauteur des autres, pour que les flèches ne bougent pas sous le pointeur.
 */
export function Paged({ size, unit, className, children }: { size: number; unit: [one: string, many: string]; className?: string; children: ReactNode }) {
  const items = Children.toArray(children);
  const [asked, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(asked, pages - 1);
  const from = page * size;
  const shown = items.slice(from, from + size);
  const missing = pages > 1 ? size - shown.length : 0;
  const arrow = "aria-disabled:cursor-not-allowed aria-disabled:opacity-40";
  return (
    <>
      <ul className={className}>
        {shown.map((item, i) => <li key={from + i}>{item}</li>)}
        {Array.from({ length: missing }, (_, i) => <li key={`vide-${i}`} aria-hidden inert className="invisible">{items[0]}</li>)}
      </ul>
      {pages > 1 ? (
        <div className="mt-3 flex items-center justify-between gap-3 border-t px-2 pt-3">
          <p className="tabular text-sm text-muted-foreground" aria-live="polite">
            {from + 1} à {from + shown.length} sur {items.length} {items.length > 1 ? unit[1] : unit[0]}
          </p>
          <div className="flex items-center gap-2">
            <span className="tabular text-sm text-muted-foreground" aria-hidden>Page {page + 1} sur {pages}</span>
            <Button size="icon-sm" className={arrow} aria-label="Page précédente" aria-disabled={page === 0} onClick={() => setPage(Math.max(0, page - 1))}>
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <Button size="icon-sm" className={arrow} aria-label="Page suivante" aria-disabled={page === pages - 1} onClick={() => setPage(Math.min(pages - 1, page + 1))}>
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
