import { sql } from "drizzle-orm";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ etat: "ok" });
  } catch {
    return Response.json({ etat: "base indisponible" }, { status: 503 });
  }
}
