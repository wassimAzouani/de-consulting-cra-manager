import { and, count, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Roles } from "@/components/avatar";
import { Shell } from "@/components/shell";
import { db } from "@/server/db";
import { cra, leaveRequest, user as account } from "@/server/db/schema";
import { listClients } from "@/server/services/clients";
import { listAccounts } from "@/server/services/employees";
import { getCompany, logoUrl } from "@/server/services/settings";
import { IDLE_MINUTES, requireUser } from "@/server/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const admin = user.role === "admin";
  const [company, admins, cras, leaves, people, clients] = await Promise.all([
    getCompany(),
    // Les administrateurs portent un avatar à part, partout où une personne apparaît.
    db.select({ name: account.name }).from(account).where(eq(account.role, "admin")),
    admin ? db.select({ n: count() }).from(cra).where(eq(cra.status, "submitted")) : [],
    admin ? db.select({ n: count() }).from(leaveRequest).where(and(eq(leaveRequest.status, "pending"))) : [],
    // La recherche de la barre du haut ouvre ces fiches : réservées à l'administrateur.
    admin ? listAccounts() : [],
    admin ? listClients(false) : [],
  ]);
  const sidebarOpen = (await cookies()).get("sidebar_state")?.value !== "false";
  return (
    <Roles admins={admins.map((a) => a.name)}>
    <Shell
      sidebarOpen={sidebarOpen}
      user={{ name: user.name, admin, staff: user.isStaff, tracksCra: user.tracksCra }}
      company={{ name: company.name, logo: logoUrl(company) }}
      counts={{ cra: cras[0]?.n ?? 0, leave: leaves[0]?.n ?? 0 }}
      directory={{ people: people.map((p) => ({ id: p.id, name: p.name, staff: p.isStaff })), clients: clients.map((c) => ({ id: c.id, name: c.name })) }}
      idleMinutes={IDLE_MINUTES}
    >
      {children}
    </Shell>
    </Roles>
  );
}
