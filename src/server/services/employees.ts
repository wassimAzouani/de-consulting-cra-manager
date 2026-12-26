import { randomUUID } from "node:crypto";
import { and, asc, count, eq, gte, inArray, ne } from "drizzle-orm";
import { addYears, formatDate, monthOf, today, type ISODate } from "@/domain/dates";
import { audit, diff, type Actor } from "../audit";
import { auth } from "../auth";
import { db, type Db } from "../db";
import {
  account, auditLog, client, cra, craDayNote, craEntry, leaveBalance, leaveRequest, leaveType, mission,
  missionAssignment, session, twoFactor, user,
} from "../db/schema";
import { UserError } from "../errors";
import { checkPassword, writePassword } from "./access";
import { lockUser, recountLeaves, sendBack } from "./leave-days";
import { getCompany } from "./settings";

export interface EmployeeInput {
  firstName: string;
  lastName: string;
  email: string;
  role: "admin" | "employee";
  jobTitle: string | null;
  phone: string | null;
  hireDate: ISODate | null;
  schedule: number[];
  entryUnit: "day" | "hour";
  isStaff: boolean;
  tracksCra: boolean;
  balances: { typeId: string; granted: number | null; asOf: ISODate }[];
}

/** Un dirigeant n'a ni CRA ni solde ; un salarié est toujours dans l'équipe. Les soldes déjà saisis sont gardés. */
function settle<T extends Pick<EmployeeInput, "role" | "isStaff" | "tracksCra" | "balances">>(input: T): T {
  const isStaff = input.role === "employee" || input.isStaff;
  return { ...input, isStaff, tracksCra: isStaff && input.tracksCra, balances: isStaff ? input.balances : [] };
}

/** Tous les comptes, dirigeants compris. */
export const listAccounts = (left = false) =>
  db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isStaff: user.isStaff,
      status: user.status,
      exitDate: user.exitDate,
      jobTitle: user.jobTitle,
      schedule: user.schedule,
      twoFactorEnabled: user.twoFactorEnabled,
    })
    .from(user)
    .where(left ? eq(user.status, "left") : ne(user.status, "left"))
    .orderBy(asc(user.lastName), asc(user.firstName));

/** Les salariés seulement. */
export const listEmployees = async (left = false) => (await listAccounts(left)).filter((p) => p.isStaff);

export async function getEmployee(id: string) {
  const [row] = await db.select().from(user).where(eq(user.id, id));
  if (!row) return null;
  return { ...row, balances: await db.select().from(leaveBalance).where(eq(leaveBalance.userId, id)) };
}
export type EmployeeDetail = NonNullable<Awaited<ReturnType<typeof getEmployee>>>;

async function assertEmailFree(tx: Db, email: string, exceptId?: string) {
  const [same] = await tx
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.email, email), exceptId ? ne(user.id, exceptId) : undefined));
  if (same) throw new UserError("Un compte utilise déjà cette adresse.", "email");
}

async function assertAnotherAdmin(tx: Db, exceptId: string) {
  // Deux administrateurs qui se retirent l'un l'autre passent l'un après l'autre.
  await lockUser(tx, "administrateurs");
  const [row] = await tx
    .select({ n: count() })
    .from(user)
    .where(and(eq(user.role, "admin"), eq(user.status, "active"), ne(user.id, exceptId)));
  if (row!.n === 0) throw new UserError("C’est le dernier administrateur actif. Nommez-en un autre d’abord.");
}

async function saveBalances(tx: Db, actor: Actor, userId: string, balances: EmployeeInput["balances"]) {
  const current = await tx.select().from(leaveBalance).where(eq(leaveBalance.userId, userId));
  for (const b of balances) {
    const before = current.find((c) => c.typeId === b.typeId);
    if ((before?.granted ?? null) === b.granted && (b.granted === null || before?.asOf === b.asOf)) continue;
    await tx.delete(leaveBalance).where(and(eq(leaveBalance.userId, userId), eq(leaveBalance.typeId, b.typeId)));
    if (b.granted !== null)
      await tx.insert(leaveBalance).values({ userId, typeId: b.typeId, granted: b.granted, asOf: b.asOf });
    await audit(tx, actor, "solde.modifie", "user", userId, {
      before: before ? { typeId: b.typeId, granted: before.granted, asOf: before.asOf } : null,
      after: b,
    });
  }
}

export async function createEmployee(actor: Actor, input: EmployeeInput): Promise<string> {
  const { balances, ...fields } = settle(input);
  return db.transaction(async (tx) => {
    await assertEmailFree(tx, fields.email);
    const id = randomUUID();
    await tx.insert(user).values({ ...fields, id, name: `${fields.firstName} ${fields.lastName}` });
    await saveBalances(tx, actor, id, balances);
    await audit(tx, actor, "salarie.cree", "user", id, { after: fields });
    return id;
  });
}

export async function updateEmployee(actor: Actor, id: string, input: EmployeeInput) {
  const { balances, ...fields } = settle(input);
  await db.transaction(async (tx) => {
    await lockUser(tx, id);
    const [before] = await tx.select().from(user).where(eq(user.id, id));
    if (!before) throw new UserError("Ce salarié n’existe plus.");
    await assertEmailFree(tx, fields.email, id);
    if (before.role === "admin" && fields.role !== "admin") await assertAnotherAdmin(tx, id);
    await tx
      .update(user)
      .set({ ...fields, name: `${fields.firstName} ${fields.lastName}`, updatedAt: new Date() })
      .where(eq(user.id, id));
    if (before.role !== fields.role) await tx.delete(session).where(eq(session.userId, id));
    if (JSON.stringify(before.schedule) !== JSON.stringify(fields.schedule)) {
      // Les mois passés gardent la semaine type qui s'appliquait.
      await tx
        .update(cra)
        .set({ schedule: fields.schedule })
        .where(and(eq(cra.userId, id), ne(cra.status, "approved"), gte(cra.month, monthOf(today()))));
      await sendBack(
        tx, actor, and(eq(cra.userId, id), gte(cra.month, monthOf(today()))),
        "Vos jours travaillés ont changé après l’envoi. Vérifiez ce mois, puis soumettez à nouveau.",
      );
      await recountLeaves(tx, today(), null, id);
    }
    await saveBalances(tx, actor, id, balances);
    const change = diff(before, fields);
    if (change) await audit(tx, actor, "salarie.modifie", "user", id, change);
  });
}

/** Coupe l'accès immédiatement ; CRA, congés et historique restent. */
export async function deactivateEmployee(actor: Actor, id: string, exitDate: ISODate) {
  if (id === actor.id) throw new UserError("Vous ne pouvez pas désactiver votre propre compte.");
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(user).where(eq(user.id, id));
    if (!before) throw new UserError("Ce salarié n’existe plus.");
    if (before.role === "admin" && before.status === "active") await assertAnotherAdmin(tx, id);
    await tx.update(user).set({ status: "left", exitDate, updatedAt: new Date() }).where(eq(user.id, id));
    await tx.delete(session).where(eq(session.userId, id));
    await audit(tx, actor, "salarie.desactive", "user", id, {
      before: { status: before.status },
      after: { status: "left", exitDate },
    });
  });
}

export async function reactivateEmployee(actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    const [credential] = await tx.select({ id: account.id }).from(account).where(eq(account.userId, id));
    await tx
      .update(user)
      .set({ status: credential ? "active" : "invited", exitDate: null, updatedAt: new Date() })
      .where(and(eq(user.id, id), eq(user.status, "left")));
    await audit(tx, actor, "salarie.reactive", "user", id);
  });
}

/** Date à partir de laquelle les données d'un salarié parti peuvent être effacées. */
export const erasableFrom = (u: { status: string; exitDate: ISODate | null }, retentionYears: number): ISODate | null =>
  u.status === "left" && u.exitDate ? addYears(u.exitDate, retentionYears) : null;

/**
 * Sans historique : suppression simple. Avec historique : effacement complet (RGPD),
 * possible seulement après le départ et la durée de conservation.
 */
export async function deleteEmployee(actor: Actor, id: string) {
  if (id === actor.id) throw new UserError("Vous ne pouvez pas supprimer votre propre compte.");
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(user).where(eq(user.id, id));
    if (!before) throw new UserError("Ce salarié n’existe plus.");
    const cras = await tx.select({ id: cra.id }).from(cra).where(eq(cra.userId, id));
    const leaves = await tx.select({ id: leaveRequest.id }).from(leaveRequest).where(eq(leaveRequest.userId, id));
    if (cras.length + leaves.length > 0) {
      const from = erasableFrom(before, (await getCompany(tx)).retentionYears);
      if (!from)
        throw new UserError(
          "Ce salarié a des CRA ou des congés : la suppression effacerait l’historique. Désactivez-le plutôt.",
          "archive",
        );
      if (from > today()) throw new UserError(`Ses données doivent être conservées jusqu’au ${formatDate(from)}.`, "archive");
      await tx.delete(cra).where(eq(cra.userId, id));
      await tx.delete(leaveRequest).where(eq(leaveRequest.userId, id));
      // Le journal garde la trace des actions, sans plus rien dire de la personne.
      await tx
        .update(auditLog)
        .set({ before: null, after: null })
        .where(inArray(auditLog.entityId, [id, ...cras.map((c) => c.id), ...leaves.map((l) => l.id)]));
      await tx.update(auditLog).set({ actorName: "Compte effacé", ip: null }).where(eq(auditLog.actorId, id));
      await tx.delete(user).where(eq(user.id, id));
      await audit(tx, actor, "salarie.efface", "user", id, { after: { cra: cras.length, conges: leaves.length } });
      return;
    }
    if (before.role === "admin" && before.status === "active") await assertAnotherAdmin(tx, id);
    await tx.delete(user).where(eq(user.id, id));
    await audit(tx, actor, "salarie.supprime", "user", id, { before: { name: before.name, email: before.email } });
  });
}

/** Téléphone perdu : l'administrateur efface la 2FA, l'utilisateur la réactive. */
export async function resetTwoFactor(actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    await tx.delete(twoFactor).where(eq(twoFactor.userId, id));
    await tx.update(user).set({ twoFactorEnabled: false }).where(eq(user.id, id));
    await tx.delete(session).where(eq(session.userId, id));
    await audit(tx, actor, "2fa.effacee", "user", id);
  });
}

/* ---------- Profil ---------- */

export const updateOwnPhone = (actor: Actor, phone: string | null) =>
  db.update(user).set({ phone, updatedAt: new Date() }).where(eq(user.id, actor.id));

export async function changeOwnPassword(actor: Actor, sessionId: string, current: string, next: string) {
  const ctx = await auth.$context;
  const [row] = await db
    .select({ password: account.password, email: user.email })
    .from(account)
    .innerJoin(user, eq(user.id, account.userId))
    .where(and(eq(account.userId, actor.id), eq(account.providerId, "credential")));
  if (!row?.password || !(await ctx.password.verify({ hash: row.password, password: current })))
    throw new UserError("Le mot de passe actuel est incorrect.", "current");
  checkPassword(next, row.email);
  await db.transaction(async (tx) => {
    await writePassword(tx, actor.id, next);
    // Les autres appareils doivent se reconnecter.
    await tx.delete(session).where(and(eq(session.userId, actor.id), ne(session.id, sessionId)));
    await audit(tx, actor, "mot_de_passe.modifie", "user", actor.id);
  });
}

/** Droit d'accès et portabilité (RGPD, articles 15 et 20). */
export async function exportEmployee(actor: Actor, id: string) {
  const [u] = await db.select().from(user).where(eq(user.id, id));
  if (!u) return null;
  const { failedLogins: _f, lockedUntil: _l, ...profil } = u;
  const cras = await db.select().from(cra).where(eq(cra.userId, id)).orderBy(asc(cra.month));
  const entries = await db
    .select({
      craId: craEntry.craId,
      date: craEntry.date,
      minutes: craEntry.minutes,
      interne: craEntry.internal,
      mission: mission.name,
      client: client.name,
    })
    .from(craEntry)
    .innerJoin(cra, eq(cra.id, craEntry.craId))
    .leftJoin(mission, eq(mission.id, craEntry.missionId))
    .leftJoin(client, eq(client.id, mission.clientId))
    .where(eq(cra.userId, id))
    .orderBy(asc(craEntry.date));
  const notes = await db
    .select({ craId: craDayNote.craId, date: craDayNote.date, texte: craDayNote.text })
    .from(craDayNote)
    .innerJoin(cra, eq(cra.id, craDayNote.craId))
    .where(eq(cra.userId, id));
  const conges = await db
    .select({ conge: leaveRequest, type: leaveType.label })
    .from(leaveRequest)
    .innerJoin(leaveType, eq(leaveType.id, leaveRequest.typeId))
    .where(eq(leaveRequest.userId, id));
  const missions = await db
    .select({ mission: mission.name, client: client.name })
    .from(missionAssignment)
    .innerJoin(mission, eq(mission.id, missionAssignment.missionId))
    .innerJoin(client, eq(client.id, mission.clientId))
    .where(eq(missionAssignment.userId, id));
  const actions = await db.select().from(auditLog).where(eq(auditLog.actorId, id)).orderBy(asc(auditLog.at));
  const soldes = await db.select().from(leaveBalance).where(eq(leaveBalance.userId, id));
  await audit(db, actor, "donnees.exportees", "user", id);
  return {
    exportLe: new Date().toISOString(),
    profil,
    missions,
    soldes,
    conges: conges.map((l) => ({ ...l.conge, type: l.type })),
    cra: cras.map((c) => ({
      ...c,
      temps: entries.filter((e) => e.craId === c.id).map(({ craId: _, ...e }) => e),
      commentaires: notes.filter((n) => n.craId === c.id).map(({ craId: _, ...n }) => n),
    })),
    actions,
  };
}
