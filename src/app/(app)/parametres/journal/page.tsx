import type { Metadata } from "next";
import { Empty, Section } from "@/components/kit/core";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/kit/table";
import { UrlFilters } from "@/components/url-filters";
import { formatDateTime } from "@/domain/dates";
import { JOURNAL_KINDS, listJournal, type JournalKind } from "@/server/services/journal";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Journal d’activité" };

const SHOWN = 100;

export default async function Journal({ searchParams }: PageProps<"/parametres/journal">) {
  await requireAdmin();
  const asked = (await searchParams).famille;
  const kind = typeof asked === "string" && asked in JOURNAL_KINDS ? (asked as JournalKind) : undefined;
  const { rows, more } = await listJournal(kind, SHOWN);
  return (
    <Section title="Journal d’activité" description="Qui a fait quoi, et quand. Les traces ne se modifient pas et ne s’effacent pas d’ici.">
      <div className="mb-4">
        <UrlFilters filters={[{ name: "famille", label: "Famille", all: "Toute l’activité", options: Object.entries(JOURNAL_KINDS).map(([value, k]) => ({ value, label: k.label })) }]} />
      </div>
      {rows.length ? (
        <Table aria-label="Journal d’activité">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Date</TableHead>
              <TableHead>Personne</TableHead>
              <TableHead>Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="tabular whitespace-nowrap text-muted-foreground">{formatDateTime(r.at)}</TableCell>
                <TableCell className="font-medium whitespace-nowrap text-ink">{r.who}</TableCell>
                <TableCell>{r.what}{r.about ? <span className="block text-sm text-muted-foreground">{r.about}</span> : null}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : <Empty title="Aucune activité ne correspond" />}
      {more ? <p className="mt-4 text-sm text-muted-foreground">Les {SHOWN} traces les plus récentes sont affichées. Choisissez une famille pour remonter plus loin.</p> : null}
    </Section>
  );
}
