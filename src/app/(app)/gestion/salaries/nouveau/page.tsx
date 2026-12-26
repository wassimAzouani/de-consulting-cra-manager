import type { Metadata } from "next";
import { EmployeeForm } from "@/components/admin-forms";
import { PageHeader } from "@/components/kit/core";
import { today } from "@/domain/dates";
import { listLeaveTypes } from "@/server/services/settings";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Nouveau salarié" };

export default async function NewEmployee() {
  await requireAdmin();
  const types = (await listLeaveTypes(true)).filter((t) => t.tracksBalance);
  return (
    <>
      <PageHeader title="Nouveau salarié" back={{ href: "/gestion/salaries", label: "Salariés" }} />
      <EmployeeForm balanceTypes={types} today={today()} />
    </>
  );
}
