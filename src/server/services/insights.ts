import { and, eq, gte, lte, sql } from "drizzle-orm";
import { addDays, daysOfMonth, diffDays, eachMonth, firstDay, isWeekend, lastDay, monthOf, startOfWeek, today, type ISODate, type ISOMonth } from "@/domain/dates";
import { expectedOn, FULL_TIME, leavePortions } from "@/domain/leave";
import type { Actor } from "../audit";
import { db } from "../db";
import { client, cra, craEntry, mission } from "../db/schema";
import { getCalendar } from "./calendar";
import { listSheets, type ListStatus } from "./cra";

/** Aperçus de l'accueil. Tout est exprimé en jours. */

export interface DayFill {
  date: ISODate;
  work: number;
  leave: number;
  /** Part de journée attendue : 0 le week-end, 0,5 pour une demi-journée de temps partiel. */
  expected: number;
}
export interface TeamRow {
  userId: string;
  name: string;
  status: ListStatus;
  worked: number;
  days: DayFill[];
}

/** Le mois de chaque salarié, jour par jour. */
export async function teamMonth(actor: Actor, month: ISOMonth): Promise<TeamRow[]> {
  const [sheets, calendar, entries] = await Promise.all([
    listSheets({ month }),
    getCalendar(actor, firstDay(month), lastDay(month)),
    db
      .select({ userId: cra.userId, date: craEntry.date, days: sql<number>`sum(${craEntry.minutes})::float / ${cra.dayMinutes}` })
      .from(craEntry)
      .innerJoin(cra, eq(cra.id, craEntry.craId))
      .where(eq(cra.month, month))
      .groupBy(cra.userId, cra.dayMinutes, craEntry.date),
  ]);
  const holidays = new Map(Object.entries(calendar.holidays));
  const worked = new Map(entries.map((e) => [`${e.userId} ${e.date}`, e.days]));
  const people = new Map(calendar.rows.map((r) => [r.userId, r]));
  return sheets.map((s) => {
    const person = people.get(s.userId);
    const schedule = person?.schedule ?? FULL_TIME;
    const leave = new Map<ISODate, number>();
    for (const bar of person?.bars ?? [])
      if (bar.status === "approved" && bar.isAbsence)
        for (const p of leavePortions(bar, schedule, holidays)) leave.set(p.date, (leave.get(p.date) ?? 0) + p.amount);
    return {
      userId: s.userId,
      name: s.userName,
      status: s.status,
      worked: s.days,
      days: daysOfMonth(month).map((date) => ({
        date, work: worked.get(`${s.userId} ${date}`) ?? 0, leave: leave.get(date) ?? 0, expected: expectedOn(date, schedule, holidays),
      })),
    };
  });
}

export interface ActivityMonth {
  month: ISOMonth;
  worked: number;
  absent: number;
  clients: { id: string | null; name: string; days: number }[];
}

/** Jours saisis et absences validées, mois par mois. Les mois vides d'avant la première saisie sont retirés. */
export async function activity(actor: Actor, from: ISOMonth, to: ISOMonth, userId?: string): Promise<ActivityMonth[]> {
  const [entries, calendar] = await Promise.all([
    db
      .select({ month: cra.month, id: client.id, name: client.name, days: sql<number>`sum(${craEntry.minutes}::float / ${cra.dayMinutes})` })
      .from(craEntry)
      .innerJoin(cra, eq(cra.id, craEntry.craId))
      .leftJoin(mission, eq(mission.id, craEntry.missionId))
      .leftJoin(client, eq(client.id, mission.clientId))
      .where(and(gte(cra.month, from), lte(cra.month, to), userId ? eq(cra.userId, userId) : undefined))
      .groupBy(cra.month, client.id, client.name),
    getCalendar(actor, firstDay(from), lastDay(to), { userId }),
  ]);
  const holidays = new Map(Object.entries(calendar.holidays));
  const absent = new Map<ISOMonth, number>();
  for (const row of calendar.rows)
    for (const bar of row.bars)
      if (bar.status === "approved" && bar.isAbsence)
        for (const p of leavePortions(bar, row.schedule, holidays)) absent.set(monthOf(p.date), (absent.get(monthOf(p.date)) ?? 0) + p.amount);
  const months = eachMonth(firstDay(from), lastDay(to)).map((month) => {
    const clients = entries.filter((e) => e.month === month).map(({ id, name, days }) => ({ id, name: name ?? "Temps interne", days }));
    return { month, worked: clients.reduce((n, c) => n + c.days, 0), absent: absent.get(month) ?? 0, clients };
  });
  const first = months.findIndex((m) => m.worked > 0);
  return first < 0 ? [] : months.slice(first);
}

export type ActivityStep = "day" | "week" | "month";
export interface ActivityPoint {
  /** Bornes du point, rognées à la période demandée. */
  from: ISODate;
  to: ISODate;
  worked: number;
  absent: number;
  /** La semaine ou le mois de ce point n'est pas terminé : sa valeur va encore monter. */
  open: boolean;
}

/**
 * Pas du graphique pour une période : des mois quand elle couvre plusieurs mois entiers,
 * sinon des jours jusqu'à 45 jours, des semaines jusqu'à 190, des mois au-delà.
 */
export function stepOf(from: ISODate, to: ISODate): ActivityStep {
  const whole = from === firstDay(monthOf(from)) && to === lastDay(monthOf(to));
  const days = diffDays(from, to) + 1;
  return whole && monthOf(from) !== monthOf(to) ? "month" : days <= 45 ? "day" : days <= 190 ? "week" : "month";
}

/**
 * Jours saisis et absences validées entre deux dates, au pas de `stepOf`.
 * Les samedis et dimanches sans saisie ne font pas de point ; les mois vides d'avant la première saisie sont retirés.
 */
export async function activitySpan(actor: Actor, from: ISODate, to: ISODate, userId?: string): Promise<{ step: ActivityStep; points: ActivityPoint[] }> {
  const [entries, calendar] = await Promise.all([
    db
      .select({ date: craEntry.date, days: sql<number>`sum(${craEntry.minutes}::float / ${cra.dayMinutes})` })
      .from(craEntry)
      .innerJoin(cra, eq(cra.id, craEntry.craId))
      .where(and(gte(craEntry.date, from), lte(craEntry.date, to), userId ? eq(cra.userId, userId) : undefined))
      .groupBy(craEntry.date),
    getCalendar(actor, from, to, { userId }),
  ]);
  const holidays = new Map(Object.entries(calendar.holidays));
  const worked = new Map(entries.map((e) => [e.date, e.days]));
  const absent = new Map<ISODate, number>();
  for (const row of calendar.rows)
    for (const bar of row.bars)
      if (bar.status === "approved" && bar.isAbsence)
        for (const p of leavePortions(bar, row.schedule, holidays))
          if (p.date >= from && p.date <= to) absent.set(p.date, (absent.get(p.date) ?? 0) + p.amount);

  const step = stepOf(from, to);
  const now = today();
  const points: ActivityPoint[] = [];
  for (let start = from; start <= to; ) {
    // Fin naturelle du point (le jour, le dimanche, le dernier jour du mois), puis rognée à la période.
    const natural = step === "day" ? start : step === "week" ? addDays(startOfWeek(start), 6) : lastDay(monthOf(start));
    const end = natural < to ? natural : to;
    let w = 0;
    let a = 0;
    for (let d = start; d <= end; d = addDays(d, 1)) {
      w += worked.get(d) ?? 0;
      a += absent.get(d) ?? 0;
    }
    if (step !== "day" || w || a || !isWeekend(start)) points.push({ from: start, to: end, worked: w, absent: a, open: step !== "day" && start <= now && natural > now });
    start = addDays(end, 1);
  }
  const first = step === "month" ? points.findIndex((p) => p.worked > 0 || p.absent > 0) : 0;
  return { step, points: first < 0 ? [] : points.slice(first) };
}

export interface PresenceDay {
  date: ISODate;
  holiday: string | null;
  away: { userId: string; name: string; label: string; half: "matin" | "après-midi" | null }[];
}

/** Du lundi au vendredi : qui manque, chaque jour. Le motif suit la règle de `getCalendar`. */
export async function weekPresence(actor: Actor, monday: ISODate): Promise<PresenceDay[]> {
  const { rows, holidays } = await getCalendar(actor, monday, addDays(monday, 4));
  const off = new Map(Object.entries(holidays));
  return [0, 1, 2, 3, 4].map((n) => {
    const date = addDays(monday, n);
    return {
      date,
      holiday: off.get(date) ?? null,
      away: rows.flatMap((r) =>
        r.bars.filter((b) => b.status === "approved" && b.isAbsence).flatMap((b) =>
          leavePortions(b, r.schedule, off).filter((p) => p.date === date)
            .map((p) => ({ userId: r.userId, name: r.name, label: b.label, half: p.am && p.pm ? null : p.am ? ("matin" as const) : ("après-midi" as const) })),
        ),
      ),
    };
  });
}
