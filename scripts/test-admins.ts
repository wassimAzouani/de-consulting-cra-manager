import { eq } from "drizzle-orm";
import { closeDb, db } from "../src/server/db";
import { user } from "../src/server/db/schema";
import { writePassword } from "../src/server/services/access";
import { createEmployee } from "../src/server/services/employees";
import { testAdmins } from "../src/server/two-factor";

/** Crée les administrateurs d'essai de TEST_ADMINS, actifs tout de suite, sans invitation. */
const PASSWORD = "demonstration-cra";
const system = { id: "systeme", name: "Essais", role: "admin" as const };
const emails = testAdmins();
if (emails.length === 0) {
  console.error("Rien à créer : renseignez TEST_ADMINS, sur ce poste seulement (APP_URL en localhost).");
  process.exitCode = 1;
}
for (const [i, email] of emails.entries()) {
  const [known] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (known) {
    console.log(`${email} existe déjà : rien n’a été changé.`);
    continue;
  }
  const id = await createEmployee(system, {
    firstName: "Admin", lastName: `Test ${i + 1}`, email, role: "admin", jobTitle: "Compte d’essai", phone: null, hireDate: null,
    schedule: [1, 1, 1, 1, 1, 0, 0], entryUnit: "day", isStaff: false, tracksCra: false, balances: [],
  });
  await db.transaction((tx) => writePassword(tx, id, PASSWORD));
  await db.update(user).set({ status: "active", emailVerified: true }).where(eq(user.id, id));
  console.log(`${email} créé.`);
}
await closeDb();
