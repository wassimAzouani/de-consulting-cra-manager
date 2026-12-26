import type { Metadata } from "next";
import { Section } from "@/components/kit/core";
import { Devices, PasswordForm, TwoFactorCard } from "@/components/profile-forms";
import { listDevices } from "@/server/services/sessions";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Mot de passe et sécurité" };

export default async function Security() {
  const user = await requireUser();
  const devices = await listDevices(user.id, user.sessionId);
  return (
    <>
      <Section title="Mot de passe" description="Le changer déconnecte vos autres appareils."><PasswordForm /></Section>
      <Section title="Double authentification"><TwoFactorCard enabled={Boolean(user.twoFactorEnabled)} /></Section>
      <Section title="Appareils connectés" description="Les navigateurs où votre compte est ouvert en ce moment."><Devices devices={devices} /></Section>
    </>
  );
}
