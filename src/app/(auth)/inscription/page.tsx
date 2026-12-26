import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { FirstAccountForm } from "@/components/auth-forms";
import { AuthHeading } from "@/components/auth-heading";
import { Notice } from "@/components/kit/core";
import { hasPendingFirstAccount, isFirstRun } from "@/server/services/access";

export const metadata: Metadata = { title: "Créer votre compte" };

/**
 * Première utilisation : l'entreprise crée ici son compte administrateur, le valide depuis l'e-mail reçu,
 * puis ajoute ses salariés depuis l'application. Ouverte tant qu'aucun compte n'est établi ;
 * ensuite, on entre sur invitation de l'administrateur.
 */
export default async function FirstAccountPage() {
  await connection();
  if (!(await isFirstRun())) redirect("/connexion");
  return (
    <>
      <AuthHeading title="Créez votre compte">Ce premier compte est celui de l’administrateur. Vous ajouterez ensuite vos salariés.</AuthHeading>
      {(await hasPendingFirstAccount()) ? (
        <div className="mb-(--auth-field)">
          <Notice title="Un compte attend sa validation">Ouvrez l’e-mail reçu et cliquez sur « Valider mon compte ». Rien reçu ? Recommencez ici : cette inscription remplacera la précédente.</Notice>
        </div>
      ) : null}
      <FirstAccountForm />
    </>
  );
}
