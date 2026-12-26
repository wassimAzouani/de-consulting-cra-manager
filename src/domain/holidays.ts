import { addDays, makeDate, type ISODate } from "./dates";

export type Holidays = ReadonlyMap<ISODate, string>;
export interface HolidayOverride {
  date: ISODate;
  /** Libellé du jour ajouté ; null quand le jour légal est retiré (donc travaillé). */
  label: string | null;
}

/** Dimanche de Pâques, calendrier grégorien (algorithme de Meeus). */
export function easter(year: number): ISODate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return makeDate(year, month, day);
}

/** Les 11 jours fériés légaux (Code du travail, L3133-1). */
export function legalHolidays(year: number): Map<ISODate, string> {
  const e = easter(year);
  return new Map<ISODate, string>([
    [makeDate(year, 1, 1), "Jour de l’an"],
    [addDays(e, 1), "Lundi de Pâques"],
    [makeDate(year, 5, 1), "Fête du Travail"],
    [makeDate(year, 5, 8), "Victoire 1945"],
    [addDays(e, 39), "Ascension"],
    [addDays(e, 50), "Lundi de Pentecôte"],
    [makeDate(year, 7, 14), "Fête nationale"],
    [makeDate(year, 8, 15), "Assomption"],
    [makeDate(year, 11, 1), "Toussaint"],
    [makeDate(year, 11, 11), "Armistice 1918"],
    [makeDate(year, 12, 25), "Noël"],
  ]);
}

export function buildHolidays(
  fromYear: number,
  toYear: number,
  overrides: readonly HolidayOverride[] = [],
): Map<ISODate, string> {
  const out = new Map<ISODate, string>();
  for (let y = fromYear; y <= toYear; y++)
    for (const [d, label] of legalHolidays(y)) out.set(d, label);
  for (const o of overrides) {
    const y = Number(o.date.slice(0, 4));
    if (y < fromYear || y > toYear) continue;
    if (o.label === null) out.delete(o.date);
    else out.set(o.date, o.label);
  }
  return out;
}
