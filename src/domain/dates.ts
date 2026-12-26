/**
 * Dates civiles au format « AAAA-MM-JJ ». Aucun fuseau horaire n'entre en jeu :
 * un jour de CRA est un jour de calendrier, pas un instant.
 */
export type ISODate = string;
/** Mois au format « AAAA-MM ». */
export type ISOMonth = string;

const DAY_MS = 86_400_000;

export const isISODate = (v: unknown): v is ISODate =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
  fromUTC(toUTC(v)) === v;

export const isISOMonth = (v: unknown): v is ISOMonth =>
  typeof v === "string" && /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(v);

function toUTC(date: ISODate): number {
  return Date.parse(`${date}T00:00:00Z`);
}
function fromUTC(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

export const makeDate = (y: number, m: number, d: number): ISODate =>
  fromUTC(Date.UTC(y, m - 1, d));

export const addDays = (date: ISODate, n: number): ISODate =>
  fromUTC(toUTC(date) + n * DAY_MS);

export const diffDays = (a: ISODate, b: ISODate): number =>
  Math.round((toUTC(b) - toUTC(a)) / DAY_MS);

/** 0 = lundi … 6 = dimanche. */
export const weekday = (date: ISODate): number =>
  (new Date(toUTC(date)).getUTCDay() + 6) % 7;

export const isWeekend = (date: ISODate): boolean => weekday(date) >= 5;

export const monthOf = (date: ISODate): ISOMonth => date.slice(0, 7);
/** Même jour, n années plus tard ; le 29 février devient le 28. */
export const addYears = (date: ISODate, n: number): ISODate =>
  `${String(Number(date.slice(0, 4)) + n).padStart(4, "0")}${date.slice(4) === "-02-29" ? "-02-28" : date.slice(4)}`;
export const yearOf = (date: ISODate): number => Number(date.slice(0, 4));
export const dayOfMonth = (date: ISODate): number => Number(date.slice(8, 10));

export const firstDay = (month: ISOMonth): ISODate => `${month}-01`;
export const lastDay = (month: ISOMonth): ISODate =>
  addDays(firstDay(addMonths(month, 1)), -1);

export function addMonths(month: ISOMonth, n: number): ISOMonth {
  const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  const y = Math.floor(total / 12);
  return `${y}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function eachDay(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

export const daysOfMonth = (month: ISOMonth): ISODate[] =>
  eachDay(firstDay(month), lastDay(month));

export function eachMonth(start: ISODate, end: ISODate): ISOMonth[] {
  const out: ISOMonth[] = [];
  for (let m = monthOf(start); m <= monthOf(end); m = addMonths(m, 1)) out.push(m);
  return out;
}

export const startOfWeek = (date: ISODate): ISODate => addDays(date, -weekday(date));

/** Date du jour à Paris, quel que soit le fuseau du serveur. */
export const today = (): ISODate =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

export const WEEKDAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
export const WEEKDAYS_SHORT = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
export const WEEKDAYS_LETTER = ["L", "M", "M", "J", "V", "S", "D"];
const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

export const MONTHS_SHORT = [
  "janv.", "févr.", "mars", "avr.", "mai", "juin",
  "juil.", "août", "sept.", "oct.", "nov.", "déc.",
];

const ordinal = (d: number) => (d === 1 ? "1er" : String(d));

/** « décembre 2026 » */
export const formatMonth = (month: ISOMonth): string =>
  `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
/** « de novembre 2026 », « d’avril 2027 ». */
export const ofMonth = (month: ISOMonth): string =>
  (/^[aeiou]/.test(formatMonth(month)) ? "d’" : "de ") + formatMonth(month);
export const formatMonthTitle = (month: ISOMonth): string => capitalize(formatMonth(month));
export const monthName = (month: ISOMonth): string => MONTHS[Number(month.slice(5, 7)) - 1]!;

/** « 19 décembre 2026 » */
export const formatDate = (date: ISODate): string =>
  `${ordinal(dayOfMonth(date))} ${formatMonth(monthOf(date))}`;

/** « sam. 19 déc. » */
export const formatDateShort = (date: ISODate): string =>
  `${WEEKDAYS_SHORT[weekday(date)]}. ${ordinal(dayOfMonth(date))} ${MONTHS_SHORT[Number(date.slice(5, 7)) - 1]}`;

/** « samedi 19 décembre » */
export const formatDateLong = (date: ISODate): string =>
  `${WEEKDAYS[weekday(date)]} ${ordinal(dayOfMonth(date))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;

/** « du 21 au 24 décembre 2026 », « le 21 décembre 2026 » */
export function formatRange(start: ISODate, end: ISODate): string {
  if (start === end) return `le ${formatDate(start)}`;
  if (monthOf(start) === monthOf(end))
    return `du ${ordinal(dayOfMonth(start))} au ${formatDate(end)}`;
  if (yearOf(start) === yearOf(end))
    return `du ${ordinal(dayOfMonth(start))} ${monthName(monthOf(start))} au ${formatDate(end)}`;
  return `du ${formatDate(start)} au ${formatDate(end)}`;
}

export const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** « 1,5 » : au plus deux décimales, virgule française. */
export const formatNumber = (n: number): string =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(Math.round(n * 100) / 100).replace("-", "\u2212");

/** Instant affiché à l'heure de Paris : « 2 décembre 2026 à 14:05 ». */
export const formatDateTime = (iso: string): string =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date(iso));

export const formatDays = (n: number): string =>
  `${formatNumber(n)} jour${Math.abs(n) >= 2 ? "s" : ""}`;

/** Numéro de semaine ISO 8601 : la semaine 1 contient le premier jeudi de l'année. */
export function isoWeek(date: ISODate): number {
  const thursday = addDays(startOfWeek(date), 3);
  return Math.floor(diffDays(`${yearOf(thursday)}-01-01`, thursday) / 7) + 1;
}
