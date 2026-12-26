import "server-only";
import { and, eq, lt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Actor } from "./audit";
import { auth } from "./auth";
import { db } from "./db";
import { session as sessionTable, user as userTable } from "./db/schema";

export const IDLE_MINUTES = 30;

export type CurrentUser = typeof userTable.$inferSelect & { sessionId: string; ip: string | null };

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? null;
}

/** Utilisateur connecté, ou null. Coupe la session après 30 minutes sans activité. */
export const getUser = cache(async (): Promise<CurrentUser | null> => {
  // `cookies()` et non l'en-tête : après une action qui renouvelle la session (2FA),
  // lui seul porte déjà le nouveau jeton quand la page se redessine.
  const current = await auth.api.getSession({ headers: new Headers({ cookie: (await cookies()).toString() }) });
  if (!current) return null;
  const [row] = await db
    .select({ user: userTable, lastActiveAt: sessionTable.lastActiveAt })
    .from(sessionTable)
    .innerJoin(userTable, eq(userTable.id, sessionTable.userId))
    .where(eq(sessionTable.id, current.session.id));
  if (!row || row.user.status !== "active") return null;

  const idle = Date.now() - row.lastActiveAt.getTime();
  if (idle > IDLE_MINUTES * 60_000) {
    await db.delete(sessionTable).where(eq(sessionTable.id, current.session.id));
    return null;
  }
  if (idle > 60_000) {
    await db
      .update(sessionTable)
      .set({ lastActiveAt: new Date() })
      .where(and(eq(sessionTable.id, current.session.id), lt(sessionTable.lastActiveAt, new Date(Date.now() - 60_000))));
  }
  return { ...row.user, sessionId: current.session.id, ip: await clientIp() };
});

/** Garde de toutes les pages et actions. */
export async function requireUser(): Promise<CurrentUser> {
  return (await getUser()) ?? redirect("/connexion");
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/accueil");
  return user;
}

export const actorOf = (u: CurrentUser): Actor => ({ id: u.id, name: u.name, role: u.role, ip: u.ip });
