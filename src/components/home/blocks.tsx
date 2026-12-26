import { cn } from "cn";
import Link from "next/link";
import type { CSSProperties } from "react";
import { capitalize, dayOfMonth, diffDays, formatDateShort, formatDays, formatNumber, formatRange, WEEKDAYS_SHORT, weekday, type ISODate, type ISOMonth } from "@/domain/dates";
import { describeHalves } from "@/domain/leave";
import type { DayFill, PresenceDay, TeamRow } from "@/server/services/insights";
import type { LeaveRow } from "@/server/services/leave";
import { LeaveLines } from "../cards";
import { CraTag, Face, LeaveTag } from "../kit/core";
import { Paged } from "./paged";

/** Nombre qui se déroule à l'arrivée. Le lecteur d'écran lit la valeur finale. */
export function Count({ value, className }: { value: number; className?: string }) {
  const text = formatNumber(value);
  const whole = Math.trunc(value);
  if (value < 0) return <span className={className}>{text}</span>;
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden><span className="count" style={{ "--count": whole } as CSSProperties} />{text.slice(formatNumber(whole).length)}</span>
    </span>
  );
}

const dayTip = (d: DayFill) => {
  const parts = [d.work ? `${formatDays(d.work)} travaillé${d.work >= 2 ? "s" : ""}` : "", d.leave ? `${formatDays(d.leave)} d’absence` : ""].filter(Boolean);
  return `${capitalize(formatDateShort(d.date))}|${parts.join(", ") || (d.expected === 0 ? "Non travaillé" : "Rien de saisi")}`;
};

/** Une journée : la part attendue en gris, ce qui est saisi par-dessus. Un jour non travaillé n'est qu'un point : les semaines se lisent d'elles-mêmes. */
function LightCell({ day, delay, className = "h-6" }: { day: DayFill; delay: number; className?: string }) {
  const off = !day.expected && !day.work && !day.leave;
  return (
    <span data-tip={dayTip(day)} className={cn("relative block min-w-0 flex-1 overflow-hidden rounded-sm", className, off ? "grid place-items-center" : "transition-opacity hover:opacity-75")}>
      {off ? <span className="size-1 rounded-full bg-line" /> : (
        <>
          <span className="absolute inset-x-0 bottom-0 bg-hairline" style={{ height: `${Math.min(1, day.expected) * 100}%` }} />
          <span className="fill-up relative flex h-full flex-col-reverse" style={{ animationDelay: `${delay}ms` }}>
            <span className="bg-coal" style={{ height: `${Math.min(1, day.work) * 100}%` }} />
            <span className="bg-salmon" style={{ height: `${Math.min(1, day.leave) * 100}%` }} />
          </span>
        </>
      )}
    </span>
  );
}

/** Le mois du salarié, en une ligne. */
export function MonthStrip({ days, today }: { days: DayFill[]; today: ISODate }) {
  return (
    <div aria-hidden>
      <div className="flex gap-0.5 sm:gap-1">
        {days.map((d, i) => <LightCell key={d.date} day={d} delay={200 + i * 28} className="h-14 sm:h-16" />)}
      </div>
      <div className="mt-1.5 flex gap-0.5 sm:gap-1">
        {days.map((d, i) => (
          <span key={d.date} className={cn("tabular block min-w-0 flex-1 text-center text-xs", d.date === today ? "font-semibold text-link" : "text-muted-foreground", (i % 5 !== 0 || i === 30) && d.date !== today && "max-sm:invisible")}>{dayOfMonth(d.date)}</span>
        ))}
      </div>
    </div>
  );
}

const ORDER = { submitted: 0, rejected: 1, draft: 2, missing: 3, approved: 4 };
/** Peu de lignes à la fois, grandes et aérées : le reste est à une flèche. */
const PER_PAGE = 4;
const ROW = "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2.5 @xl:grid-cols-[12rem_minmax(0,1fr)_3rem_6.5rem] @4xl:grid-cols-[15rem_minmax(0,1fr)_3.5rem_6.5rem] @4xl:gap-x-6";

/** Chaque salarié sur une ligne, chaque jour dans une case. Ceux qui attendent un geste viennent en premier ; la liste se feuillette. */
export function TeamWall({ rows, month, today }: { rows: TeamRow[]; month: ISOMonth; today: ISODate }) {
  const sorted = [...rows].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  // Colonnes étroites : les numéros ne tiennent plus côte à côte, il reste les lundis et aujourd'hui.
  const landmark = (d: ISODate) => d === today || (weekday(d) === 0 && Math.abs(diffDays(d, today)) !== 1);
  return (
    <div className="@container -mx-2">
      <div className={cn(ROW, "mb-1 px-2 @max-xl:hidden")} aria-hidden>
        <div className="col-start-2 flex gap-[3px] @4xl:gap-1">
          {rows[0]!.days.map((d) => (
            <span key={d.date} className={cn("tabular flex min-w-0 flex-1 justify-center text-xs", d.date === today ? "font-semibold text-link" : "text-muted-foreground", !landmark(d.date) && "@max-[60rem]:invisible")}>{dayOfMonth(d.date)}</span>
          ))}
        </div>
      </div>
      <Paged size={PER_PAGE} unit={["salarié", "salariés"]} className="grid gap-y-1 @max-xl:gap-y-2">
        {sorted.map((r, row) => (
          <Link key={r.userId} href={`/gestion/cra/${r.userId}/${month}`} className={cn(ROW, "rounded-md px-2 py-2.5 transition-colors hover:bg-canvas")}>
            <span className="flex min-w-0 items-center gap-3">
              <Face name={r.name} size="lg" />
              <span className="truncate font-medium text-ink">{r.name}</span>
            </span>
            <span className="flex gap-0.5 @max-xl:order-last @max-xl:col-span-full @xl:gap-[3px] @4xl:gap-1" aria-hidden>
              {r.days.map((d, i) => <LightCell key={d.date} day={d} delay={200 + (row % PER_PAGE) * 60 + i * 16} className="h-8" />)}
            </span>
            <span className="tabular text-right text-sm whitespace-nowrap text-muted-foreground">
              <span aria-hidden>{formatNumber(r.worked)} j</span><span className="sr-only">{formatDays(r.worked)} saisi{r.worked >= 2 ? "s" : ""}</span>
            </span>
            <span className="justify-self-end"><CraTag status={r.status} /></span>
          </Link>
        ))}
      </Paged>
    </div>
  );
}

/** Légende des cases. `today` ajoute le repère jaune de l'arc. */
export function WallLegend({ today, className }: { today?: boolean; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground", className)}>
      {[["Travaillé", "bg-coal"], ["Absence", "bg-salmon"], ["À remplir", "bg-hairline"]].map(([label, color]) => (
        <li key={label} className="flex items-center gap-2"><span className={cn("size-3 rounded-sm", color)} aria-hidden />{label}</li>
      ))}
      {today ? <li className="flex items-center gap-2"><span className="size-3 rounded-full bg-brand" aria-hidden />Aujourd’hui</li> : null}
    </ul>
  );
}

/** La semaine, une colonne par jour : seuls les absents sont nommés. */
export function WeekPresence({ days, today, showLabel }: { days: PresenceDay[]; today: ISODate; showLabel: boolean }) {
  return (
    <ol className="grid flex-1 gap-2 sm:grid-cols-5">
      {days.map((d) => (
        <li key={d.date} className={cn("flex gap-x-4 gap-y-3 rounded-lg p-3 max-sm:items-center sm:min-h-40 sm:flex-col", d.date === today ? "bg-wash" : "bg-muted", d.holiday && "hatch")}>
          <p className="max-sm:w-12 max-sm:shrink-0" aria-current={d.date === today ? "date" : undefined}>
            <span className="block text-sm text-muted-foreground">{capitalize(WEEKDAYS_SHORT[weekday(d.date)]!)}</span>
            <span className={cn("figure text-lg", d.date === today && "text-link")}>{dayOfMonth(d.date)}</span>
          </p>
          {d.holiday ? <p className="text-sm font-semibold">{d.holiday}</p> : d.away.length ? (
            <ul className="grid min-w-0 gap-2">
              {d.away.slice(0, 4).map((a) => (
                <li key={a.userId + a.half} className="min-w-0 text-sm" title={a.name}>
                  <span className="flex min-w-0 items-center gap-2">
                    <Face name={a.name} size="sm" />
                    <span className="truncate font-semibold" aria-hidden>{a.name.split(" ")[0]}</span>
                    <span className="sr-only">{a.name}</span>
                  </span>
                  {showLabel || a.half ? <span className="mt-1 block text-xs text-muted-foreground max-sm:pl-8">{[showLabel ? a.label : "", a.half].filter(Boolean).join(", ")}</span> : null}
                </li>
              ))}
              {d.away.length > 4 ? <li className="text-sm text-muted-foreground">et {d.away.length - 4} de plus</li> : null}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Équipe au complet</p>}
        </li>
      ))}
    </ol>
  );
}

/** La prochaine absence, en grand, puis les suivantes. */
export function NextLeaves({ leaves, today }: { leaves: LeaveRow[]; today: ISODate }) {
  const [next, ...others] = leaves;
  if (!next) return <p className="text-muted-foreground">Rien de prévu pour l’instant.</p>;
  const wait = diffDays(today, next.startDate);
  const halves = describeHalves(next);
  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex flex-1 flex-col justify-between gap-y-6 rounded-md bg-wash p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="figure text-2xl">{wait <= 0 ? "En cours" : wait === 1 ? "Demain" : `Dans ${wait} jours`}</p>
          <LeaveTag status={next.status} />
        </div>
        <div>
        <p className="font-semibold">{capitalize(formatRange(next.startDate, next.endDate))}{halves ? `, ${halves}` : ""}</p>
        <p className="text-sm text-coal">{next.typeLabel}, {formatDays(next.days)}</p>
        </div>
      </div>
      {others.length ? <LeaveLines leaves={others.slice(0, 2)} /> : null}
    </div>
  );
}
