import { Building } from "@/components/icons";
import type { Metadata } from "next";
import { ClientButton } from "@/components/admin-forms";
import { Empty, PageHeader, Tabs } from "@/components/kit/core";
import { HiddenHead, LinkRow, RowTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/kit/table";
import { listClients } from "@/server/services/clients";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Clients et missions" };

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export default async function Clients({ searchParams }: PageProps<"/gestion/clients">) {
  await requireAdmin();
  const archived = (await searchParams).vue === "archives";
  const clients = await listClients(archived);
  return (
    <>
      <PageHeader title="Clients et missions">
        <Tabs label="Clients affichés" items={[{ href: "/gestion/clients", label: "En cours", active: !archived }, { href: "/gestion/clients?vue=archives", label: "Archivés", active: archived }]} />
        {clients.length || archived ? <ClientButton label="Nouveau client" /> : null}
      </PageHeader>
      {clients.length ? (
        <Table aria-label="Clients">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Client</TableHead>
              <TableHead className="text-right max-md:hidden">Missions</TableHead>
              <TableHead className="text-right max-md:hidden">Salariés</TableHead>
              <TableHead className="pl-10 max-lg:hidden">Réception du CRA</TableHead>
              <HiddenHead>Ouvrir</HiddenHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {clients.map((c) => (
              <LinkRow key={c.id}>
                <TableCell className="w-full max-w-0 md:max-w-80">
                  <RowTitle href={`/gestion/clients/${c.id}`}>
                    <span className="block truncate font-semibold md:py-1.5">{c.name}</span>
                    <span className="block text-sm text-muted-foreground md:hidden">{plural(c.missions, "mission")}, {plural(c.people, "salarié")}</span>
                  </RowTitle>
                </TableCell>
                <TableCell className="tabular text-right max-md:hidden">{c.missions}</TableCell>
                <TableCell className="tabular text-right max-md:hidden">{c.people}</TableCell>
                <TableCell className="max-w-72 truncate pl-10 text-muted-foreground max-lg:hidden">{c.reportEmail ?? "Non renseigné"}</TableCell>
              </LinkRow>
            ))}
          </TableBody>
        </Table>
      ) : archived ? (
        <Empty icon={Building} title="Aucun client archivé" />
      ) : (
        <Empty icon={Building} title="Ajoutez votre premier client" action={<ClientButton label="Nouveau client" />}>Puis créez ses missions et affectez-y vos salariés : elles apparaîtront aussitôt dans leur CRA.</Empty>
      )}
    </>
  );
}
