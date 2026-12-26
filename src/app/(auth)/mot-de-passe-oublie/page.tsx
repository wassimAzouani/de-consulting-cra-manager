import type { Metadata } from "next";
import { ResetRequestForm } from "@/components/auth-forms";
import { AuthHeading } from "@/components/auth-heading";

export const metadata: Metadata = { title: "Mot de passe oublié" };

export default function ForgotPage() {
  return (
    <>
      <AuthHeading title="Mot de passe oublié">Indiquez votre adresse e-mail : vous recevrez un lien pour en choisir un nouveau.</AuthHeading>
      <ResetRequestForm />
    </>
  );
}
