import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClientButton, MissionButton, StateActions } from "@/components/admin-forms";
import { Empty, Face, Notice, PageHeader, Section, Tag } from "@/components/kit/core";
import { formatDate, formatNumber, today } from "@/domain/dates";
import { getClient, type MissionDetail } from "@/server/services/clients";
import { listEmployees } from "@/server/services/employees";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Client" };

const UUID = /^[0-9a-f-]{36}$/i;
const euros = (cents: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

function period(m: MissionDetail) {
  if (m.startDate && m.endDate) return `Du ${formatDate(m.startDate)} au ${formatDate(m.endDate)}`;
  if (m.startDate) return `Depuis le ${formatDate(m.startDate)}`;
  if (m.endDate) return `Jusqu’au ${formatDate(m.endDate)}`;
  return "Sans dates";
}

export default async function ClientPage({ params }: PageProps<"/gestion/clients/[id]">) {
  const { id } = await params;
  await requireAdmin();
  const client = UUID.test(id) ? await getClient(id) : null;
  if (!client) notFound();
  const people = (await listEmployees()).map((e) => ({ id: e.id, name: e.name }));
  const archived = Boolean(client.archivedAt);
  const missions = [...client.missions].sort((a, b) => Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt)));
  const now = today();
  return (
    <>
      <PageHeader title={client.name} back={{ href: "/gestion/clients", label: "Clients et missions" }}>
        <ClientButton client={client} label="Modifier" />
        <StateActions target="client" id={client.id} name={client.name} archived={archived} />
      </PageHeader>
      {archived ? <div className="mb-4"><Notice tone="sand" title="Client archivé">Plus aucun temps ne peut être saisi sur ses missions.</Notice></div> : null}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-6">
        <Section title="Missions" look="open" action={archived ? undefined : <MissionButton clientId={client.id} people={people} label="Nouvelle mission" />}>
          {missions.length ? (
            <ul className="grid gap-3">
              {missions.map((m) => {
                const facts = [
                  ["Période", period(m)],
                  ["TJM hors taxes", m.dailyRateCents === null ? null : euros(m.dailyRateCents)],
                  ["Jours vendus", m.soldDays === null ? null : formatNumber(m.soldDays)],
                  ["Bon de commande", m.purchaseOrder],
                ].filter((f): f is [string, string] => Boolean(f[1]));
                return (
                  <li key={m.id} className="card p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h3 className="flex flex-wrap items-center gap-2 text-lg">
                        {m.name}
                        {m.archivedAt ? <Tag tone="sand">Archivée</Tag> : m.endDate && m.endDate < now ? <Tag tone="cream">Terminée</Tag> : null}
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {m.archivedAt ? null : <MissionButton clientId={client.id} mission={m} people={people} label="Modifier" />}
                        <StateActions target="mission" id={m.id} name={m.name} archived={Boolean(m.archivedAt)} />
                      </div>
                    </div>
                    <dl className="mt-3 flex flex-wrap gap-x-9 gap-y-2">
                      {facts.map(([k, v]) => <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="tabular">{v}</dd></div>)}
                    </dl>
                    <div className="mt-4 border-t pt-4 text-sm">
                      <p className="mb-2 text-muted-foreground">Salariés affectés</p>
                      {m.members.length ? (
                        <ul className="flex flex-wrap gap-x-5 gap-y-2">{m.members.map((p) => <li key={p.id} className="flex items-center gap-2 font-medium"><Face name={p.name} size="sm" />{p.name}</li>)}</ul>
                      ) : <p>Aucun pour l’instant.</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <Empty title="Aucune mission">Une mission porte les dates, le tarif et les salariés affectés.</Empty>}
        </Section>
        <div className="grid gap-4 lg:gap-6">
          <Section title="Coordonnées" look="soft">
            <dl className="grid gap-3">
              {[["SIRET", client.siret], ["Adresse", client.address], ["Réception du CRA", client.reportEmail]].map(([k, v]) => (
                <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="break-words">{v ?? <span className="text-muted-foreground">Non renseigné</span>}</dd></div>
              ))}
            </dl>
            {client.notes ? <p className="mt-4 border-t border-border pt-4 text-sm whitespace-pre-wrap">{client.notes}</p> : null}
          </Section>
          <Section title="Contacts" look="soft">
            {client.contacts.length ? (
              <ul className="divide-y divide-border">
                {client.contacts.map((c) => (
                  <li key={c.id} className="py-3 first:pt-0 last:pb-0">
                    <p className="font-semibold">{c.name}</p>
                    {c.jobTitle ? <p className="text-sm text-muted-foreground">{c.jobTitle}</p> : null}
                    {c.email ? <p><a href={`mailto:${c.email}`} className="inline-flex min-h-6 items-center text-sm break-all text-coal underline">{c.email}</a></p> : null}
                    {c.phone ? <p><a href={`tel:${c.phone.replace(/\s/g, "")}`} className="inline-flex min-h-6 items-center text-sm text-coal underline">{c.phone}</a></p> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted-foreground">Aucun contact.</p>}
          </Section>
        </div>
      </div>
    </>
  );
}
