import { and, asc, count, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { audit, diff, type Actor } from "../audit";
import { db } from "../db";
import { client, clientContact, craEntry, mission, missionAssignment, user } from "../db/schema";
import { UserError } from "../errors";

export interface ContactInput {
  name: string;
  jobTitle: string | null;
  email: string | null;
  phone: string | null;
}
export interface ClientInput {
  name: string;
  siret: string | null;
  address: string | null;
  reportEmail: string | null;
  notes: string | null;
  contacts: ContactInput[];
}
export interface MissionInput {
  name: string;
  startDate: string | null;
  endDate: string | null;
  dailyRateCents: number | null;
  purchaseOrder: string | null;
  soldDays: number | null;
  memberIds: string[];
}

export const listClients = (archived: boolean) =>
  db
    .select({
      id: client.id,
      name: client.name,
      reportEmail: client.reportEmail,
      missions: sql<number>`(count(distinct ${mission.id}) filter (where ${mission.archivedAt} is null))::int`,
      people: sql<number>`(count(distinct ${missionAssignment.userId}) filter (where ${mission.archivedAt} is null))::int`,
    })
    .from(client)
    .leftJoin(mission, eq(mission.clientId, client.id))
    .leftJoin(missionAssignment, eq(missionAssignment.missionId, mission.id))
    .where(archived ? isNotNull(client.archivedAt) : isNull(client.archivedAt))
    .groupBy(client.id)
    .orderBy(asc(client.name));

export async function getClient(id: string) {
  const [row] = await db.select().from(client).where(eq(client.id, id));
  if (!row) return null;
  const contacts = await db
    .select()
    .from(clientContact)
    .where(eq(clientContact.clientId, id))
    .orderBy(asc(clientContact.position));
  const missions = await db.select().from(mission).where(eq(mission.clientId, id)).orderBy(asc(mission.name));
  const members = missions.length
    ? await db
        .select({ missionId: missionAssignment.missionId, id: user.id, name: user.name })
        .from(missionAssignment)
        .innerJoin(user, eq(user.id, missionAssignment.userId))
        .where(inArray(missionAssignment.missionId, missions.map((m) => m.id)))
        .orderBy(asc(user.name))
    : [];
  return {
    ...row,
    contacts,
    missions: missions.map((m) => ({ ...m, members: members.filter((x) => x.missionId === m.id) })),
  };
}
export type ClientDetail = NonNullable<Awaited<ReturnType<typeof getClient>>>;
export type MissionDetail = ClientDetail["missions"][number];

export async function saveClient(actor: Actor, id: string | null, input: ClientInput): Promise<string> {
  const { contacts, ...fields } = input;
  return db.transaction(async (tx) => {
    let clientId: string;
    if (id) {
      clientId = id;
      const [before] = await tx.select().from(client).where(eq(client.id, id));
      if (!before) throw new UserError("Ce client n’existe plus.");
      await tx.update(client).set(fields).where(eq(client.id, id));
      const known = await tx
        .select({ name: clientContact.name, jobTitle: clientContact.jobTitle, email: clientContact.email, phone: clientContact.phone })
        .from(clientContact).where(eq(clientContact.clientId, id)).orderBy(asc(clientContact.position));
      const next = contacts.map(({ name, jobTitle, email, phone }) => ({ name, jobTitle, email, phone }));
      const change = diff<Record<string, unknown>>({ ...before, contacts: known }, { ...fields, contacts: next });
      if (change) await audit(tx, actor, "client.modifie", "client", id, change);
      await tx.delete(clientContact).where(eq(clientContact.clientId, id));
    } else {
      const [row] = await tx.insert(client).values(fields).returning({ id: client.id });
      clientId = row!.id;
      await audit(tx, actor, "client.cree", "client", clientId, { after: fields });
    }
    if (contacts.length)
      await tx.insert(clientContact).values(contacts.map((c, position) => ({ ...c, position, clientId })));
    return clientId;
  });
}

export async function archiveClient(actor: Actor, id: string, archived: boolean) {
  await db.transaction(async (tx) => {
    await tx.update(client).set({ archivedAt: archived ? new Date() : null }).where(eq(client.id, id));
    await audit(tx, actor, archived ? "client.archive" : "client.restaure", "client", id);
  });
}

const HAS_CRA = "Des CRA y sont rattachés : la suppression effacerait l’historique. Archivez plutôt.";

export async function deleteClient(actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    const [used] = await tx
      .select({ n: count() })
      .from(craEntry)
      .innerJoin(mission, eq(mission.id, craEntry.missionId))
      .where(eq(mission.clientId, id));
    if (used!.n > 0) throw new UserError(HAS_CRA, "archive");
    await tx.delete(mission).where(eq(mission.clientId, id));
    const [before] = await tx.delete(client).where(eq(client.id, id)).returning();
    if (before) await audit(tx, actor, "client.supprime", "client", id, { before });
  });
}

export async function saveMission(
  actor: Actor,
  clientId: string,
  id: string | null,
  input: MissionInput,
): Promise<string> {
  const { memberIds: rawMembers, ...fields } = input;
  const memberIds = [...new Set(rawMembers)].sort();
  if (fields.startDate && fields.endDate && fields.endDate < fields.startDate)
    throw new UserError("La date de fin précède la date de début.", "endDate");
  return db.transaction(async (tx) => {
    let missionId: string;
    if (id) {
      missionId = id;
      const [before] = await tx
        .select()
        .from(mission)
        .where(and(eq(mission.id, id), eq(mission.clientId, clientId)));
      if (!before) throw new UserError("Cette mission n’existe plus.");
      const previous = await tx.select().from(missionAssignment).where(eq(missionAssignment.missionId, id));
      await tx.update(mission).set(fields).where(eq(mission.id, id));
      const change = diff({ ...before, memberIds: previous.map((a) => a.userId).sort() }, { ...fields, memberIds });
      if (change) await audit(tx, actor, "mission.modifiee", "mission", id, change);
      await tx.delete(missionAssignment).where(eq(missionAssignment.missionId, id));
    } else {
      const [row] = await tx.insert(mission).values({ ...fields, clientId }).returning({ id: mission.id });
      missionId = row!.id;
      await audit(tx, actor, "mission.creee", "mission", missionId, { after: input });
    }
    if (memberIds.length) await tx.insert(missionAssignment).values(memberIds.map((userId) => ({ missionId, userId })));
    return missionId;
  });
}

export async function archiveMission(actor: Actor, id: string, archived: boolean) {
  await db.transaction(async (tx) => {
    await tx.update(mission).set({ archivedAt: archived ? new Date() : null }).where(eq(mission.id, id));
    await audit(tx, actor, archived ? "mission.archivee" : "mission.restauree", "mission", id);
  });
}

export async function deleteMission(actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    const [used] = await tx.select({ n: count() }).from(craEntry).where(eq(craEntry.missionId, id));
    if (used!.n > 0) throw new UserError(HAS_CRA, "archive");
    const [before] = await tx.delete(mission).where(eq(mission.id, id)).returning();
    if (before) await audit(tx, actor, "mission.supprimee", "mission", id, { before });
  });
}
