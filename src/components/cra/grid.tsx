"use client";

import { cn } from "cn";
import { Lock } from "@/components/icons";
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { canMove, getMinutes, isLineOpen, nextValue, roomFor, workedOn, type CraDay, type CraLine } from "@/domain/cra";
import { dayOfMonth, formatDateLong, formatNumber, isoWeek, startOfWeek, today, weekday, WEEKDAYS_LETTER } from "@/domain/dates";
import type { GridProps } from "./editor";

export const weeksOf = (days: CraDay[]) => [...Map.groupBy(days, (d) => startOfWeek(d.date)).values()];

/** Jour où l'on ne travaille pas : week-end, férié, ou jour hors du temps de travail de la personne (temps partiel). */
const off = (d: CraDay) => d.weekend || d.holiday !== null || d.expected === 0;
const label = (v: number) => (v === 0.5 ? "½" : formatNumber(v));
/** Bande verticale des jours non travaillés, continue d'une ligne à l'autre. */
const REST = "hatch bg-hairline/50";
/** Case d'une valeur : un bloc plein pour une journée, à mi-hauteur pour une demie. */
const BLOCK = "relative flex h-9 w-full items-end justify-center overflow-hidden rounded-sm";

const Key = ({ mark, children }: { mark: string; children: ReactNode }) => (
  <li className="flex items-center gap-1.5"><span className={cn("size-3 shrink-0 rounded-xs", mark)} aria-hidden />{children}</li>
);

/**
 * Grille mensuelle : clic, glisser, clavier. Une ligne par mission, une colonne par jour.
 * Les semaines sont détachées les unes des autres et portent leur total en pied : on lit le mois semaine par semaine.
 * Une journée saisie est un bloc plein (le chiffre n'apparaît que pour une demie ou en heures) ; à la relecture,
 * un jour ouvré resté vide est cerclé de pointillés et son numéro passe en rouge pâle.
 */
export function DesktopGrid(p: GridProps) {
  const { sheet, lines, entries, notes, totals, readOnly, activeKey, onActivate, onSet, onMove, onFill, onNote } = p;
  const { days, unit, dayMinutes } = sheet;
  const hours = unit === "hour";
  const root = useRef<HTMLDivElement>(null);
  const paint = useRef<{ key: string; value: number } | null>(null);
  const weeks = weeksOf(days);
  const active = lines.find((l) => l.key === activeKey);
  const now = today();
  const colOf = new Map(days.map((d, i) => [d.date, i]));
  const missing = new Set(readOnly ? totals.missing : []);

  useEffect(() => {
    const stop = () => (paint.current = null);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  const focusCell = (row: number, col: number) =>
    root.current?.querySelector<HTMLElement>(`[data-pos="${row}:${col}"]`)?.focus();

  const move = (e: KeyboardEvent, row: number, col: number): boolean => {
    const to: Record<string, [number, number]> = {
      ArrowLeft: [row, col - 1], ArrowRight: [row, col + 1], ArrowUp: [row - 1, col], ArrowDown: [row + 1, col],
      Home: [row, 0], End: [row, days.length - 1],
    };
    const target = to[e.key];
    if (!target) return false;
    e.preventDefault();
    focusCell(...target);
    return true;
  };

  const cycle = (line: CraLine, day: CraDay) => {
    const now = getMinutes(entries, line.key, day.date);
    return nextValue(now, roomFor(entries, line, day, unit, dayMinutes), dayMinutes);
  };

  /** Le nom de la ligne, les jours semaine par semaine avec 10 px entre deux semaines, puis le total. */
  const columns = { gridTemplateColumns: `minmax(164px, 232px) ${weeks.map((w) => `repeat(${w.length}, minmax(24px, 1fr))`).join(" 10px ")} 64px` };
  /** Une cellule par jour, avec l'espace qui sépare les semaines. */
  const perDay = (render: (day: CraDay, col: number) => ReactNode) =>
    weeks.flatMap((week, w) => [w ? <span key={`s${w}`} aria-hidden /> : null, ...week.map((d) => render(d, colOf.get(d.date)!))]);
  /** Une cellule par semaine, sur toute sa largeur. */
  const perWeek = (render: (week: CraDay[]) => ReactNode) =>
    weeks.flatMap((week, w) => [w ? <span key={`s${w}`} aria-hidden /> : null, render(week)]);
  const amount = (daysCount: number) => (hours ? `${formatNumber((daysCount * dayMinutes) / 60)} h` : `${label(daysCount)} j`);

  return (
    <div className="card relative hidden overflow-x-auto p-3 xl:block xl:p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-1 pb-3">
        <h2 className="text-base">Temps du mois</h2>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground" aria-label="Légende">
          <Key mark="bg-plot-work">Travaillé</Key>
          {totals.absent > 0 ? <Key mark="bg-salmon">Absence</Key> : null}
          <Key mark={cn(REST, "shadow-ring")}>Non travaillé</Key>
          {missing.size ? <Key mark="border border-dashed border-stone">À compléter</Key> : null}
        </ul>
      </div>
      {readOnly || !active ? null : (
        <p className="px-1 pb-3 text-sm text-muted-foreground">
          Cliquez ou glissez sur les jours. Un deuxième clic donne une demi-journée. Cliquez sur une semaine pour la remplir avec <strong className="font-semibold text-ink">{active.label}</strong>.
        </p>
      )}
      <div ref={root} role="grid" aria-label="Temps du mois" aria-readonly={readOnly} className="tabular min-w-[1000px]">
        <div role="row" className="grid items-end" style={columns}>
          <span role="columnheader" className="sr-only">Semaine</span>
          <span aria-hidden />
          {perWeek((week) => {
            const n = isoWeek(week[0]!.date);
            const usable = !readOnly && active && week.some((d) => d.expected > 0);
            return (
              <div key={n} role="columnheader" aria-colspan={week.length} style={{ gridColumn: `span ${week.length}` }} className="mb-1.5">
                <button
                  type="button"
                  disabled={!usable}
                  onClick={() => active && onFill(active, week)}
                  className={cn(
                    "h-6 w-full overflow-hidden rounded-sm border-b-2 text-xs font-semibold whitespace-nowrap",
                    usable ? "border-line bg-canvas text-coal hover:border-brand-deep hover:bg-brand hover:text-ink" : "border-hairline text-muted-foreground",
                  )}
                  title={usable ? `Remplir avec ${active.label}` : `Semaine ${n}`}
                >
                  {week.length > 2 ? `Sem. ${n}` : n}
                  {usable ? <span className="sr-only">, remplir avec {active.label}</span> : null}
                </button>
              </div>
            );
          })}
          <span aria-hidden />
        </div>

        <div role="row" className="grid border-b border-border" style={columns}>
          <span role="columnheader" className="self-end px-2 pb-2 text-sm text-muted-foreground">{hours ? "Heures" : "Missions"}</span>
          {perDay((d) => {
            const note = notes[d.date];
            const gap = missing.has(d.date);
            return (
              <div key={d.date} role="columnheader" className={cn("text-center", off(d) && REST)}>
                <button
                  type="button"
                  disabled={readOnly && !note}
                  onClick={() => (readOnly ? undefined : onNote(d.date))}
                  title={[formatDateLong(d.date), d.holiday, gap ? "À compléter" : null, note].filter(Boolean).join("\n")}
                  aria-label={`${formatDateLong(d.date)}${d.holiday ? `, ${d.holiday}` : ""}${gap ? ", à compléter" : ""}${note ? `, commentaire : ${note}` : ""}${readOnly ? "" : ". Commenter"}`}
                  className={cn("relative grid w-full justify-items-center rounded-sm pt-1 pb-2.5", !readOnly && "hover:bg-hairline")}
                >
                  <span className="text-xs leading-4 text-muted-foreground">{WEEKDAYS_LETTER[weekday(d.date)]}</span>
                  <span className={cn(
                    "grid size-6 place-items-center rounded-full text-sm font-semibold",
                    d.date === now ? "bg-ink text-surface" : gap ? "bg-rose text-danger" : off(d) && "text-muted-foreground",
                  )}>{dayOfMonth(d.date)}</span>
                  {note ? <span className="absolute bottom-0.5 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-brand-deep" /> : null}
                </button>
              </div>
            );
          })}
          <span role="columnheader" className="self-end pr-2 pb-2 text-right text-sm text-muted-foreground">{hours ? "Jours" : "Total"}</span>
        </div>

        {lines.map((line, row) => {
          const on = line.key === activeKey && !readOnly;
          const editable = !readOnly && line.editable !== null;
          return (
            <div key={line.key} role="row" className={cn("grid border-b border-border", on && "bg-canvas")} style={columns}>
              <div role="rowheader" className="relative flex min-w-0 items-center gap-2 py-1.5 pl-3">
                {on ? <span className="absolute inset-y-3 left-0 w-1 rounded-full bg-brand-deep" aria-hidden /> : null}
                <button
                  type="button"
                  disabled={readOnly || !line.editable}
                  onClick={() => onActivate(line.key)}
                  className="min-w-0 flex-1 text-left"
                  title={`${line.label}\n${line.context}`}
                >
                  <span className="block truncate text-sm font-semibold">{line.label}</span>
                  <span className={cn("block truncate text-xs leading-5 text-muted-foreground", editable && "pr-20")}>{line.context}{line.editable ? "" : ", fermée"}</span>
                </button>
                {editable ? (
                  <button
                    type="button"
                    onClick={() => (onActivate(line.key), onFill(line))}
                    aria-label={`Compléter le mois avec ${line.label}`}
                    title="Remplir tous les jours encore libres"
                    className="absolute right-2 bottom-1 min-h-6 rounded-sm px-1 text-xs font-semibold text-coal underline underline-offset-2 hover:bg-brand hover:text-ink"
                  >
                    Compléter
                  </button>
                ) : null}
              </div>
              {perDay((day, col) => {
                const minutes = getMinutes(entries, line.key, day.date);
                const room = roomFor(entries, line, day, unit, dayMinutes);
                const swap = !readOnly && room === 0 && minutes === 0 && canMove(entries, line, day, unit);
                const locked = readOnly || (room === 0 && minutes === 0);
                const ratio = minutes / dayMinutes;
                const name = `${line.label}, ${formatDateLong(day.date)}`;
                const pos = `${row}:${col}`;
                return (
                  <div
                    key={day.date}
                    role="gridcell"
                    className={cn("px-px py-1.5", off(day) ? REST : day.leaveMinutes >= day.expected && day.expected > 0 && "bg-salmon/25")}
                  >
                    {hours && !readOnly ? (
                      <HourCell
                        pos={pos} name={name} minutes={minutes} disabled={locked}
                        onCommit={(m) => onSet(line, day, m)} onFocus={() => onActivate(line.key)}
                        onMove={(e) => move(e, row, col)}
                      />
                    ) : (
                      <button
                        type="button"
                        data-pos={pos}
                        tabIndex={on || (row === 0 && !active) ? (col === 0 ? 0 : -1) : row === 0 && col === 0 ? 0 : -1}
                        aria-disabled={locked && !swap}
                        title={swap ? `Passer ce jour sur ${line.label}` : undefined}
                        aria-label={`${name} : ${minutes ? `${formatNumber(ratio)} jour` : swap ? "déjà rempli sur une autre ligne, activer pour le déplacer ici" : isLineOpen(line, day.date) ? "vide" : "mission fermée"}`}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          if (swap) return onMove(line, day);
                          if (locked) return;
                          const value = cycle(line, day);
                          paint.current = { key: line.key, value };
                          if (e.pointerType !== "mouse") e.currentTarget.releasePointerCapture?.(e.pointerId);
                          onActivate(line.key);
                          onSet(line, day, value);
                        }}
                        onPointerEnter={() => {
                          const brush = paint.current;
                          if (!brush || brush.key !== line.key || locked || off(day)) return;
                          onSet(line, day, brush.value, true);
                        }}
                        // Clic simulé par une technologie d'assistance.
                        onClick={(e) => e.detail === 0 && (swap ? onMove(line, day) : !locked && onSet(line, day, cycle(line, day)))}
                        onKeyDown={(e) => {
                          if (move(e, row, col)) return;
                          if (swap && e.key === "1") return onMove(line, day);
                          if (locked) return;
                          const keys: Record<string, number> = { "1": dayMinutes, "5": dayMinutes / 2, "0": 0, Delete: 0, Backspace: 0 };
                          if (!(e.key in keys)) return;
                          e.preventDefault();
                          onSet(line, day, keys[e.key]!);
                          if (keys[e.key]) focusCell(row, col + 1);
                        }}
                        className={cn(
                          BLOCK, "touch-none select-none",
                          swap ? "cursor-pointer hover:shadow-[inset_0_0_0_2px_var(--color-stone)]" : locked ? "cursor-default" : "shadow-ring-strong hover:shadow-[0_0_0_2px_var(--color-ink)]",
                          !locked && !off(day) && "bg-surface",
                          !minutes && missing.has(day.date) && "border border-dashed border-stone",
                        )}
                      >
                        <span className="absolute inset-x-0 bottom-0 bg-plot-work transition-[height] duration-100" style={{ height: `${Math.min(1, ratio) * 100}%` }} aria-hidden />
                        {minutes && (hours || ratio !== 1) ? (
                          <span className={cn("relative text-xs font-semibold text-surface", ratio >= 1 ? "mb-2.5" : "mb-0.5")}>
                            {hours ? formatNumber(minutes / 60) : label(ratio)}
                          </span>
                        ) : null}
                      </button>
                    )}
                  </div>
                );
              })}
              <div role="gridcell" className="self-center pr-2 text-right font-semibold">{formatNumber(totals.byLine[line.key] ?? 0)}</div>
            </div>
          );
        })}

        {totals.absent > 0 ? (
          <div role="row" className="grid border-b border-border" style={columns}>
            <div role="rowheader" className="flex items-center gap-2 py-1.5 pl-3">
              <div className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Absences</span>
                <span className="block truncate text-xs leading-5 text-muted-foreground">{[...new Set(days.flatMap((d) => d.leaves.map((l) => l.label)))].join(", ")}</span>
              </div>
              <Lock className="mr-2 size-4 text-muted-foreground" aria-label="Verrouillées, issues des congés validés" />
            </div>
            {perDay((d) => {
              const ratio = d.leaveMinutes / dayMinutes;
              return (
                <div key={d.date} role="gridcell" aria-label={ratio ? `Absence, ${formatDateLong(d.date)} : ${formatNumber(ratio)} jour` : undefined} className={cn("px-px py-1.5", off(d) && REST)}>
                  {ratio ? (
                    <span className={BLOCK} title={d.leaves.map((l) => l.label).join(", ")}>
                      <span className="absolute inset-x-0 bottom-0 bg-salmon" style={{ height: `${Math.min(1, ratio) * 100}%` }} aria-hidden />
                      {ratio !== 1 ? <span className="relative mb-0.5 text-xs font-semibold">{label(ratio)}</span> : null}
                    </span>
                  ) : null}
                </div>
              );
            })}
            <div role="gridcell" className="self-center pr-2 text-right font-semibold">{formatNumber(totals.absent)}</div>
          </div>
        ) : null}

        <div role="row" className="grid items-center" style={columns}>
          <div role="rowheader" className="py-3 pl-3 text-sm font-semibold">Total par semaine</div>
          {perWeek((week) => {
            const sum = week.reduce((n, d) => n + workedOn(entries, d.date) + d.leaveMinutes, 0) / dayMinutes;
            return (
              <div key={week[0]!.date} role="gridcell" aria-colspan={week.length} style={{ gridColumn: `span ${week.length}` }} className="text-center text-sm font-semibold whitespace-nowrap">
                {sum ? amount(sum) : week.some((d) => d.expected > 0) ? <span className="font-normal text-muted-foreground" aria-label="Rien de saisi">–</span> : null}
              </div>
            );
          })}
          <div role="gridcell" className="pr-2 text-right font-semibold">{formatNumber(totals.worked + totals.absent)}</div>
        </div>
      </div>
    </div>
  );
}

/** Saisie horaire : « 7 », « 3,5 » ou « 7h30 ». */
function HourCell({
  pos, name, minutes, disabled, onCommit, onFocus, onMove,
}: {
  pos: string;
  name: string;
  minutes: number;
  disabled: boolean;
  onCommit: (minutes: number) => void;
  onFocus: () => void;
  onMove: (e: KeyboardEvent) => boolean;
}) {
  const shown = minutes ? formatNumber(minutes / 60) : "";
  return (
    <input
      key={shown}
      data-cell
      data-pos={pos}
      inputMode="decimal"
      defaultValue={shown}
      disabled={disabled}
      aria-label={`${name}, en heures`}
      onFocus={(e) => (onFocus(), e.currentTarget.select())}
      onBlur={(e) => {
        const value = parseHours(e.currentTarget.value);
        if (value === null) e.currentTarget.value = shown;
        else if (value !== minutes) onCommit(value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else onMove(e);
      }}
      className={cn(
        "h-9 w-full rounded-sm text-center text-xs font-semibold",
        disabled ? "bg-transparent" : minutes ? "bg-plot-work text-surface" : "bg-surface shadow-ring-strong",
      )}
    />
  );
}

export function parseHours(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return 0;
  const clock = /^(\d{1,2})\s*[h:]\s*(\d{0,2})$/.exec(t);
  const minutes = clock ? Number(clock[1]) * 60 + Number(clock[2] || 0) : Math.round(Number(t.replace(",", ".")) * 60);
  return Number.isFinite(minutes) && minutes >= 0 && minutes <= 24 * 60 ? minutes : null;
}
