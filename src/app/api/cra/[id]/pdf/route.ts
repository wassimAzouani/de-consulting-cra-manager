import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { cra, file } from "@/server/db/schema";
import { craFileName, renderCraPdf } from "@/server/pdf/render";
import { getSheetById } from "@/server/services/cra";
import { actorOf, requireUser } from "@/server/session";

/** PDF complet, ou limité à un client avec « ?client= ». */
export async function GET(request: Request, { params }: RouteContext<"/api/cra/[id]/pdf">) {
  const user = await requireUser();
  const id = z.uuid().safeParse((await params).id);
  const sheet = id.success ? await getSheetById(actorOf(user), id.data) : null;
  if (!sheet) return new Response("Introuvable", { status: 404 });

  const clientId = new URL(request.url).searchParams.get("client");
  const line = clientId ? sheet.lines.find((l) => l.clientId === clientId && sheet.entries[l.key]) : null;
  if (clientId && !line) return new Response("Introuvable", { status: 404 });

  let data: Buffer | undefined;
  if (!clientId && sheet.status === "approved") {
    // L'exemplaire figé à la validation fait foi.
    const [stored] = await db.select({ data: file.data }).from(cra).innerJoin(file, eq(file.id, cra.pdfFileId)).where(eq(cra.id, sheet.id!));
    data = stored?.data;
  }
  data ??= await renderCraPdf(sheet, clientId);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${craFileName(sheet, line?.context ?? null)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
