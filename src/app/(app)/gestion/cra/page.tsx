import type { Metadata } from "next";
import { CraTag, Empty, LinkButton, PageHeader, Person } from "@/components/kit/core";
import { HiddenHead, LinkRow, RowTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/kit/table";
import { UrlFilters } from "@/components/url-filters";
import { addMonths, formatDays, formatMonthTitle, isISOMonth } from "@/domain/dates";
import { lastOpenMonth, listSheets, nextToReview, type ListStatus } from "@/server/services/cra";
import { listClients } from "@/server/services/clients";
import { listEmployees } from "@/server/services/employees";
import { collectedMonth } from "@/server/services/home";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "CRA de l’équipe" };

const STATUS = [
  { value: "attente", label: "Non soumis" },
  { value: "submitted", label: "À valider" },
  { value: "approved", label: "Validés" },
  { value: "rejected", label: "À corriger" },
];
const WAITING: ListStatus[] = ["missing", "draft", "rejected"];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default async function TeamSheets({ searchParams }: PageProps<"/gestion/cra">) {
  await requireAdmin();
  const q = await searchParams;
  const asked = one(q.mois);
  const current = await collectedMonth();
  const month = asked === "tous" ? null : isISOMonth(asked) ? asked : current;
  const status = one(q.statut);
  const [all, next, employees, left, clients] = await Promise.all([
    listSheets({ month, userId: one(q.salarie), clientId: one(q.client) }), nextToReview(), listEmployees(), listEmployees(true), listClients(false),
  ]);
  const rows = status === "attente" ? all.filter((r) => WAITING.includes(r.status)) : status ? all.filter((r) => r.status === status) : all;
  const months = Array.from({ length: 25 }, (_, i) => addMonths(lastOpenMonth(), -i));

  return (
    <>
      <PageHeader title="CRA de l’équipe">
        {next ? <LinkButton href={`/gestion/cra/${next.userId}/${next.month}`} variant="default">Valider les CRA soumis</LinkButton> : null}
      </PageHeader>
      <div className="mb-4">
        <UrlFilters
          filters={[
            { name: "mois", label: "Mois", fallback: current, options: [{ value: "tous", label: "Tous les mois" }, ...months.map((m) => ({ value: m, label: formatMonthTitle(m) }))] },
            { name: "salarie", label: "Salarié", all: "Tous les salariés", options: [...employees, ...left].map((e) => ({ value: e.id, label: e.name })) },
            { name: "client", label: "Client", all: "Tous les clients", options: clients.map((c) => ({ value: c.id, label: c.name })) },
            { name: "statut", label: "Statut", all: "Tous les statuts", options: STATUS },
          ]}
        />
      </div>
      {rows.length ? (
        <Table aria-label="CRA de l’équipe">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Salarié</TableHead>
              <TableHead className="max-md:hidden">Mois</TableHead>
              <TableHead className="max-lg:hidden">Clients</TableHead>
              <TableHead className="text-right max-md:hidden">Temps saisi</TableHead>
              <TableHead>Statut</TableHead>
              <HiddenHead>Ouvrir</HiddenHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <LinkRow key={`${r.userId}-${r.month}`}>
                <TableCell className="w-full max-w-0 md:w-auto md:max-w-64">
                  <RowTitle href={`/gestion/cra/${r.userId}/${r.month}`}>
                    <Person name={r.userName} detail={<span className="md:hidden">{[month ? null : formatMonthTitle(r.month), r.id ? formatDays(r.days) : null].filter(Boolean).join(", ")}</span>} />
                  </RowTitle>
                </TableCell>
                <TableCell className="whitespace-nowrap max-md:hidden">{formatMonthTitle(r.month)}</TableCell>
                <TableCell className="max-w-72 truncate text-muted-foreground max-lg:hidden">{r.clients.join(", ")}</TableCell>
                <TableCell className="tabular text-right whitespace-nowrap max-md:hidden">{r.id ? formatDays(r.days) : ""}</TableCell>
                <TableCell><CraTag status={r.status} /></TableCell>
              </LinkRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <Empty title="Aucun CRA ne correspond">Changez de mois ou effacez les filtres.</Empty>
      )}
    </>
  );
}
