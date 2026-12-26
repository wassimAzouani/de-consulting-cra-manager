import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import {
  buildDays, computeTotals, internalKey, INTERNAL_ACTIVITIES, missionKey, validateEntries,
  type CraDay, type CraLine, type CraStatus, type DayLeave, type DayNotes, type Entries, type EntryUnit,
  type InternalActivity,
} from "@/domain/cra";
import {
  addMonths, firstDay, formatDate, formatMonth, isISOMonth, lastDay, monthOf, today, type ISOMonth,
} from "@/domain/dates";
import { leavePortions } from "@/domain/leave";
import { audit, isAdmin, type Actor } from "../audit";
import { db, type Db } from "../db";
import {
  client, cra, craDayNote, craEntry, file, leaveRequest, leaveType, mission, missionAssignment, user,
} from "../db/schema";
import { UserError } from "../errors";
import { storeBuffer } from "./files";
import { CLEAR_SIGNATURE, lockUser } from "./leave-days";
import { getCompany, getHolidays } from "./settings";

export interface CraSheet {
  id: string | null;
  userId: string;
  userName: string;
  jobTitle: string | null;
  month: ISOMonth;
  status: CraStatus;
  version: number;
  unit: EntryUnit;
  dayMinutes: number;
  comment: string;
  lines: CraLine[];
  days: CraDay[];
  entries: Entries;
  notes: DayNotes;
  rejectReason: string | null;
  signedName: string | null;
  signedAt: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
}

async function approvedLeaves(d: Db, userId: string, month: ISOMonth, schedule: number[]): Promise<DayLeave[]> {
  const holidays = await getHolidays(firstDay(month), lastDay(month), d);
  const rows = await d
    .select({ leave: leaveRequest, label: leaveType.label })
    .from(leaveRequest)
    .innerJoin(leaveType, eq(leaveType.id, leaveRequest.typeId))
    .where(
      and(
        eq(leaveRequest.userId, userId),
        eq(leaveRequest.status, "approved"),
        eq(leaveType.isAbsence, true),
        lte(leaveRequest.startDate, lastDay(month)),
        gte(leaveRequest.endDate, firstDay(month)),
      ),
    );
  return rows.flatMap(({ leave, label }) =>
    leavePortions(leave, schedule, holidays)
      .filter((p) => monthOf(p.date) === month)
      .map((portion) => ({ label, portion })),
  );
}

async function loadEntries(d: Db, craId: string): Promise<Entries> {
  const rows = await d.select().from(craEntry).where(eq(craEntry.craId, craId));
  const entries: Entries = {};
  for (const r of rows) {
    const key = r.missionId ? missionKey(r.missionId) : internalKey(r.internal!);
    (entries[key] ??= {})[r.date] = r.minutes;
  }
  return entries;
}

/** Missions ouvertes ce mois-ci pour ce salarié, plus celles qui portent déjà du temps. */
async function loadLines(d: Db, userId: string, month: ISOMonth, entries: Entries): Promise<CraLine[]> {
  const used = Object.keys(entries).filter((k) => k.startsWith("m:")).map((k) => k.slice(2));
  const rows = await d
    .select({
      id: mission.id,
      name: mission.name,
      startDate: mission.startDate,
      endDate: mission.endDate,
      missionArchived: mission.archivedAt,
      clientArchived: client.archivedAt,
      clientId: client.id,
      clientName: client.name,
      assignedTo: missionAssignment.userId,
    })
    .from(mission)
    .innerJoin(client, eq(client.id, mission.clientId))
    .leftJoin(missionAssignment, and(eq(missionAssignment.missionId, mission.id), eq(missionAssignment.userId, userId)))
    .where(
      or(
        used.length ? inArray(mission.id, used) : undefined,
        and(
          isNotNull(missionAssignment.userId),
          isNull(mission.archivedAt),
          isNull(client.archivedAt),
          or(isNull(mission.startDate), lte(mission.startDate, lastDay(month))),
          or(isNull(mission.endDate), gte(mission.endDate, firstDay(month))),
        ),
      ),
    )
    .orderBy(asc(client.name), asc(mission.name));
  return [
    ...rows.map((m) => ({
      key: missionKey(m.id),
      label: m.name,
      context: m.clientName,
      billable: true,
      clientId: m.clientId,
      editable: m.assignedTo && !m.missionArchived && !m.clientArchived ? { from: m.startDate, to: m.endDate } : null,
    })),
    ...(Object.keys(INTERNAL_ACTIVITIES) as InternalActivity[]).map((a) => ({
      key: internalKey(a),
      label: INTERNAL_ACTIVITIES[a],
      context: "Non facturable",
      billable: false,
      editable: { from: null, to: null },
    })),
  ];
}

const canSee = (actor: Actor, userId: string) => isAdmin(actor) || actor.id === userId;

/** Feuille d'un salarié pour un mois. Rien n'est créé en base tant que rien n'est saisi. */
export async function getSheet(actor: Actor, userId: string, month: ISOMonth, d: Db = db): Promise<CraSheet | null> {
  if (!canSee(actor, userId) || !isISOMonth(month)) return null;
  const [u] = await d.select().from(user).where(eq(user.id, userId));
  if (!u) return null;
  const [row] = await d.select().from(cra).where(and(eq(cra.userId, userId), eq(cra.month, month)));
  const schedule = row?.schedule ?? u.schedule;
  const dayMinutes = row?.dayMinutes ?? (await getCompany(d)).dayMinutes;
  const entries = row ? await loadEntries(d, row.id) : {};
  const holidays = await getHolidays(firstDay(month), lastDay(month), d);
  const leaves = await approvedLeaves(d, userId, month, schedule);
  const notes = row ? await d.select().from(craDayNote).where(eq(craDayNote.craId, row.id)) : [];
  const [approver] = row?.approvedBy
    ? await d.select({ name: user.name }).from(user).where(eq(user.id, row.approvedBy))
    : [];
  return {
    id: row?.id ?? null,
    userId,
    userName: u.name,
    jobTitle: u.jobTitle,
    month,
    status: row?.status ?? "draft",
    version: row?.version ?? 0,
    unit: u.entryUnit,
    dayMinutes,
    comment: row?.comment ?? "",
    lines: await loadLines(d, userId, month, entries),
    days: buildDays(month, schedule, holidays, leaves, dayMinutes),
    entries,
    notes: Object.fromEntries(notes.map((n) => [n.date, n.text])),
    rejectReason: row?.status === "rejected" ? row.rejectReason : null,
    signedName: row?.signedName ?? null,
    signedAt: row?.signedAt?.toISOString() ?? null,
    submittedAt: row?.submittedAt?.toISOString() ?? null,
    approvedAt: row?.approvedAt?.toISOString() ?? null,
    approvedByName: approver?.name ?? null,
  };
}

export async function getSheetById(actor: Actor, id: string): Promise<CraSheet | null> {
  const [row] = await db.select({ userId: cra.userId, month: cra.month }).from(cra).where(eq(cra.id, id));
  return row ? getSheet(actor, row.userId, row.month) : null;
}

export const sheetTotals = (s: CraSheet) => computeTotals(s.entries, s.lines, s.days, s.notes, s.dayMinutes);

/** Temps du mois précédent, pour la copie. */
export async function getPreviousEntries(actor: Actor, userId: string, month: ISOMonth): Promise<Entries | null> {
  if (!canSee(actor, userId)) return null;
  const [row] = await db
    .select({ id: cra.id, dayMinutes: cra.dayMinutes })
    .from(cra)
    .where(and(eq(cra.userId, userId), eq(cra.month, addMonths(month, -1))));
  if (!row) return null;
  const entries = await loadEntries(db, row.id);
  return Object.values(entries).some((r) => Object.keys(r).length) ? entries : null;
}

export interface SavePayload {
  version: number;
  entries: Entries;
  notes: DayNotes;
  comment: string;
}

/** Dernier mois ouvert à la saisie : le mois prochain, pour prendre de l'avance. */
export const lastOpenMonth = () => addMonths(monthOf(today()), 1);

/** Enregistre la feuille entière. La version évite qu'un onglet en écrase un autre. */
export async function saveSheet(
  actor: Actor,
  userId: string,
  month: ISOMonth,
  payload: SavePayload,
): Promise<{ id: string; version: number }> {
  if (!canSee(actor, userId)) throw new UserError("Ce CRA n’existe pas.");
  if (!isISOMonth(month)) throw new UserError("Mois invalide.");
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const sheet = await getSheet(actor, userId, month, tx);
    const [u] = await tx.select().from(user).where(eq(user.id, userId));
    if (!sheet || !u) throw new UserError("Ce CRA n’existe pas.");
    if (month > lastOpenMonth()) throw new UserError("Ce mois n’est pas encore ouvert à la saisie.");
    if (u.hireDate && month < monthOf(u.hireDate)) throw new UserError("Ce mois précède la date d’entrée.");
    if (sheet.status === "approved") throw new UserError("Ce CRA est validé et verrouillé.");
    if (sheet.status === "submitted" && !isAdmin(actor))
      throw new UserError("Ce CRA est en cours de validation. Reprenez-le pour le modifier.");
    if (sheet.version !== payload.version)
      throw new UserError("Ce CRA a été modifié ailleurs. Rechargez la page pour repartir de la dernière version.", "version");

    const problem = validateEntries(payload.entries, sheet.entries, sheet.lines, sheet.days, sheet.unit, sheet.dayMinutes);
    if (problem) throw new UserError(problem);
    const monthDays = new Set(sheet.days.map((d) => d.date));
    const notes = Object.entries(payload.notes).filter(([d, t]) => monthDays.has(d) && t.trim());

    const version = sheet.version + 1;
    // Le contenu signé change : la signature ne vaut plus.
    const unsigned = sheet.signedAt ? CLEAR_SIGNATURE : {};
    let id = sheet.id;
    if (id) {
      await tx
        .update(cra)
        .set({ comment: payload.comment, version, updatedAt: new Date(), ...unsigned })
        .where(eq(cra.id, id));
      await tx.delete(craEntry).where(eq(craEntry.craId, id));
      await tx.delete(craDayNote).where(eq(craDayNote.craId, id));
    } else {
      const [row] = await tx
        .insert(cra)
        .values({ userId, month, comment: payload.comment, schedule: u.schedule, dayMinutes: sheet.dayMinutes, version })
        .returning({ id: cra.id });
      id = row!.id;
    }
    const craId = id;
    const values = Object.entries(payload.entries).flatMap(([key, row]) =>
      Object.entries(row).map(([date, minutes]) => ({
        craId,
        date,
        minutes,
        missionId: key.startsWith("m:") ? key.slice(2) : null,
        internal: key.startsWith("i:") ? (key.slice(2) as InternalActivity) : null,
      })),
    );
    if (values.length) await tx.insert(craEntry).values(values);
    if (notes.length) await tx.insert(craDayNote).values(notes.map(([date, text]) => ({ craId, date, text: text.trim() })));
    // Le salarié travaille son brouillon librement ; toute intervention d'un tiers est tracée.
    if (actor.id !== userId)
      await audit(tx, actor, sheet.id ? "cra.modifie" : "cra.cree", "cra", id, {
        before: { entries: sheet.entries, notes: sheet.notes, comment: sheet.comment },
        after: { entries: payload.entries, notes: payload.notes, comment: payload.comment },
      });
    return { id, version };
  });
}

/** Empreinte du contenu signé. */
function fingerprint(s: CraSheet): string {
  const entries = Object.entries(s.entries)
    .flatMap(([key, row]) => Object.entries(row).map(([date, minutes]) => `${key}|${date}|${minutes}`))
    .sort();
  const leaves = s.days.filter((d) => d.leaveMinutes).map((d) => `${d.date}|${d.leaveMinutes}`);
  const notes = Object.entries(s.notes).map(([d, t]) => `${d}|${t}`).sort();
  return createHash("sha256")
    .update(JSON.stringify({ user: s.userId, month: s.month, entries, leaves, notes, comment: s.comment }))
    .digest("hex");
}

async function withSheet(
  actor: Actor,
  id: string,
  fn: (tx: Db, sheet: CraSheet) => Promise<void>,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ userId: cra.userId, month: cra.month }).from(cra).where(eq(cra.id, id));
    if (!row || !canSee(actor, row.userId)) throw new UserError("Ce CRA n’existe pas.");
    await lockUser(tx, row.userId);
    const sheet = await getSheet(actor, row.userId, row.month, tx);
    if (!sheet?.id) throw new UserError("Ce CRA n’existe plus.");
    await fn(tx, sheet);
  });
}

export interface SubmitInput {
  signature: string;
  /** Le salarié a vu l'avertissement et confirme un mois incomplet. */
  acceptIncomplete: boolean;
  userAgent: string | null;
}

export async function submitSheet(actor: Actor, id: string, input: SubmitInput) {
  await withSheet(actor, id, async (tx, sheet) => {
    if (sheet.status !== "draft" && sheet.status !== "rejected") throw new UserError("Ce CRA a déjà été soumis.");
    if (sheet.month > monthOf(today()))
      throw new UserError(`Ce CRA pourra être soumis à partir du ${formatDate(firstDay(sheet.month))}.`);
    const totals = sheetTotals(sheet);
    if (totals.unexplained.length)
      throw new UserError(`Ajoutez un commentaire pour le travail exceptionnel du ${formatDate(totals.unexplained[0]!)}.`);
    if (totals.missing.length && !input.acceptIncomplete)
      throw new UserError("Il manque des jours ouvrés dans ce CRA.", "incomplete");
    // Un administrateur peut soumettre pour un salarié, jamais signer à sa place.
    const own = actor.id === sheet.userId;
    if (own && input.signature.trim().length < 3) throw new UserError("Signez en écrivant votre nom.", "signature");
    await tx
      .update(cra)
      .set({
        status: "submitted",
        submittedAt: new Date(),
        rejectReason: null,
        version: sheet.version + 1,
        ...(own
          ? {
              signedName: input.signature.trim(),
              signedAt: new Date(),
              signatureHash: fingerprint(sheet),
              signatureIp: actor.ip ?? null,
              signatureAgent: input.userAgent?.slice(0, 400) ?? null,
            }
          : CLEAR_SIGNATURE),
      })
      .where(eq(cra.id, id));
    await audit(tx, actor, "cra.soumis", "cra", id, {
      before: { status: sheet.status },
      after: { status: "submitted", joursManquants: totals.missing.length, signe: own },
    });
  });
}

/** Le salarié reprend un CRA soumis tant qu'il n'est pas validé. */
export async function withdrawSheet(actor: Actor, id: string) {
  await withSheet(actor, id, async (tx, sheet) => {
    if (sheet.status !== "submitted") throw new UserError("Ce CRA n’est pas en attente de validation.");
    await tx
      .update(cra)
      .set({ status: "draft", submittedAt: null, ...CLEAR_SIGNATURE, version: sheet.version + 1 })
      .where(eq(cra.id, id));
    await audit(tx, actor, "cra.repris", "cra", id, { before: { status: "submitted" }, after: { status: "draft" } });
  });
}

const adminOnly = (actor: Actor) => {
  if (!isAdmin(actor)) throw new UserError("Action réservée à l’administrateur.");
};

export async function approveSheet(actor: Actor, id: string) {
  adminOnly(actor);
  await withSheet(actor, id, async (tx, sheet) => {
    if (sheet.status !== "submitted") throw new UserError("Seul un CRA soumis peut être validé.");
    await tx
      .update(cra)
      .set({ status: "approved", approvedAt: new Date(), approvedBy: actor.id, version: sheet.version + 1 })
      .where(eq(cra.id, id));
    const approved = (await getSheet(actor, sheet.userId, sheet.month, tx))!;
    const { craFileName, renderCraPdf } = await import("../pdf/render");
    const stored = await storeBuffer(tx, await renderCraPdf(approved, null, tx), {
      kind: "cra_pdf",
      ownerId: sheet.userId,
      mime: "application/pdf",
      name: craFileName(approved, null),
    });
    await tx.update(cra).set({ pdfFileId: stored.id }).where(eq(cra.id, id));
    await audit(tx, actor, "cra.valide", "cra", id, { before: { status: "submitted" }, after: { status: "approved" } });
  });
}

export async function rejectSheet(actor: Actor, id: string, reason: string) {
  adminOnly(actor);
  if (!reason.trim()) throw new UserError("Indiquez ce que le salarié doit corriger.", "reason");
  await withSheet(actor, id, async (tx, sheet) => {
    if (sheet.status !== "submitted") throw new UserError("Seul un CRA soumis peut être rejeté.");
    await tx
      .update(cra)
      .set({
        status: "rejected",
        rejectedAt: new Date(),
        rejectReason: reason.trim(),
        ...CLEAR_SIGNATURE,
        version: sheet.version + 1,
      })
      .where(eq(cra.id, id));
    await audit(tx, actor, "cra.rejete", "cra", id, {
      before: { status: "submitted" },
      after: { status: "rejected", reason: reason.trim() },
    });
  });
}

export async function unlockSheet(actor: Actor, id: string) {
  adminOnly(actor);
  await withSheet(actor, id, async (tx, sheet) => {
    if (sheet.status !== "approved") throw new UserError("Ce CRA n’est pas verrouillé.");
    const [row] = await tx.select({ pdf: cra.pdfFileId }).from(cra).where(eq(cra.id, id));
    await tx
      .update(cra)
      .set({
        status: "draft",
        approvedAt: null,
        approvedBy: null,
        submittedAt: null,
        ...CLEAR_SIGNATURE,
        pdfFileId: null,
        version: sheet.version + 1,
      })
      .where(eq(cra.id, id));
    if (row?.pdf) await tx.delete(file).where(eq(file.id, row.pdf));
    await audit(tx, actor, "cra.deverrouille", "cra", id, { before: { status: "approved" }, after: { status: "draft" } });
  });
}

export async function deleteSheet(actor: Actor, id: string) {
  adminOnly(actor);
  await withSheet(actor, id, async (tx, sheet) => {
    if (sheet.status === "approved") throw new UserError("Déverrouillez ce CRA avant de le supprimer.");
    await tx.delete(cra).where(eq(cra.id, id));
    await audit(tx, actor, "cra.supprime", "cra", id, {
      before: { userId: sheet.userId, month: sheet.month, status: sheet.status, entries: sheet.entries, notes: sheet.notes },
    });
  });
}

/* ---------- Listes ---------- */

const totalDays = sql<number>`coalesce(sum(${craEntry.minutes}), 0)::float / ${cra.dayMinutes}`;

export const listOwnSheets = (userId: string) =>
  db
    .select({ id: cra.id, month: cra.month, status: cra.status, rejectReason: cra.rejectReason, days: totalDays })
    .from(cra)
    .leftJoin(craEntry, eq(craEntry.craId, cra.id))
    .where(eq(cra.userId, userId))
    .groupBy(cra.id)
    .orderBy(desc(cra.month));

export type ListStatus = CraStatus | "missing";
export interface SheetFilter {
  month: ISOMonth | null;
  userId?: string;
  clientId?: string;
  status?: ListStatus;
}
export interface SheetRow {
  id: string | null;
  userId: string;
  userName: string;
  month: ISOMonth;
  status: ListStatus;
  days: number;
  clients: string[];
}

/** CRA existants, complétés par les salariés qui n'ont encore rien saisi sur le mois demandé. */
export async function listSheets(filter: SheetFilter): Promise<SheetRow[]> {
  const rows = await db
    .select({
      id: cra.id,
      userId: cra.userId,
      userName: user.name,
      month: cra.month,
      status: cra.status,
      days: totalDays,
      clients: sql<string[]>`coalesce(array_agg(distinct ${client.name}) filter (where ${client.id} is not null), '{}')`,
      clientIds: sql<string[]>`coalesce(array_agg(distinct ${client.id}::text) filter (where ${client.id} is not null), '{}')`,
    })
    .from(cra)
    .innerJoin(user, eq(user.id, cra.userId))
    .leftJoin(craEntry, eq(craEntry.craId, cra.id))
    .leftJoin(mission, eq(mission.id, craEntry.missionId))
    .leftJoin(client, eq(client.id, mission.clientId))
    .where(
      and(
        filter.month ? eq(cra.month, filter.month) : undefined,
        filter.userId ? eq(cra.userId, filter.userId) : undefined,
      ),
    )
    .groupBy(cra.id, user.name)
    .orderBy(desc(cra.month), asc(user.name));

  const all: SheetRow[] = rows
    .filter((r) => !filter.clientId || r.clientIds.includes(filter.clientId))
    .map(({ clientIds: _, ...r }) => r);
  if (filter.month && !filter.clientId) {
    const month = filter.month;
    const started = new Set(rows.map((r) => r.userId));
    for (const p of await trackedEmployees(month))
      if (!started.has(p.id) && (!filter.userId || p.id === filter.userId))
        all.push({ id: null, userId: p.id, userName: p.name, month, status: "missing", days: 0, clients: [] });
    all.sort((a, b) => a.userName.localeCompare(b.userName, "fr"));
  }
  return filter.status ? all.filter((r) => r.status === filter.status) : all;
}

/** Salariés dont un CRA est attendu ce mois-là. */
export const trackedEmployees = (month: ISOMonth) =>
  db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(
      and(
        eq(user.tracksCra, true),
        ne(user.status, "invited"),
        or(isNull(user.hireDate), lte(user.hireDate, lastDay(month))),
        or(ne(user.status, "left"), gte(user.exitDate, firstDay(month))),
      ),
    )
    .orderBy(asc(user.name));

/** Prochain CRA à valider, pour enchaîner sans repasser par la liste. */
export async function nextToReview(exceptId?: string): Promise<{ userId: string; month: ISOMonth } | null> {
  const [row] = await db
    .select({ userId: cra.userId, month: cra.month })
    .from(cra)
    .where(and(eq(cra.status, "submitted"), exceptId ? ne(cra.id, exceptId) : undefined))
    .orderBy(asc(cra.submittedAt))
    .limit(1);
  return row ?? null;
}
