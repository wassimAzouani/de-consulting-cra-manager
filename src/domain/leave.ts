import { addDays, eachDay, isWeekend, weekday, type ISODate } from "./dates";
import type { Holidays } from "./holidays";

/** Part travaillée de chaque jour, du lundi au dimanche : 0, 0.5 ou 1. */
export type Schedule = readonly number[];
export const FULL_TIME: Schedule = [1, 1, 1, 1, 1, 0, 0];

export interface LeaveRange {
  startDate: ISODate;
  /** Commence l'après-midi. */
  startPm: boolean;
  endDate: ISODate;
  /** Se termine le midi. */
  endAm: boolean;
}

/**
 * - `scheduled` : jours réellement travaillés dans la semaine type (RTT, maladie…).
 * - `ouvres` : congés payés. On part du premier jour qui aurait été travaillé et on
 *   compte tous les jours ouvrés jusqu'à la reprise, même non travaillés à temps partiel.
 */
export type CountMode = "scheduled" | "ouvres";

export interface LeavePortion {
  date: ISODate;
  am: boolean;
  pm: boolean;
  /** Part de journée couverte, jamais plus que la part travaillée ce jour-là. */
  amount: number;
}

export function rangeError(r: LeaveRange): string | null {
  if (r.endDate < r.startDate) return "La date de fin précède la date de début.";
  if (r.startDate === r.endDate && r.startPm && r.endAm)
    return "Choisissez le matin, l’après-midi ou la journée entière.";
  return null;
}

/** Part travaillée attendue ce jour-là, jours fériés déduits. */
export const expectedOn = (date: ISODate, schedule: Schedule, holidays: Holidays): number =>
  holidays.has(date) ? 0 : (schedule[weekday(date)] ?? 0);

const halves = (r: LeaveRange, date: ISODate) => ({
  am: !(date === r.startDate && r.startPm),
  pm: !(date === r.endDate && r.endAm),
});

/** Détail jour par jour, tel qu'il se lit dans le CRA et le calendrier. */
export function leavePortions(
  r: LeaveRange,
  schedule: Schedule,
  holidays: Holidays,
): LeavePortion[] {
  const out: LeavePortion[] = [];
  for (const date of eachDay(r.startDate, r.endDate)) {
    const expected = expectedOn(date, schedule, holidays);
    if (expected === 0) continue;
    const { am, pm } = halves(r, date);
    const covered = (am ? 0.5 : 0) + (pm ? 0.5 : 0);
    if (covered === 0) continue;
    out.push({ date, am, pm, amount: Math.min(expected, covered) });
  }
  return out;
}

/** Nombre de jours décomptés du solde. */
export function countLeaveDays(
  r: LeaveRange,
  schedule: Schedule,
  holidays: Holidays,
  mode: CountMode,
): number {
  if (rangeError(r)) return 0;
  const portions = leavePortions(r, schedule, holidays);
  if (portions.length === 0) return 0;
  if (mode === "scheduled") return portions.reduce((s, p) => s + p.amount, 0);

  const start = portions[0]!.date;
  let end = r.endDate;
  // Sans reprise le midi, l'absence court jusqu'à la veille du prochain jour travaillé.
  if (!r.endAm && schedule.some((f) => f > 0)) {
    for (let d = addDays(end, 1); ; d = addDays(d, 1)) {
      if ((schedule[weekday(d)] ?? 0) > 0) break;
      end = d;
    }
  }
  let total = 0;
  for (const date of eachDay(start, end)) {
    if (isWeekend(date) || holidays.has(date)) continue;
    const { am, pm } = date <= r.endDate ? halves(r, date) : { am: true, pm: true };
    total += (am ? 0.5 : 0) + (pm ? 0.5 : 0);
  }
  return total;
}

/** Deux absences se chevauchent si elles partagent au moins une demi-journée. */
export function overlaps(a: LeaveRange, b: LeaveRange): boolean {
  const startKey = (r: LeaveRange) => `${r.startDate}${r.startPm ? "P" : "A"}`;
  const endKey = (r: LeaveRange) => `${r.endDate}${r.endAm ? "A" : "P"}`;
  return startKey(a) <= endKey(b) && startKey(b) <= endKey(a);
}

export function describeHalves(r: LeaveRange): string | null {
  if (r.startDate === r.endDate) return r.startPm ? "après-midi" : r.endAm ? "matin" : null;
  const parts = [r.startPm && "départ le midi", r.endAm && "retour le midi"].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

export function describeSchedule(schedule: Schedule): string {
  const total = schedule.reduce((s, f) => s + f, 0);
  const full = FULL_TIME.every((f, i) => f === schedule[i]);
  return full ? "Temps plein" : `Temps partiel, ${String(total).replace(".", ",")} j / semaine`;
}
