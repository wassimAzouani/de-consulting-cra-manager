import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { addDays, eachMonth, ofMonth, formatRange, monthOf, today, type ISODate, type ISOMonth } from "@/domain/dates";
import { expectedOn, countLeaveDays, leavePortions, overlaps, rangeError, type LeaveRange } from "@/domain/leave";
import { audit, isAdmin, type Actor } from "../audit";
import { db, type Db } from "../db";
import { cra, craEntry, leaveBalance, leaveRequest, leaveType, user } from "../db/schema";
import { UserError } from "../errors";
import { storeFile } from "./files";
import { CLEAR_SIGNATURE, lockUser } from "./leave-days";
import { getHolidays } from "./settings";

type Leave = typeof leaveRequest.$inferSelect;
const isOpen = (status: Leave["status"]) => status === "pending" || status === "approved";

export interface LeaveInput extends LeaveRange {
  typeId: string;
  comment: string | null;
}

/* ---------- Soldes ---------- */

export interface Balance {
  typeId: string;
  label: string;
  code: string;
  granted: number | null;
  asOf: ISODate | null;
  taken: number;
  pending: number;
  /** Solde après les congés validés ; null si aucun solde n'a été saisi. */
  remaining: number | null;
}

export async function getBalances(userId: string, d: Db = db): Promise<Balance[]> {
  const types = await d
    .select({
      typeId: leaveType.id,
      label: leaveType.label,
      code: leaveType.code,
      granted: leaveBalance.granted,
      asOf: leaveBalance.asOf,
    })
    .from(leaveType)
    .leftJoin(leaveBalance, and(eq(leaveBalance.typeId, leaveType.id), eq(leaveBalance.userId, userId)))
    .where(and(eq(leaveType.tracksBalance, true), eq(leaveType.active, true)))
    .orderBy(asc(leaveType.position));
  const leaves = await d
    .select({ typeId: leaveRequest.typeId, startDate: leaveRequest.startDate, days: leaveRequest.days, status: leaveRequest.status })
    .from(leaveRequest)
    .where(and(eq(leaveRequest.userId, userId), inArray(leaveRequest.status, ["pending", "approved"])));
  return types.map((t) => {
    const counted = leaves.filter((l) => l.typeId === t.typeId && (!t.asOf || l.startDate >= t.asOf));
    const sum = (s: Leave["status"]) => counted.filter((l) => l.status === s).reduce((n, l) => n + l.days, 0);
    const taken = sum("approved");
    return { ...t, taken, pending: sum("pending"), remaining: t.granted === null ? null : t.granted - taken };
  });
}

/* ---------- Contrôles ---------- */

async function context(d: Db, userId: string, typeId: string) {
  const [u] = await d.select().from(user).where(eq(user.id, userId));
  const [type] = await d.select().from(leaveType).where(eq(leaveType.id, typeId));
  if (!u) throw new UserError("Ce salarié n’existe plus.");
  if (!type) throw new UserError("Choisissez un type d’absence.", "typeId");
  return { user: u, type };
}

async function lockedMonths(d: Db, userId: string, r: LeaveRange): Promise<ISOMonth[]> {
  const rows = await d
    .select({ month: cra.month })
    .from(cra)
    .where(
      and(eq(cra.userId, userId), eq(cra.status, "approved"), inArray(cra.month, eachMonth(r.startDate, r.endDate))),
    );
  return rows.map((r) => r.month);
}

const lockedMessage = (months: ISOMonth[], who: "salarié" | "admin") =>
  `Le CRA ${months.map(ofMonth).join(" et ")} est validé. ${
    who === "admin" ? "Déverrouillez-le d’abord." : "L’administrateur doit d’abord le déverrouiller."
  }`;

async function findOverlap(d: Db, userId: string, r: LeaveRange, exceptId?: string) {
  const rows = await d
    .select()
    .from(leaveRequest)
    .where(
      and(
        eq(leaveRequest.userId, userId),
        inArray(leaveRequest.status, ["pending", "approved"]),
        lte(leaveRequest.startDate, r.endDate),
        gte(leaveRequest.endDate, r.startDate),
        exceptId ? ne(leaveRequest.id, exceptId) : undefined,
      ),
    );
  return rows.find((x) => overlaps(x, r)) ?? null;
}

export interface LeaveCheck {
  days: number;
  balance: { label: string; before: number; after: number } | null;
  /** Motif qui empêche la demande. */
  blocker: string | null;
  colleagues: { name: string; startDate: ISODate; endDate: ISODate; status: "pending" | "approved" }[];
}

/** Calcule et contrôle une demande sans rien écrire. Sert à l'écran comme au serveur. */
export async function checkLeave(
  userId: string,
  input: Omit<LeaveInput, "comment">,
  opts: { exceptId?: string; db?: Db } = {},
): Promise<LeaveCheck> {
  const d = opts.db ?? db;
  const result: LeaveCheck = { days: 0, balance: null, blocker: rangeError(input), colleagues: [] };
  if (result.blocker) return result;
  if (addDays(input.startDate, 366) < input.endDate)
    return { ...result, blocker: "Une absence ne peut pas dépasser un an." };

  const { user: u, type } = await context(d, userId, input.typeId);
  const holidays = await getHolidays(input.startDate, addDays(input.endDate, 14), d);
  result.days = countLeaveDays(input, u.schedule, holidays, type.countMode);

  const overlap = await findOverlap(d, userId, input, opts.exceptId);
  const locked = type.isAbsence ? await lockedMonths(d, userId, input) : [];
  if (u.hireDate && input.startDate < u.hireDate) result.blocker = "Cette période précède la date d’entrée du salarié.";
  else if (result.days === 0) result.blocker = "Aucun jour travaillé sur cette période.";
  else if (overlap)
    result.blocker = `Une absence existe déjà ${formatRange(overlap.startDate, overlap.endDate)} (${overlap.status === "pending" ? "en attente" : "validée"}).`;
  else if (locked.length) result.blocker = lockedMessage(locked, "salarié");

  if (type.tracksBalance) {
    const balance = (await getBalances(userId, d)).find((b) => b.typeId === type.id);
    if (balance && balance.remaining !== null) {
      const counts = (from: ISODate) => !balance.asOf || from >= balance.asOf;
      let before = balance.remaining;
      if (opts.exceptId) {
        const [current] = await d.select().from(leaveRequest).where(eq(leaveRequest.id, opts.exceptId));
        if (current?.status === "approved" && current.typeId === type.id && counts(current.startDate)) before += current.days;
      }
      result.balance = { label: type.label, before, after: counts(input.startDate) ? before - result.days : before };
    }
  }

  const colleagues = await d
    .select({
      name: user.name,
      startDate: leaveRequest.startDate,
      endDate: leaveRequest.endDate,
      status: leaveRequest.status,
    })
    .from(leaveRequest)
    .innerJoin(user, eq(user.id, leaveRequest.userId))
    .innerJoin(leaveType, eq(leaveType.id, leaveRequest.typeId))
    .where(
      and(
        ne(leaveRequest.userId, userId),
        eq(user.status, "active"),
        eq(leaveType.isAbsence, true),
        inArray(leaveRequest.status, ["pending", "approved"]),
        lte(leaveRequest.startDate, input.endDate),
        gte(leaveRequest.endDate, input.startDate),
      ),
    )
    .orderBy(asc(leaveRequest.startDate));
  result.colleagues = colleagues.map((c) => ({ ...c, status: c.status as "pending" | "approved" }));
  return result;
}

/* ---------- Répercussion sur le CRA ---------- */

/**
 * Le congé n'est pas recopié dans le CRA : la grille le lit. Il reste à libérer les
 * jours déjà saisis et à rendre au salarié un CRA dont le contenu signé a changé.
 */
async function applyToCra(tx: Db, actor: Actor, leave: Leave, isAbsence: boolean, effect: "added" | "removed") {
  if (!isAbsence) return;
  const locked = await lockedMonths(tx, leave.userId, leave);
  if (locked.length) throw new UserError(lockedMessage(locked, "admin"));

  const cras = await tx
    .select()
    .from(cra)
    .where(and(eq(cra.userId, leave.userId), inArray(cra.month, eachMonth(leave.startDate, leave.endDate))));
  const holidays = await getHolidays(leave.startDate, leave.endDate, tx);
  // Un autre congé peut occuper l'autre moitié d'un même jour.
  const others = (
    await tx
      .select({ leave: leaveRequest })
      .from(leaveRequest)
      .innerJoin(leaveType, eq(leaveType.id, leaveRequest.typeId))
      .where(
        and(
          eq(leaveRequest.userId, leave.userId),
          eq(leaveRequest.status, "approved"),
          eq(leaveType.isAbsence, true),
          ne(leaveRequest.id, leave.id),
          lte(leaveRequest.startDate, leave.endDate),
          gte(leaveRequest.endDate, leave.startDate),
        ),
      )
  ).map((r) => r.leave);

  for (const c of cras) {
    const portions = leavePortions(leave, c.schedule, holidays).filter((p) => monthOf(p.date) === c.month);
    if (portions.length === 0) continue;

    const removed: { date: string; minutes: number; reste: number }[] = [];
    if (effect === "added") {
      const entries = await tx
        .select()
        .from(craEntry)
        .where(and(eq(craEntry.craId, c.id), inArray(craEntry.date, portions.map((p) => p.date))))
        .orderBy(desc(craEntry.minutes));
      for (const p of portions) {
        const also = others.flatMap((o) => leavePortions(o, c.schedule, holidays)).filter((o) => o.date === p.date).reduce((s, o) => s + o.amount, 0);
        let room = Math.round(Math.max(0, expectedOn(p.date, c.schedule, holidays) - p.amount - also) * c.dayMinutes);
        for (const entry of entries.filter((e) => e.date === p.date)) {
          const keep = Math.min(entry.minutes, room);
          room -= keep;
          if (keep === entry.minutes) continue;
          removed.push({ date: entry.date, minutes: entry.minutes, reste: keep });
          if (keep === 0) await tx.delete(craEntry).where(eq(craEntry.id, entry.id));
          else await tx.update(craEntry).set({ minutes: keep }).where(eq(craEntry.id, entry.id));
        }
      }
    }

    const sentBack = c.status === "submitted";
    await tx
      .update(cra)
      .set({
        version: c.version + 1,
        updatedAt: new Date(),
        ...(sentBack && {
          status: "rejected" as const,
          rejectedAt: new Date(),
          rejectReason: `Une absence ${formatRange(leave.startDate, leave.endDate)} a été ${effect === "added" ? "ajoutée" : "retirée"} après l’envoi. Vérifiez ces jours, puis soumettez à nouveau.`,
          ...CLEAR_SIGNATURE,
        }),
      })
      .where(eq(cra.id, c.id));
    if (removed.length) await audit(tx, actor, "cra.temps_retire", "cra", c.id, { before: { saisies: removed }, after: { conge: leave.id } });
    if (sentBack) await audit(tx, actor, "cra.renvoye", "cra", c.id, { after: { conge: leave.id } });
  }
}

/* ---------- Opérations ---------- */

const snapshot = (l: Leave) => ({
  typeId: l.typeId,
  startDate: l.startDate,
  startPm: l.startPm,
  endDate: l.endDate,
  endAm: l.endAm,
  days: l.days,
  status: l.status,
});

const adminOnly = (actor: Actor) => {
  if (!isAdmin(actor)) throw new UserError("Action réservée à l’administrateur.");
};

export async function createLeave(
  actor: Actor,
  userId: string,
  input: LeaveInput,
  attachment: File | null,
  /** Saisie directe par l'administrateur : validée d'emblée. */
  direct = false,
): Promise<string> {
  if (direct || userId !== actor.id) adminOnly(actor);
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const { user: u, type } = await context(tx, userId, input.typeId);
    if (!type.active) throw new UserError("Ce type d’absence n’est plus proposé.", "typeId");
    if (u.status === "left") throw new UserError("Ce salarié a quitté l’entreprise.");
    if (!u.isStaff) throw new UserError("Un dirigeant n’a pas de congés à poser ici.");
    const check = await checkLeave(userId, input, { db: tx });
    if (check.blocker) throw new UserError(check.blocker);
    const stored = attachment ? await storeFile(tx, attachment, "leave_attachment", userId) : null;
    const [row] = await tx
      .insert(leaveRequest)
      .values({
        userId,
        typeId: input.typeId,
        startDate: input.startDate,
        startPm: input.startPm,
        endDate: input.endDate,
        endAm: input.endAm,
        comment: input.comment,
        days: check.days,
        attachmentId: stored?.id,
        createdBy: actor.id,
        ...(direct && { status: "approved" as const, decidedBy: actor.id, decidedAt: new Date() }),
      })
      .returning();
    if (direct) await applyToCra(tx, actor, row!, type.isAbsence, "added");
    await audit(tx, actor, direct ? "conge.saisi" : "conge.demande", "leave", row!.id, { after: snapshot(row!) });
    return row!.id;
  });
}

async function withLeave(
  id: string,
  fn: (tx: Db, leave: Leave, type: typeof leaveType.$inferSelect) => Promise<void>,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [first] = await tx.select({ userId: leaveRequest.userId }).from(leaveRequest).where(eq(leaveRequest.id, id));
    if (!first) throw new UserError("Cette demande n’existe plus.");
    await lockUser(tx, first.userId);
    const [row] = await tx
      .select({ leave: leaveRequest, type: leaveType })
      .from(leaveRequest)
      .innerJoin(leaveType, eq(leaveType.id, leaveRequest.typeId))
      .where(eq(leaveRequest.id, id));
    await fn(tx, row!.leave, row!.type);
  });
}

export async function approveLeave(actor: Actor, id: string) {
  adminOnly(actor);
  await withLeave(id, async (tx, leave, type) => {
    if (leave.status !== "pending") throw new UserError("Cette demande a déjà été traitée.");
    await applyToCra(tx, actor, leave, type.isAbsence, "added");
    await tx
      .update(leaveRequest)
      .set({ status: "approved", decidedBy: actor.id, decidedAt: new Date(), decisionReason: null })
      .where(eq(leaveRequest.id, id));
    await audit(tx, actor, "conge.valide", "leave", id, { before: { status: "pending" }, after: { status: "approved" } });
  });
}

export async function refuseLeave(actor: Actor, id: string, reason: string) {
  adminOnly(actor);
  if (!reason.trim()) throw new UserError("Indiquez le motif du refus.", "reason");
  await withLeave(id, async (tx, leave) => {
    if (leave.status !== "pending") throw new UserError("Cette demande a déjà été traitée.");
    await tx
      .update(leaveRequest)
      .set({ status: "refused", decidedBy: actor.id, decidedAt: new Date(), decisionReason: reason.trim() })
      .where(eq(leaveRequest.id, id));
    await audit(tx, actor, "conge.refuse", "leave", id, {
      before: { status: "pending" },
      after: { status: "refused", reason: reason.trim() },
    });
  });
}

/** Le salarié annule sa demande en attente ; l'administrateur annule aussi un congé validé. */
export async function cancelLeave(actor: Actor, id: string) {
  await withLeave(id, async (tx, leave, type) => {
    if (!isAdmin(actor)) {
      if (leave.userId !== actor.id) throw new UserError("Cette demande n’existe plus.");
      if (leave.status === "approved")
        throw new UserError("Ce congé est déjà validé. Adressez-vous à l’administrateur pour l’annuler.");
    }
    if (!isOpen(leave.status)) throw new UserError("Cette demande est déjà close.");
    if (leave.status === "approved") await applyToCra(tx, actor, leave, type.isAbsence, "removed");
    await tx
      .update(leaveRequest)
      .set({ status: "cancelled", decidedBy: actor.id, decidedAt: new Date() })
      .where(eq(leaveRequest.id, id));
    await audit(tx, actor, "conge.annule", "leave", id, {
      before: { status: leave.status },
      after: { status: "cancelled" },
    });
  });
}

/** Modification par l'administrateur : retire l'ancienne absence, puis pose la nouvelle. */
export async function updateLeave(actor: Actor, id: string, input: LeaveInput) {
  adminOnly(actor);
  await withLeave(id, async (tx, leave, type) => {
    if (!isOpen(leave.status)) throw new UserError("Cette demande est déjà close.");
    const check = await checkLeave(leave.userId, input, { exceptId: id, db: tx });
    if (check.blocker) throw new UserError(check.blocker);
    const { type: nextType } = await context(tx, leave.userId, input.typeId);
    if (leave.status === "approved") await applyToCra(tx, actor, leave, type.isAbsence, "removed");
    const [next] = await tx
      .update(leaveRequest)
      .set({
        typeId: input.typeId,
        startDate: input.startDate,
        startPm: input.startPm,
        endDate: input.endDate,
        endAm: input.endAm,
        comment: input.comment,
        days: check.days,
      })
      .where(eq(leaveRequest.id, id))
      .returning();
    if (leave.status === "approved") await applyToCra(tx, actor, next!, nextType.isAbsence, "added");
    await audit(tx, actor, "conge.modifie", "leave", id, { before: snapshot(leave), after: snapshot(next!) });
  });
}

/* ---------- Lectures ---------- */

export async function listLeaves(
  filter: { userId?: string; status?: Leave["status"][]; from?: ISODate; typeId?: string } = {},
) {
  return db
    .select({
      id: leaveRequest.id,
      userId: leaveRequest.userId,
      userName: user.name,
      typeId: leaveRequest.typeId,
      typeLabel: leaveType.label,
      startDate: leaveRequest.startDate,
      startPm: leaveRequest.startPm,
      endDate: leaveRequest.endDate,
      endAm: leaveRequest.endAm,
      days: leaveRequest.days,
      comment: leaveRequest.comment,
      attachmentId: leaveRequest.attachmentId,
      status: leaveRequest.status,
      decisionReason: leaveRequest.decisionReason,
    })
    .from(leaveRequest)
    .innerJoin(user, eq(user.id, leaveRequest.userId))
    .innerJoin(leaveType, eq(leaveType.id, leaveRequest.typeId))
    .where(
      and(
        filter.userId ? eq(leaveRequest.userId, filter.userId) : undefined,
        filter.status?.length ? inArray(leaveRequest.status, filter.status) : undefined,
        filter.from ? gte(leaveRequest.endDate, filter.from) : undefined,
        filter.typeId ? eq(leaveRequest.typeId, filter.typeId) : undefined,
      ),
    )
    .orderBy(desc(leaveRequest.startDate));
}
export type LeaveRow = Awaited<ReturnType<typeof listLeaves>>[number];

export const upcomingLeaves = async (userId: string) =>
  (await listLeaves({ userId, status: ["pending", "approved"], from: today() })).reverse();
