import type { Db } from "./db";
import { auditLog } from "./db/schema";

export interface Actor {
  id: string;
  name: string;
  role: "admin" | "employee";
  ip?: string | null;
}

export const isAdmin = (a: Actor) => a.role === "admin";

export async function audit(
  db: Db,
  actor: Actor,
  action: string,
  entity: string,
  entityId: string,
  change: { before?: unknown; after?: unknown } = {},
) {
  await db.insert(auditLog).values({
    actorId: actor.id,
    actorName: actor.name,
    ip: actor.ip ?? null,
    action,
    entity,
    entityId,
    before: change.before ?? null,
    after: change.after ?? null,
  });
}

/** Ne garde que les champs réellement modifiés. */
export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>) {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const key of Object.keys(after)) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    b[key] = before[key];
    a[key] = after[key];
  }
  return Object.keys(a).length ? { before: b, after: a } : null;
}
