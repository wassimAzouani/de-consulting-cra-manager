import type { Db } from "./db";
import { company, leaveType } from "./db/schema";

/** Données de référence, créées une seule fois. */
export async function seedReference(db: Db) {
  await db.insert(company).values({ id: 1 }).onConflictDoNothing();
  const existing = await db.select({ id: leaveType.id }).from(leaveType).limit(1);
  if (existing.length) return;
  await db.insert(leaveType).values([
    { label: "Congés payés", code: "CP", countMode: "ouvres", tracksBalance: true, position: 1 },
    { label: "RTT", code: "RTT", tracksBalance: true, position: 2 },
    { label: "Maladie", code: "MAL", position: 3 },
    { label: "Sans solde", code: "SS", position: 4 },
    { label: "Événement familial", code: "EF", position: 5 },
    { label: "Télétravail", code: "TT", isAbsence: false, active: false, position: 6 },
  ]);
}
