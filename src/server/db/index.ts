import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const store = globalThis as unknown as { __pool?: pg.Pool };

function pool(): pg.Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL n’est pas définie.");
  return (store.__pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 }));
}

type Database = NodePgDatabase<typeof schema>;
let instance: Database | undefined;

/** Connexion ouverte au premier usage : la construction de l'image n'a pas besoin de base. */
export const db: Database = new Proxy({} as Database, {
  get(_, prop) {
    instance ??= drizzle(pool(), { schema });
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type Db = Database | Tx;
export const closeDb = async () => {
  await store.__pool?.end();
  store.__pool = undefined;
  instance = undefined;
};
export { schema };
