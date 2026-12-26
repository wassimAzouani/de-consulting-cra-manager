import type { Metadata } from "next";
import { AnchorButton, Face, Section, TextLink } from "@/components/kit/core";
import { PhoneForm } from "@/components/profile-forms";
import { formatDate } from "@/domain/dates";
import { describeSchedule } from "@/domain/leave";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Profil" };

export default async function Profile() {
  const user = await requireUser();
  const facts = [
    ["Adresse e-mail", user.email],
    ["Poste", user.jobTitle],
    ...(user.isStaff ? [["Date d’entrée", user.hireDate ? formatDate(user.hireDate) : null], ["Temps de travail", describeSchedule(user.schedule)]] : []),
  ];
  return (
    <>
      <Section title="Profil">
        <p className="mb-6 flex items-center gap-4">
          <Face name={user.name} admin={user.role === "admin"} size="lg" className="size-14" />
          <span className="min-w-0">
            <span className="figure block truncate text-xl text-ink">{user.name}</span>
            <span className="block text-sm text-muted-foreground">{user.role === "admin" ? "Administrateur" : "Salarié"}</span>
          </span>
        </p>
        <dl className="mb-6 grid gap-4 sm:grid-cols-2">
          {facts.map(([k, v]) => <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="break-words">{v ?? "Non renseigné"}</dd></div>)}
        </dl>
        <PhoneForm phone={user.phone} />
        {user.role === "admin"
          ? <p className="mt-4"><TextLink href={`/gestion/salaries/${user.id}`}>Modifier mes autres informations</TextLink></p>
          : <p className="mt-4 text-sm text-muted-foreground">Une autre information à corriger ? Adressez-vous à l’administrateur.</p>}
      </Section>
      <Section title="Mes données personnelles" description="Tout ce que l’application conserve sur vous : identité, comptes rendus, congés et soldes.">
        <AnchorButton href={`/api/salaries/${user.id}/export`} download>Télécharger mes données</AnchorButton>
      </Section>
    </>
  );
}
