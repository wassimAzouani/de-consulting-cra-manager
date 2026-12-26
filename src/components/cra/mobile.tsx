"use client";

import { cn } from "cn";
import { useState } from "react";
import { canMove, getMinutes, isLineOpen, nextValue, roomFor, workedOn, type CraDay } from "@/domain/cra";
import { capitalize, dayOfMonth, formatDateLong, formatDays, formatNumber, isoWeek, weekday, WEEKDAYS_LETTER } from "@/domain/dates";
import { Button } from "../kit/core";
import { Dialog, DialogActions } from "../kit/dialog";
import { Input } from "../kit/form";
import type { GridProps } from "./editor";
import { parseHours, weeksOf } from "./grid";

/**
 * Sur téléphone, 31 colonnes ne tiennent pas. On choisit une mission, puis on touche
 * les jours d'un calendrier : même logique de ligne active que la grille.
 */
export function MobileMonth(p: GridProps) {
  const { sheet, lines, entries, notes, totals, readOnly, activeKey, onActivate, onSet, onMove, onFill } = p;
  const { days, unit, dayMinutes } = sheet;
  const active = lines.find((l) => l.key === activeKey) ?? lines[0] ?? null;

  const [typing, setTyping] = useState<CraDay | null>(null);
  const hours = unit === "hour";

  return (
    <div className="card p-3 sm:p-6 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-start md:gap-6 xl:hidden">
      <div>
      {lines.length ? (
        <fieldset className="mb-3">
          <legend className="mb-2 text-sm text-muted-foreground">{readOnly ? "Temps saisi" : "Choisissez une ligne, puis touchez les jours"}</legend>
          <div className="grid gap-2">
            {lines.map((l) => {
              const on = !readOnly && l.key === active?.key;
              return (
                <label
                  key={l.key}
                  className={cn(
                    "relative flex min-h-12 items-center gap-3 rounded-lg px-3 py-1.5 has-focus-visible:outline-2 has-focus-visible:outline-ink",
                    on ? "bg-canvas shadow-[inset_0_0_0_2px_var(--color-coal)]" : "shadow-ring",
                  )}
                >
                  {readOnly ? null : (
                    <input type="radio" name="ligne" className="size-5 shrink-0 accent-ink" checked={on} disabled={!l.editable} onChange={() => onActivate(l.key)} />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{l.label}</span>
                    <span className="block truncate text-sm text-muted-foreground">{l.context}</span>
                  </span>
                  <span className="tabular font-semibold">{formatNumber(totals.byLine[l.key] ?? 0)} j</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      {readOnly || !active?.editable ? null : (
        <Button variant="dark" className="mb-4 w-full" onClick={() => onFill(active)}>Compléter le mois</Button>
      )}
      </div>

      <div>
      <div className="tabular grid grid-cols-[28px_repeat(7,minmax(0,1fr))] gap-1">
        <span aria-hidden />
        {WEEKDAYS_LETTER.map((l, i) => <span key={i} className="pb-1 text-center text-xs text-muted-foreground" aria-hidden>{l}</span>)}
        {weeksOf(days).map((week) => {
          const n = isoWeek(week[0]!.date);
          const usable = !readOnly && active?.editable && week.some((d) => d.expected > 0);
          return (
            <div key={n} className="contents">
              <button
                type="button"
                disabled={!usable}
                onClick={() => active && onFill(active, week)}
                className={cn("col-start-1 rounded-md text-xs font-semibold", usable ? "bg-canvas text-coal active:bg-brand active:text-ink" : "text-muted-foreground")}
              >
                <span className="sr-only">Semaine </span>{n}{usable ? <span className="sr-only">, remplir avec {active?.label}</span> : null}
              </button>
              {week.map((day) => {
                const mine = active ? getMinutes(entries, active.key, day.date) : 0;
                const all = workedOn(entries, day.date);
                const shown = readOnly ? all : mine;
                const others = readOnly ? 0 : all - mine;
                const pct = (m: number) => `${Math.min(1, m / dayMinutes) * 100}%`;
                const offDay = day.weekend || day.holiday !== null;
                const room = active ? roomFor(entries, active, day, unit, dayMinutes) : 0;
                const swap = !readOnly && active !== null && room === 0 && mine === 0 && canMove(entries, active, day, unit);
                const locked = readOnly || !active || (room === 0 && mine === 0 && !swap);
                const covered = Math.min(1, (all + day.leaveMinutes) / dayMinutes);
                const text = [
                  formatDateLong(day.date), day.holiday,
                  day.leaveMinutes ? `absence ${formatNumber(day.leaveMinutes / dayMinutes)}` : null,
                  shown ? `${formatNumber(shown / dayMinutes)} jour` : null,
                  others ? `${formatNumber(others / dayMinutes)} sur une autre ligne` : null,
                  notes[day.date] ? "commenté" : null,
                  active && !isLineOpen(active, day.date) && !readOnly ? "mission fermée" : null,
                ].filter(Boolean).join(", ");
                return (
                  <button
                    key={day.date}
                    type="button"
                    aria-disabled={locked}
                    aria-label={text}
                    onClick={() => !locked && active && (hours ? setTyping(day) : swap ? onMove(active, day) : onSet(active, day, nextValue(mine, room, dayMinutes)))}
                    style={{ gridColumnStart: weekday(day.date) + 2 }}
                    className={cn(
                      "relative h-14 overflow-hidden rounded-md",
                      offDay ? "hatch bg-hairline/60" : "bg-surface shadow-ring-strong",
                      locked && "cursor-default",
                    )}
                  >
                    <span className="absolute inset-x-0 bottom-0 flex flex-col-reverse" style={{ height: "100%" }} aria-hidden>
                      <span className="bg-plot-work transition-[height] duration-100" style={{ height: pct(shown) }} />
                      <span className="bg-hairline" style={{ height: pct(others) }} />
                      <span className="bg-salmon" style={{ height: pct(day.leaveMinutes) }} />
                    </span>
                    <span className={cn("absolute top-1 left-0 w-full text-sm font-semibold", covered >= 1 && shown >= dayMinutes ? "text-surface" : offDay ? "text-muted-foreground" : "text-ink")} aria-hidden>
                      {dayOfMonth(day.date)}
                    </span>
                    {shown ? (
                      <span className="absolute bottom-1 left-0 w-full text-xs font-semibold text-surface" aria-hidden>
                        {unit === "hour" ? formatNumber(shown / 60) : shown === dayMinutes / 2 ? "½" : formatNumber(shown / dayMinutes)}
                      </span>
                    ) : null}
                    {notes[day.date] ? <span className="absolute top-1 right-1 size-1.5 rounded-full bg-brand-deep" aria-hidden /> : null}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
      {totals.absent > 0 ? (
        <p className="mt-3 flex items-center gap-2 text-sm">
          <span className="size-4 rounded-sm bg-salmon" aria-hidden /> Absence validée, verrouillée : {formatDays(totals.absent)}
        </p>
      ) : null}
      </div>
      {typing && active ? (
        <HoursDialog
          day={typing} line={active.label} minutes={getMinutes(entries, active.key, typing.date)} room={roomFor(entries, active, typing, unit, dayMinutes)} dayMinutes={dayMinutes}
          onClose={() => setTyping(null)}
          onSave={(m) => (setTyping(null), onSet(active, typing, m))}
        />
      ) : null}
    </div>
  );
}

/** Au doigt, les heures se tapent dans une feuille avec les valeurs courantes à portée. */
function HoursDialog({ day, line, minutes, room, dayMinutes, onClose, onSave }: {
  day: CraDay; line: string; minutes: number; room: number; dayMinutes: number; onClose: () => void; onSave: (minutes: number) => void;
}) {
  const [text, setText] = useState(minutes ? formatNumber(minutes / 60) : "");
  const value = parseHours(text);
  const error = value === null ? "Écrivez par exemple 7, 3,5 ou 7h30." : value > room ? `Il reste ${formatNumber(room / 60)} h ce jour-là.` : null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={capitalize(formatDateLong(day.date))} description={line}>
      <form className="grid gap-4" onSubmit={(e) => (e.preventDefault(), value !== null && !error && onSave(value))}>
        <div className="flex flex-wrap gap-2">
          {[dayMinutes, dayMinutes / 2].filter((m) => m <= room).map((m) => <Button key={m} onClick={() => onSave(m)}>{formatNumber(m / 60)} h</Button>)}
          {minutes ? <Button variant="ghost" onClick={() => onSave(0)}>Vider ce jour</Button> : null}
        </div>
        <Input label="Heures travaillées" inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} error={text ? error : null} />
        <DialogActions><Button type="submit" variant="default" disabled={Boolean(error)}>Enregistrer</Button></DialogActions>
      </form>
    </Dialog>
  );
}
