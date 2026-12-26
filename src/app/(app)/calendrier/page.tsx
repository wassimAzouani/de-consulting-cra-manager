import { ChevronLeft, ChevronRight } from "@/components/icons";
import type { Metadata } from "next";
import { holidayList, Legend, TeamCalendar, weekDays } from "@/components/team-calendar";
import { Empty, LinkButton, PageHeader, Tabs } from "@/components/kit/core";
import { MonthPicker } from "@/components/kit/date";
import { UrlFilters, type Filter } from "@/components/url-filters";
import { addDays, addMonths, capitalize, daysOfMonth, firstDay, formatMonthTitle, formatRange, isISODate, isoWeek, monthOf, startOfWeek, today } from "@/domain/dates";
import { getCalendar, missionOptions } from "@/server/services/calendar";
import { listEmployees } from "@/server/services/employees";
import { listLeaveTypes } from "@/server/services/settings";
import { actorOf, requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Calendrier" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default async function CalendarPage({ searchParams }: PageProps<"/calendrier">) {
  const user = await requireUser();
  const actor = actorOf(user);
  const admin = user.role === "admin";
  const q = await searchParams;
  const now = today();
  const asked = one(q.date);
  const date = isISODate(asked) ? asked : now;
  const week = one(q.vue) === "semaine";
  const month = monthOf(date);
  const days = week ? weekDays(startOfWeek(date)) : daysOfMonth(month);
  const filter = { userId: one(q.salarie), clientId: one(q.client), missionId: one(q.mission), typeId: one(q.type) };

  const [{ rows, holidays }, missions, people, types] = await Promise.all([
    getCalendar(actor, days[0]!, days.at(-1)!, filter), missionOptions(actor), listEmployees(), admin ? listLeaveTypes() : [],
  ]);

  const link = (next: { date?: string; vue?: string }) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...q, ...next })) if (typeof v === "string" && v) p.set(k, v);
    return `/calendrier?${p}`;
  };
  const step = (n: number) => (week ? addDays(days[0]!, 7 * n) : firstDay(addMonths(month, n)));
  const clients = [...new Map(missions.map((m) => [m.clientId, m.clientName]))];
  const filters: Filter[] = [
    { name: "salarie", label: "Salarié", all: "Toute l’équipe", options: people.map((p) => ({ value: p.id, label: p.name })) },
    { name: "client", label: "Client", all: "Tous les clients", options: clients.map(([value, label]) => ({ value, label })) },
    { name: "mission", label: "Mission", all: "Toutes les missions", options: missions.filter((m) => !filter.clientId || m.clientId === filter.clientId).map((m) => ({ value: m.id, label: m.name })) },
    ...(admin ? [{ name: "type", label: "Type d’absence", all: "Tous les types", options: types.map((t) => ({ value: t.id, label: t.label })) }] : []),
  ];
  const title = week ? `Semaine ${isoWeek(days[0]!)}` : formatMonthTitle(month);

  return (
    <>
      <PageHeader title="Calendrier de l’équipe">
        <Tabs label="Échelle" items={[{ href: link({ vue: "" }), label: "Mois", active: !week }, { href: link({ vue: "semaine" }), label: "Semaine", active: week }]} />
      </PageHeader>
      <div className="mb-6"><UrlFilters filters={filters} /></div>
      <section className="card p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="-ml-2.5 flex items-center gap-1">
            <LinkButton href={link({ date: step(-1) })} scroll={false} variant="ghost" size="icon" aria-label={week ? "Semaine précédente" : "Mois précédent"}><ChevronLeft className="size-5" aria-hidden /></LinkButton>
            {week ? <h2 className="min-w-40 text-center text-lg">{title}</h2> : <h2><MonthPicker month={month} title={title} /></h2>}
            <LinkButton href={link({ date: step(1) })} scroll={false} variant="ghost" size="icon" aria-label={week ? "Semaine suivante" : "Mois suivant"}><ChevronRight className="size-5" aria-hidden /></LinkButton>
            {days.includes(now) ? null : <LinkButton href={link({ date: "" })} scroll={false} size="sm">Aujourd’hui</LinkButton>}
          </div>
          <Legend />
        </div>
        {week ? <p className="mb-3 text-sm text-muted-foreground">{capitalize(formatRange(days[0]!, days.at(-1)!))}</p> : null}
        {rows.length ? <TeamCalendar rows={rows} days={days} holidays={holidays} today={now} selfId={user.id} /> : <Empty title="Personne ne correspond à ces filtres">Effacez un filtre pour élargir la recherche.</Empty>}
        {Object.keys(holidays).length ? <p className="mt-4 text-sm text-muted-foreground">Jours fériés : {holidayList(holidays)}.</p> : null}
        {admin ? null : <p className="mt-2 text-sm text-muted-foreground">Le motif des absences de vos collègues n’est jamais affiché.</p>}
      </section>
    </>
  );
}
