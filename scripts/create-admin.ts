import { and, eq } from "drizzle-orm";
import { createEmployee } from "../src/server/services/employees";
import { sendInvitation } from "../src/server/services/access";
import { closeDb, db } from "../src/server/db";
import { user } from "../src/server/db/schema";

/** Crée un administrateur et lui envoie son invitation : pnpm admin:create prenom nom adresse */
const [firstName, lastName, email] = process.argv.slice(2);
if (!firstName || !lastName || !email?.includes("@")) {
  console.error("Usage : pnpm admin:create <prénom> <nom> <adresse e-mail>");
  process.exit(1);
}
const system = { id: "systeme", name: "Installation", role: "admin" as const };
try {
  const address = email.trim().toLowerCase();
  // Relancé après un échec d'envoi : le compte existe déjà, seule l'invitation manque.
  const [waiting] = await db.select({ id: user.id }).from(user).where(and(eq(user.email, address), eq(user.status, "invited"), eq(user.role, "admin")));
  const id = waiting?.id ?? await createEmployee(system, {
    firstName, lastName, email: address, role: "admin", jobTitle: null, phone: null, hireDate: null,
    schedule: [1, 1, 1, 1, 1, 0, 0], entryUnit: "day", isStaff: false, tracksCra: false, balances: [],
  });
  await sendInvitation(id);
  console.log(`Invitation envoyée à ${email}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await closeDb();
}
