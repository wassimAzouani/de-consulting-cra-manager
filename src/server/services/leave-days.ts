import { and, eq, gte, inArray, lte, sql, type SQL } from "drizzle-orm";
import { addDays, type ISODate } from "@/domain/dates";
import type { Actor } from "../audit";
import { audit } from "../audit";
import { countLeaveDays } from "@/domain/leave";
import type { Db } from "../db";
import { cra, leaveRequest, leaveType, user } from "../db/schema";
import { getHolidays } from "./settings";

/** Une seule opération à la fois sur les congés et CRA d'un salarié. */
export const lockUser = (tx: Db, userId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);

export const CLEAR_SIGNATURE = { signedAt: null, signedName: null, signatureHash: null, signatureIp: null, signatureAgent: null };

/** Rend au salarié les CRA déjà envoyés dont le contenu signé vient de changer. */
export async function sendBack(tx: Db, actor: Actor, where: SQL | undefined, reason: string) {
  const rows = await tx
    .update(cra)
    .set({ status: "rejected", rejectedAt: new Date(), rejectReason: reason, version: sql`${cra.version} + 1`, updatedAt: new Date(), ...CLEAR_SIGNATURE })
    .where(and(eq(cra.status, "submitted"), where))
    .returning({ id: cra.id });
  for (const { id } of rows) await audit(tx, actor, "cra.renvoye", "cra", id, { after: { motif: reason } });
}

/** Recalcule le nombre de jours des congés actifs touchant la période. */
export async function recountLeaves(tx: Db, from: ISODate, to: ISODate | null, userId?: string) {
  const concerned = and(
    inArray(leaveRequest.status, ["pending", "approved"]),
    to ? lte(leaveRequest.startDate, to) : undefined,
    // Nouvelle semaine type : un congé commencé garde son décompte.
    // Jour férié : à temps partiel, le décompte peut courir quelques jours après la date de fin.
    userId ? gte(leaveRequest.startDate, from) : gte(leaveRequest.endDate, addDays(from, -7)),
    userId ? eq(leaveRequest.userId, userId) : undefined,
  );
  const owners = await tx.selectDistinct({ id: leaveRequest.userId }).from(leaveRequest).where(concerned);
  // Toujours dans le même ordre : deux opérations ne se bloquent pas l'une l'autre.
  for (const id of owners.map((o) => o.id).sort()) await lockUser(tx, id);
  const rows = await tx
    .select({ leave: leaveRequest, schedule: user.schedule, mode: leaveType.countMode })
    .from(leaveRequest)
    .innerJoin(user, eq(user.id, leaveRequest.userId))
    .innerJoin(leaveType, eq(leaveType.id, leaveRequest.typeId))
    .where(concerned);
  for (const { leave, schedule, mode } of rows) {
    const holidays = await getHolidays(leave.startDate, addDays(leave.endDate, 14), tx);
    const days = countLeaveDays(leave, schedule, holidays, mode);
    if (days !== leave.days) await tx.update(leaveRequest).set({ days }).where(eq(leaveRequest.id, leave.id));
  }
}
