"use client";
import { cn } from "cn";
import { useState, useSyncExternalStore } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "@/components/icons";
import { DayCalendar, toDate, toISO } from "@/components/kit/date";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addMonths, capitalize, dayOfMonth, firstDay, formatMonthTitle, formatRange, lastDay, makeDate, monthOf, MONTHS_SHORT, yearOf, type ISODate, type ISOMonth } from "@/domain/dates";

type Draft = { from?: ISODate; to?: ISODate };
type Mode = "mois" | "dates";

const wholeMonths = (from: ISODate, to: ISODate) => from === firstDay(monthOf(from)) && to === lastDay(monthOf(to));
const shortMonth = (d: ISODate) => MONTHS_SHORT[Number(d.slice(5, 7)) - 1]!;
const shortDay = (d: ISODate) => `${dayOfMonth(d) === 1 ? "1er" : dayOfMonth(d)} ${shortMonth(d)}`;

/** « Novembre 2026 », « Juil. à déc. 2026 », « 3 nov. au 17 déc. 2026 » */
export function periodText(from: ISODate, to: ISODate) {
  const year = yearOf(from) === yearOf(to) ? "" : ` ${yearOf(from)}`;
  if (!wholeMonths(from, to)) return from === to ? `${shortDay(from)} ${yearOf(from)}` : `${shortDay(from)}${year} au ${shortDay(to)} ${yearOf(to)}`;
  return monthOf(from) === monthOf(to) ? formatMonthTitle(monthOf(from)) : `${capitalize(shortMonth(from))}${year} à ${shortMonth(to)} ${yearOf(to)}`;
}

const WIDE = "(min-width: 768px)";
/** Deux mois côte à côte quand l'écran le permet, un seul sur téléphone. */
const useWide = () => useSyncExternalStore(
  (changed) => {
    const query = window.matchMedia(WIDE);
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  },
  () => window.matchMedia(WIDE).matches,
  () => false,
);

/**
 * Choix de la période du graphique : des raccourcis, puis de tel mois à tel mois, ou de telle date à telle date sur un calendrier.
 * Le premier clic pose le début, le second la fin ; un troisième recommence.
 */
export function PeriodPicker({ from, to, today, custom, onApply }: {
  from: ISODate; to: ISODate; today: ISODate;
  /** La période vient de l'adresse ; sinon c'est celle par défaut, les six derniers mois. */
  custom: boolean;
  /** `null` : retour à la période par défaut. */
  onApply: (range: { from: ISODate; to: ISODate } | null) => void;
}) {
  const wide = useWide();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>(wholeMonths(from, to) ? "mois" : "dates");
  const [draft, setDraft] = useState<Draft>({ from, to });
  const [year, setYear] = useState(yearOf(to));
  const now = monthOf(today);
  const first = makeDate(yearOf(today) - 3, 1, 1);
  const final = makeDate(yearOf(today) + 1, 12, 31);

  const apply = (range: { from: ISODate; to: ISODate } | null) => (setOpen(false), onApply(range));
  const last = (n: number) => ({ from: firstDay(addMonths(now, 1 - n)), to: lastDay(now) });
  const shortcuts: { label: string; range: { from: ISODate; to: ISODate } | null }[] = [
    { label: "Ce mois-ci", range: last(1) },
    { label: "3 derniers mois", range: last(3) },
    { label: "6 derniers mois", range: null },
    { label: "12 derniers mois", range: last(12) },
    { label: `Année ${yearOf(today)}`, range: { from: makeDate(yearOf(today), 1, 1), to: makeDate(yearOf(today), 12, 31) } },
  ];
  // Un seul raccourci allumé, le premier qui correspond : en décembre, « 12 derniers mois » et l'année en cours sont la même période.
  const current = shortcuts.find((s) => (s.range ? custom && s.range.from === from && s.range.to === to : !custom))?.label;

  /** Premier clic : le début. Second clic : la fin, ou le début si la date est antérieure. */
  const pick = (start: ISODate, end: ISODate) =>
    setDraft((d) => (!d.from || d.to ? { from: start } : start < d.from ? { from: start, to: mode === "mois" ? lastDay(monthOf(d.from)) : d.from } : { from: d.from, to: end }));
  // En choix par mois, un seul mois cliqué vaut ce mois entier ; par dates, une seule date vaut ce jour.
  const chosen = draft.from ? { from: draft.from, to: draft.to ?? (mode === "mois" ? lastDay(monthOf(draft.from)) : draft.from) } : null;
  const months: ISOMonth[] = Array.from({ length: 12 }, (_, i) => monthOf(makeDate(year, i + 1, 1)));

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) (setDraft({ from, to }), setMode(wholeMonths(from, to) ? "mois" : "dates"), setYear(yearOf(to)));
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-full justify-start gap-2 px-3 font-medium max-sm:w-full" aria-label={`Période affichée : ${custom ? periodText(from, to) : "6 derniers mois"}. Changer`}>
          <CalendarDays className="size-4 shrink-0 text-stone" strokeWidth={1.75} aria-hidden />
          <span className="truncate">{custom ? periodText(from, to) : "6 derniers mois"}</span>
          <ChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={8} className="max-h-(--radix-popover-content-available-height) w-auto max-w-[calc(100vw-1rem)] overflow-y-auto p-0">
        <div className="flex max-md:flex-col">
          <ul aria-label="Raccourcis" className="flex gap-1 p-2 max-md:flex-wrap max-md:border-b md:w-44 md:flex-col md:border-r md:p-3">
            {shortcuts.map((s) => (
              <li key={s.label} className="shrink-0">
                <button
                  type="button" onClick={() => apply(s.range)} aria-pressed={s.label === current}
                  className={cn("h-9 w-full rounded-md px-3 text-left text-sm whitespace-nowrap pointer-coarse:h-10", s.label === current ? "bg-wash font-semibold text-link" : "hover:bg-canvas active:bg-hairline")}
                >
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
          <div className="min-w-0 p-3">
            <div role="group" aria-label="Façon de choisir" className="mb-3 flex w-fit rounded-md bg-hairline/70 p-0.5">
              {([["mois", "Par mois"], ["dates", "Par dates"]] as const).map(([value, label]) => (
                <button
                  key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}
                  className={cn("h-8 rounded-sm px-3 text-sm font-medium transition-colors pointer-coarse:h-10", mode === value ? "bg-surface text-ink shadow-sm" : "text-stone hover:text-ink")}
                >
                  {label}
                </button>
              ))}
            </div>
            {/* Même boîte pour les deux façons de choisir : le panneau ne change pas de taille en passant de l'une à l'autre. */}
            <div className="flex h-85 w-[min(20rem,calc(100vw-2.5rem))] flex-col md:w-106">
            {mode === "mois" ? (
              <div className="flex flex-1 flex-col">
                <div className="flex items-center justify-between">
                  <Button variant="ghost" size="icon-sm" aria-label="Année précédente" disabled={year <= yearOf(first)} onClick={() => setYear(year - 1)}><ChevronLeft className="size-5" aria-hidden /></Button>
                  <p className="figure text-base" aria-live="polite">{year}</p>
                  <Button variant="ghost" size="icon-sm" aria-label="Année suivante" disabled={year >= yearOf(final)} onClick={() => setYear(year + 1)}><ChevronRight className="size-5" aria-hidden /></Button>
                </div>
                <ul className="mt-1 grid flex-1 grid-cols-3 content-evenly">
                  {months.map((m) => {
                    const start = chosen ? monthOf(chosen.from) : null;
                    const end = chosen ? monthOf(chosen.to) : null;
                    const edge = m === start || m === end;
                    const inside = start !== null && end !== null && m > start && m < end;
                    return (
                      <li key={m} className={cn((inside || (edge && start !== end)) && "bg-wash", m === start && "rounded-l-full", m === end && "rounded-r-full")}>
                        <button
                          type="button" onClick={() => pick(firstDay(m), lastDay(m))} aria-pressed={edge || inside} aria-label={formatMonthTitle(m)}
                          className={cn("flex h-10 w-full items-center justify-center rounded-full text-sm font-medium first-letter:uppercase pointer-coarse:h-11", edge ? "bg-brand text-ink" : !inside && "hover:bg-canvas", m === now && !edge && "text-link")}
                        >
                          {MONTHS_SHORT[Number(m.slice(5, 7)) - 1]}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <DayCalendar
                mode="range" numberOfMonths={wide ? 2 : 1} selected={draft.from ? { from: toDate(draft.from), to: draft.to ? toDate(draft.to) : undefined } : undefined}
                defaultMonth={toDate(firstDay(addMonths(monthOf(draft.to ?? draft.from ?? today), wide ? -1 : 0)))} startMonth={toDate(first)} endMonth={toDate(final)}
                // `onSelect` rend la sélection pilotée par `draft` ; le choix lui-même se fait au clic, selon notre règle.
                onSelect={() => {}} onDayClick={(d) => pick(toISO(d), toISO(d))} className="w-full"
              />
            )}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3">
              <p className="min-w-0 text-sm text-muted-foreground" aria-live="polite">
                {!chosen ? "Choisissez le début de la période." : !draft.to ? `${capitalize(formatRange(chosen.from, chosen.to))} : choisissez la fin, ou appliquez.` : capitalize(formatRange(chosen.from, chosen.to))}
              </p>
              <Button size="sm" disabled={!chosen} onClick={() => chosen && apply(chosen)}>Appliquer</Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
