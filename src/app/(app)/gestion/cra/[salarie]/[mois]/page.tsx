import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CraEditor } from "@/components/cra/editor";
import { BackLink } from "@/components/kit/core";
import { addMonths, isISOMonth } from "@/domain/dates";
import { getPreviousEntries, getSheet, lastOpenMonth } from "@/server/services/cra";
import { actorOf, requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "CRA d’un salarié" };

export default async function ReviewSheet({ params }: PageProps<"/gestion/cra/[salarie]/[mois]">) {
  const { salarie, mois } = await params;
  const actor = actorOf(await requireAdmin());
  if (!isISOMonth(mois) || mois > lastOpenMonth()) notFound();
  const [sheet, previous] = await Promise.all([getSheet(actor, salarie, mois), getPreviousEntries(actor, salarie, mois)]);
  if (!sheet) notFound();
  const next = addMonths(mois, 1);
  return (
    <>
      <div className="mb-1 lg:hidden"><BackLink href={`/gestion/cra?mois=${mois}`}>CRA de l’équipe</BackLink></div>
      <CraEditor
        key={`${salarie}-${mois}`}
        sheet={sheet}
        previous={previous}
        review
        nav={{ previous: `/gestion/cra/${salarie}/${addMonths(mois, -1)}`, next: next > lastOpenMonth() ? null : `/gestion/cra/${salarie}/${next}` }}
        afterReview={`/gestion/cra?mois=${mois}`}
      />
    </>
  );
}
