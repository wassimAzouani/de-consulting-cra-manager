import type { Metadata } from "next";
import { VerifyAccountForm } from "@/components/auth-forms";
import { AuthHeading } from "@/components/auth-heading";
import { LinkButton } from "@/components/kit/core";
import { readToken } from "@/server/services/access";

export const metadata: Metadata = { title: "Valider votre compte", referrer: "no-referrer" };

/** Page ouverte depuis l'e-mail de validation du premier compte. */
export default async function VerifyPage({ params }: PageProps<"/validation/[token]">) {
  const { token } = await params;
  const access = await readToken(token, true);
  if (!access)
    return (
      <div className="grid">
        <AuthHeading title="Ce lien n’est plus valable">Il a expiré ou a déjà servi. Si votre compte est validé, connectez-vous ; sinon, recommencez l’inscription.</AuthHeading>
        <LinkButton href="/connexion" variant="default" size="lg">Aller à la connexion</LinkButton>
      </div>
    );
  return (
    <>
      <AuthHeading title={`Bienvenue ${access.firstName}`}>
        Validez votre compte pour entrer dans l’application. Vous vous connecterez avec <strong className="font-semibold text-ink">{access.email}</strong>.
      </AuthHeading>
      <VerifyAccountForm token={token} />
    </>
  );
}
