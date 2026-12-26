import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CraEditor } from "@/components/cra/editor";
import { addMonths, formatMonthTitle, isISOMonth, monthOf } from "@/domain/dates";
import { getPreviousEntries, getSheet, lastOpenMonth } from "@/server/services/cra";
import { actorOf, requireUser } from "@/server/session";

export async function generateMetadata({ params }: PageProps<"/cra/[mois]">): Promise<Metadata> {
  const { mois } = await params;
  return { title: isISOMonth(mois) ? `CRA ${formatMonthTitle(mois)}` : "CRA" };
}

export default async function OwnSheet({ params }: PageProps<"/cra/[mois]">) {
  const { mois } = await params;
  const user = await requireUser();
  if (!user.tracksCra) redirect("/accueil");
  const first = user.hireDate ? monthOf(user.hireDate) : null;
  if (!isISOMonth(mois) || mois > lastOpenMonth() || (first && mois < first)) notFound();
  const actor = actorOf(user);
  const [sheet, previous] = await Promise.all([getSheet(actor, user.id, mois), getPreviousEntries(actor, user.id, mois)]);
  if (!sheet) notFound();
  const before = addMonths(mois, -1);
  const after = addMonths(mois, 1);
  return (
    <CraEditor
      key={mois}
      sheet={sheet}
      previous={previous}
      nav={{ previous: first && before < first ? null : `/cra/${before}`, next: after > lastOpenMonth() ? null : `/cra/${after}` }}
    />
  );
}
