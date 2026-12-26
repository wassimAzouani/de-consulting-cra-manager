import "server-only";
import { and, desc, eq, gt, ne } from "drizzle-orm";
import { audit, type Actor } from "../audit";
import { db } from "../db";
import { session } from "../db/schema";
import { IDLE_MINUTES } from "../session";

export interface Device {
  id: string;
  /** L'appareil d'où l'on regarde la liste. */
  current: boolean;
  /** « Chrome sur Windows », ou « Appareil inconnu ». */
  label: string;
  lastActiveAt: string;
  createdAt: string;
}

const BROWSERS: [RegExp, string][] = [[/Edg\//, "Edge"], [/OPR\//, "Opera"], [/Firefox\//, "Firefox"], [/Chrome\//, "Chrome"], [/Safari\//, "Safari"]];
const SYSTEMS: [RegExp, string][] = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "Mac"], [/Linux/, "Linux"]];
const describe = (agent: string | null) => {
  const browser = BROWSERS.find(([re]) => re.test(agent ?? ""))?.[1];
  const system = SYSTEMS.find(([re]) => re.test(agent ?? ""))?.[1];
  return browser && system ? `${browser} sur ${system}` : (browser ?? system ?? "Appareil inconnu");
};

/** Sessions encore ouvertes : une session inactive depuis plus de 30 minutes est coupée à sa prochaine requête, elle ne compte plus. */
export async function listDevices(userId: string, currentId: string): Promise<Device[]> {
  const rows = await db
    .select({ id: session.id, userAgent: session.userAgent, lastActiveAt: session.lastActiveAt, createdAt: session.createdAt })
    .from(session)
    .where(and(eq(session.userId, userId), gt(session.expiresAt, new Date()), gt(session.lastActiveAt, new Date(Date.now() - IDLE_MINUTES * 60_000))))
    .orderBy(desc(session.lastActiveAt));
  return rows
    .map((r) => ({ id: r.id, current: r.id === currentId, label: describe(r.userAgent), lastActiveAt: r.lastActiveAt.toISOString(), createdAt: r.createdAt.toISOString() }))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

/** Ferme toutes les sessions de la personne, sauf celle d'où elle le demande. */
export async function signOutOthers(actor: Actor, currentId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(session).where(and(eq(session.userId, actor.id), ne(session.id, currentId)));
    await audit(tx, actor, "sessions.fermees", "user", actor.id);
  });
}
