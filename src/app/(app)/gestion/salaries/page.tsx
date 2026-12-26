import { Plus, Users } from "@/components/icons";
import type { Metadata } from "next";
import { Empty, LinkButton, PageHeader, Person, Section, Tabs, Tag } from "@/components/kit/core";
import { HiddenHead, LinkRow, RowTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/kit/table";
import { today } from "@/domain/dates";
import { describeSchedule } from "@/domain/leave";
import { erasableFrom, listAccounts } from "@/server/services/employees";
import { getCompany } from "@/server/services/settings";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Salariés" };

export default async function Employees({ searchParams }: PageProps<"/gestion/salaries">) {
  const me = await requireAdmin();
  const left = (await searchParams).vue === "partis";
  const [accounts, { retentionYears }] = await Promise.all([listAccounts(left), getCompany()]);
  const people = accounts.filter((p) => p.isStaff);
  const managers = accounts.filter((p) => !p.isStaff);
  const expired = (p: (typeof accounts)[number]) => (erasableFrom(p, retentionYears) ?? "9999") <= today();
  return (
    <>
      <PageHeader title="Salariés">
        <Tabs label="Salariés affichés" items={[{ href: "/gestion/salaries", label: "En poste", active: !left }, { href: "/gestion/salaries?vue=partis", label: "Partis", active: left }]} />
        <LinkButton href="/gestion/salaries/nouveau" variant="default"><Plus aria-hidden /> Nouveau salarié</LinkButton>
      </PageHeader>
      {people.length ? (
        <Table aria-label="Salariés">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Salarié</TableHead>
              <TableHead className="max-md:hidden">Adresse e-mail</TableHead>
              <TableHead className="max-lg:hidden">Temps de travail</TableHead>
              <TableHead><span className="sr-only">Particularité</span></TableHead>
              <HiddenHead>Ouvrir</HiddenHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.map((p) => (
              <LinkRow key={p.id}>
                <TableCell className="w-full max-w-0 md:w-auto md:max-w-64">
                  <RowTitle href={`/gestion/salaries/${p.id}`}><Person name={p.name} detail={p.jobTitle ?? "Poste non renseigné"} /></RowTitle>
                </TableCell>
                <TableCell className="max-w-64 truncate max-md:hidden">{p.email}</TableCell>
                <TableCell className="max-w-56 truncate text-muted-foreground max-lg:hidden">{describeSchedule(p.schedule)}</TableCell>
                <TableCell className="text-right">
                  {expired(p) ? <Tag tone="cream">Conservation échue</Tag> : p.status === "invited" ? <Tag tone="cream">Invitation envoyée</Tag> : p.role === "admin" ? <Tag tone="sand">Administrateur</Tag> : null}
                </TableCell>
              </LinkRow>
            ))}
          </TableBody>
        </Table>
      ) : <Empty icon={Users} title={left ? "Aucun départ enregistré" : "Aucun salarié pour l’instant"}>{left ? null : "Ajoutez votre premier salarié : il recevra son invitation par e-mail."}</Empty>}
      {managers.length ? (
        <div className="mt-10">
          <Section title="Administrateurs" look="open">
            <p className="mb-4 text-sm text-muted-foreground">Ils gèrent l’application sans faire partie des salariés : ni CRA, ni congés, ni calendrier.</p>
            <Table aria-label="Administrateurs">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Administrateur</TableHead>
                  <TableHead className="max-md:hidden">Adresse e-mail</TableHead>
                  <TableHead><span className="sr-only">Particularité</span></TableHead>
                  <HiddenHead>Ouvrir</HiddenHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {managers.map((p) => (
                  <LinkRow key={p.id}>
                    <TableCell className="w-full max-w-0 md:w-auto md:max-w-64">
                      <RowTitle href={`/gestion/salaries/${p.id}`}><Person name={p.name} detail={p.jobTitle ?? "Administrateur"} /></RowTitle>
                    </TableCell>
                    <TableCell className="max-w-64 truncate max-md:hidden">{p.email}</TableCell>
                    <TableCell className="text-right">
                      {expired(p) ? <Tag tone="cream">Conservation échue</Tag> : p.status === "invited" ? <Tag tone="cream">Invitation envoyée</Tag> : p.id === me.id ? <Tag tone="sand">Vous</Tag> : null}
                    </TableCell>
                  </LinkRow>
                ))}
              </TableBody>
            </Table>
          </Section>
        </div>
      ) : null}
    </>
  );
}
