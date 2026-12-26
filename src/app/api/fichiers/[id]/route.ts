import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { file } from "@/server/db/schema";
import { actorOf, requireUser } from "@/server/session";

/** Justificatifs : l'intéressé et l'administrateur seulement. Chaque consultation par un tiers est tracée. */
export async function GET(_: Request, { params }: RouteContext<"/api/fichiers/[id]">) {
  const user = await requireUser();
  const id = z.uuid().safeParse((await params).id);
  const [row] = id.success ? await db.select().from(file).where(and(eq(file.id, id.data), eq(file.kind, "leave_attachment"))) : [];
  if (!row || (user.role !== "admin" && row.ownerId !== user.id)) return new Response("Introuvable", { status: 404 });
  if (row.ownerId !== user.id) await audit(db, actorOf(user), "justificatif.consulte", "file", row.id);
  return new Response(new Uint8Array(row.data), {
    headers: {
      "Content-Type": row.mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.name)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
