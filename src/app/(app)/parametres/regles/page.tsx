import type { Metadata } from "next";
import { CompanyForm } from "@/components/admin-forms";
import { Section, TextLink } from "@/components/kit/core";
import { getCompany } from "@/server/services/settings";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "CRA et conservation" };

export default async function CompanyRules() {
  await requireAdmin();
  const company = await getCompany();
  return (
    <>
      <CompanyForm company={company} part="rules" />
      <Section title="Absences et jours fériés" description="Les types d’absence et les jours fériés se règlent avec les congés de l’équipe.">
        <p className="flex flex-wrap gap-x-6 gap-y-2">
          <TextLink href="/gestion/conges/types">Types d’absence</TextLink>
          <TextLink href="/gestion/conges/jours-feries">Jours fériés</TextLink>
        </p>
      </Section>
    </>
  );
}
