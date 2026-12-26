import { cn } from "cn";
import { addDays, dayOfMonth, diffDays, formatDateLong, formatRange, isWeekend, weekday, WEEKDAYS_LETTER, WEEKDAYS_SHORT, type ISODate } from "@/domain/dates";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Face } from "./kit/core";
import { describeHalves } from "@/domain/leave";
import type { CalendarBar, CalendarRow } from "@/server/services/calendar";

/** Position en demi-journées : deux colonnes de grille par jour. */
function place(bar: CalendarBar, days: ISODate[]) {
  const first = days[0]!;
  const last = days.at(-1)!;
  const start = bar.startDate < first ? 0 : diffDays(first, bar.startDate) * 2 + (bar.startPm ? 1 : 0);
  const end = bar.endDate > last ? days.length * 2 : diffDays(first, bar.endDate) * 2 + (bar.endAm ? 1 : 2);
  return { gridColumn: `${start + 1} / ${end + 1}`, gridRow: 1 };
}

const barStyle = (b: CalendarBar) =>
  b.status === "pending"
    ? "bg-cream outline-[1.5px] outline-dashed -outline-offset-[1.5px] outline-coal"
    : b.isAbsence ? "bg-salmon" : "bg-mint";

export function Legend() {
  const items = [
    ["bg-salmon", "Absence validée"],
    ["bg-cream outline-[1.5px] outline-dashed -outline-offset-[1.5px] outline-coal", "En attente"],
    ["hatch bg-hairline", "Week-end ou férié"],
  ] as const;
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      {items.map(([style, label]) => (
        <li key={label} className="flex items-center gap-2"><span className={cn("h-4 w-6 rounded-sm", style)} aria-hidden />{label}</li>
      ))}
    </ul>
  );
}

/** Une ligne par salarié. Sur téléphone, le nom passe au-dessus de sa bande : tout le mois tient à l'écran. */
export function TeamCalendar({ rows, days, holidays, today, selfId }: {
  rows: CalendarRow[];
  days: ISODate[];
  holidays: Record<ISODate, string>;
  today: ISODate;
  selfId: string;
}) {
  const week = days.length <= 7;
  const halves = { gridTemplateColumns: `repeat(${days.length * 2}, minmax(0, 1fr))` };
  const off = (d: ISODate) => isWeekend(d) || d in holidays;
  const row = "grid gap-x-4 md:grid-cols-[208px_minmax(0,1fr)]";

  return (
    <div className="tabular">
      <div className={cn(row, "sticky top-0 z-10 border-b lg:top-16 border-border bg-surface pb-2")}>
        <span className="hidden md:block" />
        <div className="grid" style={halves} aria-hidden>
          {days.map((d, i) => (
            <div key={d} style={{ gridColumn: "span 2" }} className={cn("text-center leading-4", off(d) && "text-muted-foreground", !week && i % 2 === 1 && "max-sm:opacity-0")} title={holidays[d]}>
              <span className="block text-xs">{week ? WEEKDAYS_SHORT[weekday(d)] : WEEKDAYS_LETTER[weekday(d)]}</span>
              <span className={cn("mx-auto block text-xs font-semibold sm:text-sm", d === today && "w-6 max-w-none -translate-x-1/2 relative left-1/2 rounded-full bg-brand text-ink")}>{dayOfMonth(d)}</span>
            </div>
          ))}
        </div>
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.userId} className={cn(row, "items-center border-b border-border py-2 last:border-0")}>
            <div className="min-w-0 max-md:mb-1">
              <span className="flex items-center gap-2.5 text-sm">
                <Face name={r.name} className="max-md:hidden" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{r.name}{r.userId === selfId ? " (vous)" : ""}</span>
                  {r.jobTitle ? <span className="block truncate text-xs text-muted-foreground max-md:hidden">{r.jobTitle}</span> : null}
                </span>
              </span>
            </div>
            <div className="relative grid h-10" style={halves}>
              {days.map((d, i) => (
                <span
                  key={d}
                  aria-hidden
                  style={{ gridColumn: `${i * 2 + 1} / span 2`, gridRow: 1 }}
                  className={cn("border-l border-border first:border-l-0", off(d) ? "hatch bg-canvas" : r.schedule[weekday(d)] === 0 && "bg-canvas", d === today && "bg-wash")}
                />
              ))}
              {r.bars.map((b, i) => {
                const text = `${b.label}, ${formatRange(b.startDate, b.endDate)}${describeHalves(b) ? ` (${describeHalves(b)})` : ""}${b.status === "pending" ? ", en attente" : ""}`;
                return (
                  <Tooltip key={i}>
                    <TooltipTrigger asChild>
                      <span style={place(b, days)} className={cn("@container relative z-[1] my-1 flex min-w-0 items-center overflow-hidden rounded-md", barStyle(b))}>
                        <span className="hidden truncate px-2 text-xs font-semibold @min-[52px]:block" aria-hidden>{b.label}</span>
                        <span className="sr-only">{text}</span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{text}</TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const weekDays = (start: ISODate) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
export const holidayList = (holidays: Record<ISODate, string>) =>
  Object.entries(holidays).map(([d, label]) => `${label}, ${formatDateLong(d)}`).join(" ; ");
