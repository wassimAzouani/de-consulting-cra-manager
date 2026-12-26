import { exportEmployee } from "@/server/services/employees";
import { actorOf, requireUser } from "@/server/session";

/** Export RGPD : l'administrateur pour tous, chacun pour soi. */
export async function GET(_: Request, { params }: RouteContext<"/api/salaries/[id]/export">) {
  const user = await requireUser();
  const { id } = await params;
  const data = user.role === "admin" || id === user.id ? await exportEmployee(actorOf(user), id) : null;
  if (!data) return new Response("Introuvable", { status: 404 });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="donnees-personnelles.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
