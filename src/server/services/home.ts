import { addDays, addMonths, firstDay, formatDate, makeDate, monthOf, today, yearOf, type ISODate, type ISOMonth } from "@/domain/dates";
import { listOwnSheets, listSheets } from "./cra";
import { getHolidays } from "./settings";

/** Date limite de soumission : le jour choisi par l'entreprise, le mois suivant. */
export function deadlineOf(month: ISOMonth, day: number): ISODate {
  const [y, m] = addMonths(month, 1).split("-").map(Number);
  return makeDate(y!, m!, day);
}

/** Mois que l'administrateur est en train de collecter : le précédent, tant qu'il n'est pas entièrement validé. */
export async function collectedMonth(): Promise<ISOMonth> {
  const now = monthOf(today());
  const last = addMonths(now, -1);
  const rows = await listSheets({ month: last });
  return rows.some((r) => r.id) && rows.some((r) => r.status !== "approved") ? last : now;
}

/**
 * Le CRA qui attend le salarié : un mois passé à corriger ou à terminer d'abord,
 * sinon le mois en cours. Un compte tout neuf n'est pas relancé sur les mois d'avant.
 */
export async function monthToFill(user: { id: string; hireDate: ISODate | null; createdAt: Date }): Promise<ISOMonth> {
  const now = monthOf(today());
  const sheets = await listOwnSheets(user.id);
  const open = sheets.filter((s) => s.month < now && (s.status === "draft" || s.status === "rejected")).at(-1);
  if (open) return open.month;
  const last = addMonths(now, -1);
  const known = user.createdAt.toISOString().slice(0, 7) <= last && (!user.hireDate || monthOf(user.hireDate) <= last);
  return known && !sheets.some((s) => s.month === last) ? last : now;
}

/** Premier mois consultable : l'entrée, ou le premier CRA connu. */
export const firstMonth = (hireDate: ISODate | null, sheets: { month: ISOMonth }[]): ISOMonth | null =>
  hireDate ? monthOf(hireDate) : (sheets.at(-1)?.month ?? null);

/** Jours fériés utiles aux sélecteurs de dates. */
export async function holidayRecord(): Promise<Record<ISODate, string>> {
  const year = yearOf(today());
  return Object.fromEntries(await getHolidays(`${year - 1}-01-01`, `${year + 1}-12-31`));
}

export function dueText(month: ISOMonth, day: number): { late: boolean; text: string } {
  const due = deadlineOf(month, day);
  const now = today();
  if (now > due) return { late: true, text: `Attendu le ${formatDate(due)}` };
  if (now === due) return { late: false, text: "À envoyer aujourd’hui" };
  if (addDays(now, 1) === due) return { late: false, text: "À envoyer demain au plus tard" };
  return { late: false, text: now < firstDay(month) ? `À envoyer à partir du ${formatDate(firstDay(month))}` : `À envoyer au plus tard le ${formatDate(due)}` };
}
