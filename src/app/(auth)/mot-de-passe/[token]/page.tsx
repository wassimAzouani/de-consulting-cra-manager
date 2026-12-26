import type { Metadata } from "next";
import { NewPasswordForm } from "@/components/auth-forms";
import { AuthHeading } from "@/components/auth-heading";
import { LinkButton } from "@/components/kit/core";
import { readToken } from "@/server/services/access";

export const metadata: Metadata = { title: "Choisir un mot de passe", referrer: "no-referrer" };

export default async function PasswordPage({ params }: PageProps<"/mot-de-passe/[token]">) {
  const { token } = await params;
  const access = await readToken(token);
  if (!access)
    return (
      <div className="grid">
        <AuthHeading title="Ce lien n’est plus valable">Il a expiré ou a déjà servi. Demandez un nouveau lien, ou une nouvelle invitation à votre administrateur.</AuthHeading>
        <LinkButton href="/mot-de-passe-oublie" variant="default" size="lg">Recevoir un nouveau lien</LinkButton>
      </div>
    );
  return (
    <>
      <AuthHeading title={access.kind === "invite" ? `Bienvenue ${access.firstName}` : "Nouveau mot de passe"}>
        Vous vous connecterez avec <strong className="font-semibold text-ink">{access.email}</strong>.
      </AuthHeading>
      <NewPasswordForm token={token} email={access.email} />
    </>
  );
}
