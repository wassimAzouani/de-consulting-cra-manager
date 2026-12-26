import type { Metadata } from "next";
import { CompanyForm, LogoForm } from "@/components/admin-forms";
import { getCompany, logoUrl } from "@/server/services/settings";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Coordonnées et logo" };

export default async function CompanyIdentity() {
  await requireAdmin();
  const company = await getCompany();
  return (
    <>
      <CompanyForm company={company} part="identity" />
      <LogoForm logo={logoUrl(company)} />
    </>
  );
}
