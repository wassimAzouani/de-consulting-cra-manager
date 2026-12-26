import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CraTag, LinkButton, PageHeader, Section } from "@/components/kit/core";
import { LinkRow, RowTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/kit/table";
import { addMonths, formatDays, formatMonthTitle, monthOf, today, type ISOMonth } from "@/domain/dates";
import { listOwnSheets } from "@/server/services/cra";
import { firstMonth, monthToFill } from "@/server/services/home";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Mon CRA" };

export default async function OwnSheets() {
  const user = await requireUser();
  if (!user.tracksCra) redirect("/accueil");
  const [sheets, target] = await Promise.all([listOwnSheets(user.id), monthToFill(user)]);
  const now = monthOf(today());
  // Deux ans au plus : au-delà, seuls les CRA existants sont listés.
  const start = firstMonth(user.hireDate, sheets) ?? now;
  const months = new Set<ISOMonth>(sheets.map((s) => s.month));
  for (let m = now, i = 0; m >= start && i < 24; m = addMonths(m, -1), i++) {
    if (m >= (sheets.at(-1)?.month ?? now)) months.add(m);
  }
  months.add(now);
  const rows = [...months].sort().reverse();
  const years = Map.groupBy(rows, (m) => m.slice(0, 4));

  return (
    <>
      <PageHeader title="Mon CRA">
        <LinkButton href={`/cra/${addMonths(now, 1)}`}>Préparer {formatMonthTitle(addMonths(now, 1)).toLowerCase()}</LinkButton>
        <LinkButton href={`/cra/${target}`} variant="default">Ouvrir {formatMonthTitle(target).toLowerCase()}</LinkButton>
      </PageHeader>
      <div className="grid gap-4 lg:gap-6">
        {[...years].map(([year, list]) => (
          <Section key={year} title={year} look="open">
            <Table aria-label={`CRA de ${year}`}>
              <TableHeader className="sr-only">
                <TableRow><TableHead>Mois</TableHead><TableHead className="max-sm:hidden">Temps saisi</TableHead><TableHead>Statut</TableHead><TableHead>Ouvrir</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {list.map((m) => {
                  const s = sheets.find((x) => x.month === m);
                  return (
                    <LinkRow key={m}>
                      <TableCell className="w-full"><RowTitle href={`/cra/${m}`}><span className="block font-semibold">{formatMonthTitle(m)}</span>{s ? <span className="block text-sm text-muted-foreground sm:hidden">{formatDays(s.days)}</span> : null}</RowTitle></TableCell>
                      <TableCell className="tabular text-right whitespace-nowrap text-muted-foreground max-sm:hidden">{s ? formatDays(s.days) : ""}</TableCell>
                      <TableCell className="sm:min-w-40"><CraTag status={s?.status ?? "missing"} own /></TableCell>
                    </LinkRow>
                  );
                })}
              </TableBody>
            </Table>
          </Section>
        ))}
      </div>
    </>
  );
}
