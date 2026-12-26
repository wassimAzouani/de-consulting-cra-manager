import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Balances } from "@/components/cards";
import { LeaveButton } from "@/components/leave/dialog";
import { OwnLeaves } from "@/components/leave/list";
import { Empty, PageHeader, Section } from "@/components/kit/core";
import { today } from "@/domain/dates";
import { holidayRecord } from "@/server/services/home";
import { getBalances, listLeaves } from "@/server/services/leave";
import { listLeaveTypes } from "@/server/services/settings";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Mes congés" };

export default async function OwnLeavesPage() {
  const user = await requireUser();
  if (!user.isStaff) redirect("/accueil");
  const [balances, leaves, types, holidays] = await Promise.all([getBalances(user.id), listLeaves({ userId: user.id }), listLeaveTypes(true), holidayRecord()]);
  return (
    <>
      <PageHeader title="Mes congés">
        <LeaveButton types={types} holidays={holidays} today={today()} userId={user.id} />
      </PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:gap-10 lg:gap-6">
        <Section title="Mes soldes" look="soft"><Balances balances={balances} /></Section>
        <Section title="Mes demandes" look="open">
          {leaves.length ? <OwnLeaves leaves={leaves} /> : (
            <Empty title="Aucune demande pour l’instant">Choisissez vos dates : le nombre de jours et le solde restant s’affichent avant l’envoi.</Empty>
          )}
        </Section>
      </div>
    </>
  );
}
