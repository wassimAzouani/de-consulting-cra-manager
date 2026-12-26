import { daysOfMonth, formatDateShort, isWeekend, weekday, type ISODate, type ISOMonth } from "./dates";
import type { Holidays } from "./holidays";
import { expectedOn, type LeavePortion, type Schedule } from "./leave";

export type CraStatus = "draft" | "submitted" | "approved" | "rejected";
export type EntryUnit = "day" | "hour";

export const INTERNAL_ACTIVITIES = {
  formation: "Formation",
  intercontrat: "Intercontrat",
  avant_vente: "Avant-vente",
} as const;
export type InternalActivity = keyof typeof INTERNAL_ACTIVITIES;

/** « m:<id mission> » ou « i:<activité interne> ». */
export type LineKey = string;
export const missionKey = (id: string): LineKey => `m:${id}`;
export const internalKey = (a: InternalActivity): LineKey => `i:${a}`;

export interface CraLine {
  key: LineKey;
  label: string;
  /** Nom du client, ou « Non facturable ». */
  context: string;
  billable: boolean;
  clientId?: string;
  /** Bornes de saisie ; null = ligne conservée pour l'historique, effaçable seulement. */
  editable: { from: ISODate | null; to: ISODate | null } | null;
}

export interface DayLeave {
  label: string;
  portion: LeavePortion;
}

export interface CraDay {
  date: ISODate;
  weekend: boolean;
  holiday: string | null;
  /** Minutes attendues selon la semaine type. */
  expected: number;
  /** Minutes couvertes par des congés validés. */
  leaveMinutes: number;
  leaves: DayLeave[];
}

/** minutes[ligne][date] */
export type Entries = Record<LineKey, Record<ISODate, number>>;
export type DayNotes = Record<ISODate, string>;

/** Amplitude maximale acceptée en saisie horaire. */
export const MAX_HOURLY_MINUTES = 12 * 60;

export function buildDays(
  month: ISOMonth,
  schedule: Schedule,
  holidays: Holidays,
  leaves: readonly DayLeave[],
  dayMinutes: number,
): CraDay[] {
  const byDate = Map.groupBy(leaves, (l) => l.portion.date);
  return daysOfMonth(month).map((date) => {
    const dayLeaves = byDate.get(date) ?? [];
    const amount = dayLeaves.reduce((s, l) => s + l.portion.amount, 0);
    return {
      date,
      weekend: isWeekend(date),
      holiday: holidays.get(date) ?? null,
      expected: Math.round(expectedOn(date, schedule, holidays) * dayMinutes),
      leaveMinutes: Math.round(Math.min(1, amount) * dayMinutes),
      leaves: dayLeaves,
    };
  });
}

export const getMinutes = (e: Entries, key: LineKey, date: ISODate): number => e[key]?.[date] ?? 0;

export function setMinutes(e: Entries, key: LineKey, date: ISODate, minutes: number): Entries {
  const row = { ...e[key] };
  if (minutes > 0) row[date] = minutes;
  else delete row[date];
  return { ...e, [key]: row };
}

export const workedOn = (e: Entries, date: ISODate): number =>
  Object.values(e).reduce((s, row) => s + (row[date] ?? 0), 0);

/** Jour sur lequel le travail est exceptionnel : un commentaire est exigé. */
export const isExceptional = (day: CraDay): boolean => day.weekend || day.holiday !== null;

/** Un congé qui couvre tout le temps prévu ferme le jour, même une demi-journée de temps partiel. */
export const dayCapacity = (day: CraDay, unit: EntryUnit, dayMinutes: number): number =>
  day.leaveMinutes > 0 && day.leaveMinutes >= day.expected
    ? 0
    : Math.max(0, (unit === "hour" ? MAX_HOURLY_MINUTES : dayMinutes) - day.leaveMinutes);

export function isLineOpen(line: CraLine, date: ISODate): boolean {
  if (!line.editable) return false;
  const { from, to } = line.editable;
  return (!from || date >= from) && (!to || date <= to);
}

/** Place encore libre pour cette ligne ce jour-là. */
export function roomFor(
  e: Entries,
  line: CraLine,
  day: CraDay,
  unit: EntryUnit,
  dayMinutes: number,
): number {
  if (!isLineOpen(line, day.date)) return 0;
  const others = workedOn(e, day.date) - getMinutes(e, line.key, day.date);
  return Math.max(0, dayCapacity(day, unit, dayMinutes) - others);
}

/** Un jour ordinaire déjà rempli ailleurs peut passer d'un geste sur cette ligne. */
export const canMove = (e: Entries, line: CraLine, day: CraDay, unit: EntryUnit): boolean =>
  unit === "day" && !isExceptional(day) && isLineOpen(line, day.date) && workedOn(e, day.date) > 0;

export function moveTo(e: Entries, line: CraLine, day: CraDay): Entries {
  const total = workedOn(e, day.date);
  let next = e;
  for (const key of Object.keys(e)) next = setMinutes(next, key, day.date, 0);
  return setMinutes(next, line.key, day.date, total);
}

/** Clic sur une case : vide → journée → demi-journée → vide, selon la place libre. */
export function nextValue(current: number, room: number, dayMinutes: number): number {
  const half = dayMinutes / 2;
  const steps = [dayMinutes, half].filter((v) => v <= room);
  if (steps.length === 0) return 0;
  if (current === 0) return steps[0]!;
  return steps.find((v) => v < current) ?? 0;
}

/** Remplit ce qui manque, sur les jours attendus seulement, sans toucher à l'existant. */
export function fill(
  e: Entries,
  line: CraLine,
  days: readonly CraDay[],
  dates?: ReadonlySet<ISODate>,
): Entries {
  let next = e;
  for (const day of days) {
    if (dates && !dates.has(day.date)) continue;
    if (!isLineOpen(line, day.date)) continue;
    const missing = day.expected - day.leaveMinutes - workedOn(next, day.date);
    if (missing <= 0) continue;
    next = setMinutes(next, line.key, day.date, getMinutes(next, line.key, day.date) + missing);
  }
  return next;
}

/**
 * Recopie le mois précédent en s'alignant sur le rang du jour de semaine
 * (2e mardi → 2e mardi ; un 5e mardi reprend le 4e s'il n'existait pas).
 */
export function copyMonth(
  previous: Entries,
  previousMonth: ISOMonth,
  lines: readonly CraLine[],
  days: readonly CraDay[],
  dayMinutes: number,
): Entries {
  const rank = (d: ISODate) => Math.floor((Number(d.slice(8)) - 1) / 7);
  const source = new Map(daysOfMonth(previousMonth).map((d) => [`${weekday(d)}:${rank(d)}`, d]));
  const worked = new Set(Object.values(previous).flatMap((row) => Object.keys(row)));
  let next: Entries = {};
  for (const day of days) {
    let room = Math.min(day.expected, dayMinutes) - day.leaveMinutes;
    if (room <= 0) continue;
    let from: ISODate | undefined;
    // Si le jour source était férié ou en congé, on remonte au même jour d'une autre semaine.
    const r0 = rank(day.date);
    for (const r of [r0, r0 - 1, r0 + 1, r0 - 2, r0 + 2, r0 - 3, r0 + 3, r0 - 4]) {
      const d = source.get(`${weekday(day.date)}:${r}`);
      if (d && worked.has(d)) {
        from = d;
        break;
      }
    }
    if (!from) continue;
    for (const line of lines) {
      if (!isLineOpen(line, day.date)) continue;
      const value = Math.min(getMinutes(previous, line.key, from), room);
      if (value <= 0) continue;
      next = setMinutes(next, line.key, day.date, value);
      room -= value;
    }
  }
  return next;
}

export interface Draft {
  entries: Entries;
  notes: DayNotes;
  comment: string;
}

/**
 * Réunit une saisie non enregistrée et une version plus récente du serveur.
 * Seul ce que l'utilisateur a changé depuis `base` l'emporte, dans la place laissée par les congés.
 */
export function mergeDraft(base: Draft, local: Draft, server: Draft, days: readonly CraDay[], unit: EntryUnit, dayMinutes: number): Draft {
  let entries = server.entries;
  const keys = new Set([...Object.keys(base.entries), ...Object.keys(local.entries)]);
  for (const day of days) {
    let candidate = entries;
    for (const key of keys) {
      const mine = getMinutes(local.entries, key, day.date);
      if (mine !== getMinutes(base.entries, key, day.date)) candidate = setMinutes(candidate, key, day.date, mine);
    }
    if (workedOn(candidate, day.date) <= dayCapacity(day, unit, dayMinutes)) entries = candidate;
  }
  const notes = { ...server.notes };
  for (const date of new Set([...Object.keys(base.notes), ...Object.keys(local.notes)])) {
    if (local.notes[date] === base.notes[date]) continue;
    if (local.notes[date]) notes[date] = local.notes[date];
    else delete notes[date];
  }
  return { entries, notes, comment: local.comment === base.comment ? server.comment : local.comment };
}

export interface CraTotals {
  /** Tout est exprimé en jours. */
  expected: number;
  worked: number;
  billable: number;
  internal: number;
  absent: number;
  covered: number;
  byLine: Record<LineKey, number>;
  /** Base de facturation : toutes les missions d'un client réunies. */
  byClient: { id: string; name: string; days: number }[];
  missing: ISODate[];
  /** Jours exceptionnels travaillés sans commentaire. */
  unexplained: ISODate[];
}

export function computeTotals(
  entries: Entries,
  lines: readonly CraLine[],
  days: readonly CraDay[],
  notes: DayNotes,
  dayMinutes: number,
): CraTotals {
  const byLine: Record<LineKey, number> = {};
  const clients = new Map<string, { id: string; name: string; minutes: number }>();
  let billable = 0;
  let internal = 0;
  for (const line of lines) {
    const sum = Object.values(entries[line.key] ?? {}).reduce((s, v) => s + v, 0);
    byLine[line.key] = sum / dayMinutes;
    if (line.clientId && sum) {
      const c = clients.get(line.clientId) ?? { id: line.clientId, name: line.context, minutes: 0 };
      clients.set(line.clientId, { ...c, minutes: c.minutes + sum });
    }
    if (line.billable) billable += sum;
    else internal += sum;
  }
  let expected = 0;
  let absent = 0;
  let covered = 0;
  const missing: ISODate[] = [];
  const unexplained: ISODate[] = [];
  for (const day of days) {
    const worked = workedOn(entries, day.date);
    expected += day.expected;
    absent += day.leaveMinutes;
    covered += Math.min(day.expected, day.leaveMinutes + worked);
    if (day.leaveMinutes + worked < day.expected) missing.push(day.date);
    if (worked > 0 && isExceptional(day) && !notes[day.date]?.trim()) unexplained.push(day.date);
  }
  return {
    expected: expected / dayMinutes,
    worked: (billable + internal) / dayMinutes,
    billable: billable / dayMinutes,
    internal: internal / dayMinutes,
    absent: absent / dayMinutes,
    covered: covered / dayMinutes,
    byClient: [...clients.values()].map(({ minutes, ...c }) => ({ ...c, days: minutes / dayMinutes })),
    byLine,
    missing,
    unexplained,
  };
}

/** Contrôle fait par le serveur avant d'écrire : renvoie la première anomalie. */
export function validateEntries(
  entries: Entries,
  previous: Entries,
  lines: readonly CraLine[],
  days: readonly CraDay[],
  unit: EntryUnit,
  dayMinutes: number,
): string | null {
  const byKey = new Map(lines.map((l) => [l.key, l]));
  const byDate = new Map(days.map((d) => [d.date, d]));
  for (const [key, row] of Object.entries(entries)) {
    const line = byKey.get(key);
    for (const [date, minutes] of Object.entries(row)) {
      const day = byDate.get(date);
      if (!day) return "Une date saisie est en dehors du mois.";
      if (!line) return "Vous n’êtes pas affecté à l’une des missions saisies.";
      if (!Number.isInteger(minutes) || minutes <= 0) return "Une durée saisie est invalide.";
      const before = getMinutes(previous, key, date);
      // Une valeur déjà en base reste acceptée : une mission échue garde son historique.
      if (minutes > before && !isLineOpen(line, date))
        return `${line.label} n’est pas ouverte à la saisie le ${formatDateShort(date)}`;
      if (unit === "day" && minutes !== before && minutes !== dayMinutes && minutes !== dayMinutes / 2)
        return "La saisie se fait par journée ou demi-journée.";
    }
  }
  for (const day of days) {
    const worked = workedOn(entries, day.date);
    if (worked > 0 && worked > dayCapacity(day, unit, dayMinutes))
      return `Trop de temps saisi le ${formatDateShort(day.date)}`;
  }
  return null;
}

export const LINE_STATUS: Record<CraStatus, string> = {
  draft: "Brouillon",
  submitted: "À valider",
  approved: "Validé",
  rejected: "À corriger",
};
