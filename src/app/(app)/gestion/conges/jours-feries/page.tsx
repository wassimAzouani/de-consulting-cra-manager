import type { Metadata } from "next";
import { Holidays } from "@/components/admin-forms";
import { PageHeader, Section, Tabs } from "@/components/kit/core";
import { LeaveTabs } from "@/components/leave/tabs";
import { today, yearOf } from "@/domain/dates";
import { listHolidays } from "@/server/services/settings";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Jours fériés" };

export default async function PublicHolidays({ searchParams }: PageProps<"/gestion/conges/jours-feries">) {
  await requireAdmin();
  const now = yearOf(today());
  const asked = Number((await searchParams).annee);
  const years = [now, now + 1, now + 2];
  const year = years.includes(asked) ? asked : now;
  const holidays = await listHolidays(year);
  return (
    <>
      <PageHeader title="Congés de l’équipe" />
      <LeaveTabs current="/gestion/conges/jours-feries" />
      <Section
        title="Jours fériés" description="Un jour chômé ne se décompte pas d’un congé." className="max-w-3xl"
        action={<Tabs label="Année" items={years.map((y) => ({ href: `/gestion/conges/jours-feries?annee=${y}`, label: String(y), active: y === year }))} />}
      >
        <Holidays rows={holidays} />
      </Section>
    </>
  );
}
