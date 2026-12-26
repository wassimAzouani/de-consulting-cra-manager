import { and, asc, count, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { formatDate, monthOf, yearOf, type ISODate } from "@/domain/dates";
import { buildHolidays, legalHolidays, type Holidays } from "@/domain/holidays";
import { audit, diff, type Actor } from "../audit";
import { db, type Db } from "../db";
import { company, cra, file, holidayOverride, leaveRequest, leaveType } from "../db/schema";
import { UserError } from "../errors";
import { storeFile } from "./files";
import { recountLeaves, sendBack } from "./leave-days";

export async function getCompany(d: Db = db) {
  const [row] = await d.select().from(company).where(eq(company.id, 1));
  if (!row) throw new Error("Paramètres absents : lancez la migration.");
  return row;
}

/** L'adresse change avec le fichier : un logo remplacé apparaît aussitôt, malgré le cache. */
export const logoUrl = (c: { logoFileId: string | null }) => (c.logoFileId ? `/api/logo?v=${c.logoFileId.slice(0, 8)}` : null);

export interface CompanyInput {
  name: string;
  address: string;
  siren: string;
  vatNumber: string;
  legalMentions: string;
  craDeadlineDay: number;
  dayMinutes: number;
  retentionYears: number;
}

export async function updateCompany(actor: Actor, input: CompanyInput) {
  await db.transaction(async (tx) => {
    const before = await getCompany(tx);
    await tx.update(company).set(input).where(eq(company.id, 1));
    const change = diff(before, input);
    if (change) await audit(tx, actor, "entreprise.modifiee", "company", "1", change);
  });
}

export async function updateLogo(actor: Actor, upload: File | null) {
  await db.transaction(async (tx) => {
    const before = await getCompany(tx);
    const stored = upload ? await storeFile(tx, upload, "logo", null) : null;
    await tx.update(company).set({ logoFileId: stored?.id ?? null }).where(eq(company.id, 1));
    if (before.logoFileId) await tx.delete(file).where(eq(file.id, before.logoFileId));
    await audit(tx, actor, "logo.modifie", "company", "1");
  });
}

/* ---------- Jours fériés ---------- */

const overridesBetween = (from: number, to: number, d: Db) =>
  d
    .select()
    .from(holidayOverride)
    .where(and(gte(holidayOverride.date, `${from}-01-01`), lte(holidayOverride.date, `${to}-12-31`)));

export async function getHolidays(from: ISODate, to: ISODate, d: Db = db): Promise<Holidays> {
  return buildHolidays(yearOf(from), yearOf(to), await overridesBetween(yearOf(from), yearOf(to), d));
}

export interface HolidayRow {
  date: ISODate;
  label: string;
  legal: boolean;
  /** Vrai si le jour est chômé. */
  off: boolean;
}

export async function listHolidays(year: number): Promise<HolidayRow[]> {
  const legal = legalHolidays(year);
  const overrides = await overridesBetween(year, year, db);
  const worked = new Set(overrides.filter((o) => o.label === null).map((o) => o.date));
  return [
    ...[...legal].map(([date, label]) => ({ date, label, legal: true, off: !worked.has(date) })),
    ...overrides
      .filter((o) => o.label !== null && !legal.has(o.date))
      .map((o) => ({ date: o.date, label: o.label!, legal: false, off: true })),
  ].sort((a, b) => a.date.localeCompare(b.date));
}

/** Change un jour férié, puis recompte les congés qui le traversent. */
async function changeHoliday(actor: Actor, date: ISODate, action: string, apply: (tx: Db) => Promise<unknown>) {
  await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ n: count() })
      .from(cra)
      .where(and(eq(cra.month, monthOf(date)), eq(cra.status, "approved")));
    if (locked!.n > 0)
      throw new UserError(
        `Des CRA sont déjà validés sur ce mois (${locked!.n}). Déverrouillez-les avant de modifier le ${formatDate(date)}.`,
      );
    await apply(tx);
    await sendBack(
      tx, actor, eq(cra.month, monthOf(date)),
      `Le ${formatDate(date)} a changé dans les jours fériés après l’envoi. Vérifiez ce mois, puis soumettez à nouveau.`,
    );
    await recountLeaves(tx, date, date);
    await audit(tx, actor, action, "holiday", date);
  });
}

export async function setLegalHoliday(actor: Actor, date: ISODate, off: boolean) {
  if (!legalHolidays(yearOf(date)).has(date)) throw new UserError("Cette date n’est pas un jour férié légal.");
  await changeHoliday(actor, date, off ? "ferie.retabli" : "ferie.travaille", async (tx) => {
    await tx.delete(holidayOverride).where(eq(holidayOverride.date, date));
    if (!off) await tx.insert(holidayOverride).values({ date, label: null });
  });
}

export async function addHoliday(actor: Actor, date: ISODate, label: string) {
  if (legalHolidays(yearOf(date)).has(date)) throw new UserError("Ce jour est déjà férié.", "date");
  await changeHoliday(actor, date, "ferie.ajoute", (tx) =>
    tx
      .insert(holidayOverride)
      .values({ date, label })
      .onConflictDoUpdate({ target: holidayOverride.date, set: { label } }),
  );
}

export const removeHoliday = (actor: Actor, date: ISODate) =>
  changeHoliday(actor, date, "ferie.retire", (tx) => tx.delete(holidayOverride).where(eq(holidayOverride.date, date)));

/* ---------- Types d'absence ---------- */

export const listLeaveTypes = (onlyActive = false) =>
  db
    .select()
    .from(leaveType)
    .where(onlyActive ? eq(leaveType.active, true) : undefined)
    .orderBy(asc(leaveType.position), asc(leaveType.label));
export type LeaveTypeRow = Awaited<ReturnType<typeof listLeaveTypes>>[number];

export interface LeaveTypeInput {
  label: string;
  code: string;
  countMode: "scheduled" | "ouvres";
  isAbsence: boolean;
  tracksBalance: boolean;
  active: boolean;
}

export async function saveLeaveType(actor: Actor, id: string | null, input: LeaveTypeInput) {
  await db.transaction(async (tx) => {
    const [same] = await tx
      .select({ id: leaveType.id })
      .from(leaveType)
      .where(and(eq(leaveType.label, input.label), id ? ne(leaveType.id, id) : undefined));
    if (same) throw new UserError("Un type porte déjà ce nom.", "label");
    if (!id) {
      const [total] = await tx.select({ n: count() }).from(leaveType);
      const [row] = await tx.insert(leaveType).values({ ...input, position: total!.n + 1 }).returning();
      await audit(tx, actor, "type_absence.cree", "leave_type", row!.id, { after: input });
      return;
    }
    const [before] = await tx.select().from(leaveType).where(eq(leaveType.id, id));
    if (!before) throw new UserError("Ce type n’existe plus.");
    if (before.isAbsence !== input.isAbsence || before.countMode !== input.countMode) {
      const [used] = await tx
        .select({ n: count() })
        .from(leaveRequest)
        .where(and(eq(leaveRequest.typeId, id), inArray(leaveRequest.status, ["pending", "approved"])));
      if (used!.n > 0)
        throw new UserError(
          "Des demandes utilisent ce type : son effet sur le CRA et son décompte ne peuvent plus changer. Créez un nouveau type.",
        );
    }
    await tx.update(leaveType).set(input).where(eq(leaveType.id, id));
    const change = diff(before, input);
    if (change) await audit(tx, actor, "type_absence.modifie", "leave_type", id, change);
  });
}
