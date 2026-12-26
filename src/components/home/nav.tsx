"use client";
import { cn } from "cn";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useTransition, type MouseEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { addMonths, formatMonthTitle, type ISOMonth } from "@/domain/dates";

const Go = createContext<(href: string) => void>(() => {});

/**
 * Enveloppe de l'accueil : pendant qu'un autre mois se charge, elle porte `data-pending`.
 * Les blocs qui en dépendent s'atténuent avec `WAITING` (dans `figures.tsx`), pour montrer que le clic est pris.
 */
export function HomeNav({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (href: string) => start(() => router.push(href, { scroll: false }));
  return (
    <Go.Provider value={go}>
      <div className="group/home contents" data-pending={pending ? "" : undefined}>{children}</div>
    </Go.Provider>
  );
}

/** Le mois affiché, avec ses deux flèches. Porté par l'adresse (`?mois=`) ; `keep` : le reste de l'adresse à conserver. */
export function MonthSwitch({ month, last, keep = "" }: { month: ISOMonth; last: ISOMonth; keep?: string }) {
  const go = useContext(Go);
  const path = usePathname();
  const arrow = "grid size-8 place-items-center rounded-sm text-coal pointer-coarse:size-11";
  const to = (m: ISOMonth) => `${path}?mois=${m}${keep}`;
  // Clic simple : navigation suivie par `HomeNav`. Avec une touche ou le bouton du milieu, le lien reste un lien.
  const follow = (href: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    go(href);
  };
  const before = to(addMonths(month, -1));
  const after = to(addMonths(month, 1));
  return (
    <div className="flex items-center rounded-md border bg-surface p-0.5 max-sm:w-full max-sm:justify-between">
      <Link href={before} scroll={false} onClick={follow(before)} aria-label="Mois précédent" className={cn(arrow, "transition-colors hover:bg-canvas active:bg-hairline")}><ChevronLeft className="size-4" aria-hidden /></Link>
      <span className="min-w-36 px-2 text-center text-sm font-medium" aria-live="polite">{formatMonthTitle(month)}</span>
      {month < last
        ? <Link href={after} scroll={false} onClick={follow(after)} aria-label="Mois suivant" className={cn(arrow, "transition-colors hover:bg-canvas active:bg-hairline")}><ChevronRight className="size-4" aria-hidden /></Link>
        : <span className={cn(arrow, "text-ash")} aria-hidden><ChevronRight className="size-4" /></span>}
    </div>
  );
}
