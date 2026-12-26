import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, db } from "../src/server/db";
import { seedReference } from "../src/server/seed";

await migrate(db, { migrationsFolder: "./drizzle" });
await seedReference(db);
await closeDb();
console.log("Base à jour.");
