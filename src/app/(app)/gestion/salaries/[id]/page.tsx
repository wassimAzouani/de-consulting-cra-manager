import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmployeeActions, EmployeeForm } from "@/components/admin-forms";
import { Balances } from "@/components/cards";
import { Face, LinkButton, Notice, PageHeader, Section } from "@/components/kit/core";
import { formatDate, today } from "@/domain/dates";
import { erasableFrom, getEmployee } from "@/server/services/employees";
import { getBalances } from "@/server/services/leave";
import { getCompany, listLeaveTypes } from "@/server/services/settings";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Fiche" };

export default async function EmployeePage({ params }: PageProps<"/gestion/salaries/[id]">) {
  const { id } = await params;
  const admin = await requireAdmin();
  const employee = await getEmployee(id);
  if (!employee) notFound();
  const [types, balances, { retentionYears }] = await Promise.all([listLeaveTypes(true), getBalances(id), getCompany()]);
  const until = erasableFrom(employee, retentionYears);
  const erasable = until !== null && until <= today();
  return (
    <>
      <PageHeader title={<span className="flex items-center gap-4"><Face name={employee.name} size="lg" />{employee.name}</span>} back={{ href: "/gestion/salaries", label: "Salariés" }}>
        {employee.isStaff ? <><LinkButton href={`/gestion/cra?mois=tous&salarie=${id}`}>Ses CRA</LinkButton><LinkButton href={`/gestion/conges?salarie=${id}`}>Ses congés</LinkButton></> : null}
      </PageHeader>
      <div className="mb-4 empty:hidden">
        {employee.status === "invited" ? <Notice title="Invitation en attente">Le compte sera actif dès que {employee.firstName} aura choisi son mot de passe.</Notice> : null}
        {employee.status === "left" ? <Notice tone="sand" title={employee.exitDate ? `A quitté l’entreprise le ${formatDate(employee.exitDate)}` : "Compte désactivé"}>{erasable ? `La durée de conservation est échue depuis le ${formatDate(until)}. Vous pouvez effacer ses données.` : until ? `Son historique reste consultable. Il pourra être effacé à partir du ${formatDate(until)}.` : "Son historique reste consultable."}</Notice> : null}
      </div>
      <div className="grid items-start gap-4 lg:gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <EmployeeForm key={employee.updatedAt.toISOString()} employee={employee} balanceTypes={types.filter((t) => t.tracksBalance)} today={today()} />
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:gap-6">
          {employee.isStaff ? <Section title="Solde actuel" look="soft"><Balances balances={balances} /></Section> : null}
          <Section title="Compte" look="soft"><EmployeeActions employee={employee} self={admin.id === id} erasable={erasable} today={today()} /></Section>
        </div>
      </div>
    </>
  );
}
