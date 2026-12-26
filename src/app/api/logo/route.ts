import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { file } from "@/server/db/schema";
import { getCompany } from "@/server/services/settings";

export const dynamic = "force-dynamic";

/** Public : le logo figure sur la page de connexion. */
export async function GET() {
  const { logoFileId } = await getCompany();
  const [row] = logoFileId ? await db.select().from(file).where(eq(file.id, logoFileId)) : [];
  if (!row) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: { "Content-Type": row.mime, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
