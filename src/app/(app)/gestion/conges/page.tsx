import type { Metadata } from "next";
import { LeaveButton } from "@/components/leave/dialog";
import { AllLeaves, PendingLeaves } from "@/components/leave/list";
import { LeaveTabs } from "@/components/leave/tabs";
import { Empty, PageHeader, Section } from "@/components/kit/core";
import { UrlFilters } from "@/components/url-filters";
import { today } from "@/domain/dates";
import { listEmployees } from "@/server/services/employees";
import { holidayRecord } from "@/server/services/home";
import { checkLeave, listLeaves } from "@/server/services/leave";
import { listLeaveTypes } from "@/server/services/settings";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Congés de l’équipe" };

const STATUS = { approved: "Validés", refused: "Refusés", cancelled: "Annulés" } as const;
type Status = keyof typeof STATUS;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const PAGE = 100;

export default async function TeamLeaves({ searchParams }: PageProps<"/gestion/conges">) {
  const admin = await requireAdmin();
  const q = await searchParams;
  const status = one(q.statut);
  const statuses = status && status in STATUS ? [status as Status] : (Object.keys(STATUS) as Status[]);
  const [pending, treated, employees, types, holidays] = await Promise.all([
    listLeaves({ status: ["pending"] }),
    listLeaves({ userId: one(q.salarie), typeId: one(q.type), status: statuses }),
    listEmployees(), listLeaveTypes(), holidayRecord(),
  ]);
  const items = await Promise.all([...pending].reverse().map(async (leave) => ({ leave, check: await checkLeave(leave.userId, leave, { exceptId: leave.id }) })));
  const active = types.filter((t) => t.active);
  const shared = { types: active, holidays, today: today() };
  return (
    <>
      <PageHeader title="Congés de l’équipe">
        <LeaveButton {...shared} userId={admin.id} employees={employees.map((e) => ({ id: e.id, name: e.name }))} variant="outline" />
      </PageHeader>
      <LeaveTabs current="/gestion/conges" />
      <div className="grid gap-10">
        <Section title="À traiter" look="open">
          {items.length ? <PendingLeaves items={items} {...shared} /> : <Empty title="Aucune demande en attente">Les nouvelles demandes arrivent ici, avec le solde et les collègues déjà absents.</Empty>}
        </Section>
        <Section title="Déjà traités" look="open">
          <div className="mb-4">
            <UrlFilters
              filters={[
                { name: "salarie", label: "Salarié", all: "Tous les salariés", options: employees.map((e) => ({ value: e.id, label: e.name })) },
                { name: "type", label: "Type", all: "Tous les types", options: types.map((t) => ({ value: t.id, label: t.label })) },
                { name: "statut", label: "Statut", all: "Tous les statuts", options: Object.entries(STATUS).map(([value, label]) => ({ value, label })) },
              ]}
            />
          </div>
          {treated.length ? <AllLeaves leaves={treated.slice(0, PAGE)} {...shared} /> : <Empty title="Aucune absence ne correspond" />}
          {treated.length > PAGE ? <p className="mt-4 text-sm text-muted-foreground">Les {PAGE} plus récentes sont affichées sur {treated.length}. Filtrez par salarié pour voir les autres.</p> : null}
        </Section>
      </div>
    </>
  );
}
