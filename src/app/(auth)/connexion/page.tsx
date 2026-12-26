import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { AuthHeading } from "@/components/auth-heading";
import { Notice } from "@/components/kit/core";
import { isFirstRun } from "@/server/services/access";
import { getUser } from "@/server/session";

export const metadata: Metadata = { title: "Connexion" };

export default async function LoginPage({ searchParams }: PageProps<"/connexion">) {
  if (await getUser()) redirect("/accueil");
  if (await isFirstRun()) redirect("/inscription");
  const { motif } = await searchParams;
  return (
    <>
      <AuthHeading title="Bon retour">Connectez-vous pour retrouver votre espace.</AuthHeading>
      {motif === "valide" ? (
        <div className="mb-(--auth-field)"><Notice tone="mint" title="Votre compte est validé">Connectez-vous avec votre adresse e-mail et votre mot de passe.</Notice></div>
      ) : null}
      {motif === "inactivite" ? (
        <div className="mb-(--auth-field)"><Notice title="Vous avez été déconnecté">La session se ferme après 30 minutes sans activité.</Notice></div>
      ) : null}
      <LoginForm />
    </>
  );
}
