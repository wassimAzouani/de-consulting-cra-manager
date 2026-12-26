import type { ReactNode } from "react";
import { PageHeader } from "@/components/kit/core";
import { SettingsNav } from "@/components/settings-nav";
import { requireUser } from "@/server/session";

/**
 * Paramètres : à gauche le menu (mon compte, puis l'entreprise pour l'administrateur), à droite l'écran choisi.
 * Les types d'absence et les jours fériés sont dans « Congés de l'équipe ».
 */
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return (
    <>
      <PageHeader title="Paramètres" description={user.role === "admin" ? "Votre compte et les réglages de l’entreprise." : "Votre compte et sa sécurité."} />
      <div className="grid items-start gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
        <SettingsNav admin={user.role === "admin"} />
        <div className="grid max-w-3xl gap-4 lg:gap-6">{children}</div>
      </div>
    </>
  );
}
