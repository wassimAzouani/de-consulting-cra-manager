import type { Metadata } from "next";
import { LeaveTypeButton } from "@/components/admin-forms";
import { PageHeader, Section, Tag } from "@/components/kit/core";
import { LeaveTabs } from "@/components/leave/tabs";
import { listLeaveTypes } from "@/server/services/settings";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Types d’absence" };

export default async function LeaveTypes() {
  await requireAdmin();
  const types = await listLeaveTypes();
  return (
    <>
      <PageHeader title="Congés de l’équipe" />
      <LeaveTabs current="/gestion/conges/types" />
      <Section title="Types d’absence" description="Ce que les salariés peuvent demander." action={<LeaveTypeButton />} className="max-w-3xl">
        <ul className="divide-y divide-border">
          {types.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div>
                <p className="flex flex-wrap items-center gap-2 font-semibold">{t.label}{t.active ? null : <Tag tone="sand">Désactivé</Tag>}</p>
                <p className="text-sm text-muted-foreground">{t.isAbsence ? "Bloque le CRA" : "Ne bloque pas le CRA"}{t.tracksBalance ? ", solde suivi" : ""}</p>
              </div>
              <LeaveTypeButton type={t} />
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
