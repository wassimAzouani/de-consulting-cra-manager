import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Count } from "@/components/home/blocks";
import { Balances, Delta, Hero, Kpi, Kpis, Leaf, Lines, ON_NIGHT, Quiet, WAITING, type KpiTone } from "@/components/home/figures";
import { Band, Panel } from "@/components/home/panel";
import { HomeNav, MonthSwitch } from "@/components/home/nav";
import { Beach, CalendarDays, Luggage, TrendDown, TrendUp } from "@/components/icons";
import { Trend, type TrendPoint } from "@/components/home/trend";
import { LeaveButton } from "@/components/leave/dialog";
import { CraTag, Face, LinkButton, Notice, PageHeader, Person, Section, TextLink } from "@/components/kit/core";
import { HiddenHead, LinkRow, RowTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/kit/table";
import {
  addMonths, capitalize, dayOfMonth, diffDays, firstDay, formatDateLong, formatDays, formatMonthTitle, formatNumber, formatRange, isISODate, isISOMonth, lastDay, monthName, monthOf, MONTHS_SHORT, ofMonth, today,
  type ISODate, type ISOMonth,
} from "@/domain/dates";
import { getSheet, listOwnSheets, listSheets, sheetTotals, type ListStatus } from "@/server/services/cra";
import { collectedMonth, dueText, holidayRecord, monthToFill } from "@/server/services/home";
import { activity, activitySpan, type ActivityPoint, type ActivityStep } from "@/server/services/insights";
import { getBalances, listLeaves, upcomingLeaves, type Balance } from "@/server/services/leave";
import { getCompany, listLeaveTypes } from "@/server/services/settings";
import { actorOf, requireUser, type CurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "Accueil" };

/**
 * Accueil en trois rangées : la carte d'avancement du mois (vert profond, une moitié) et deux tuiles de chiffres clés ;
 * le graphique des jours saisis (deux tiers) à côté d'une liste courte (un tiers) ; puis un tableau.
 * Douze colonnes quand la place le permet, une seule en dessous.
 */
const PAGE = "grid grid-cols-1 gap-4 @5xl:grid-cols-12 @5xl:gap-5";
const HALF = "@5xl:col-span-6";
const WIDE = "@5xl:col-span-8";
const SIDE = "flex flex-col @5xl:col-span-4";
const FULL = "col-span-full flex flex-col";
/** Lignes montrées dans la liste courte ; le reste est derrière le lien de l'en-tête. */
const SHOWN = 4;

/** Dans combien de temps commence une absence, en deux ou trois mots. */
const soon = (now: ISODate, start: ISODate, end: ISODate) => {
  const wait = diffDays(now, start);
  return wait > 1 ? `Dans ${wait} jours` : wait === 1 ? "Demain" : end >= now ? "En cours" : "Déjà passée";
};
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
/** « 3 janv. » */
const shortDay = (d: ISODate) => `${dayOfMonth(d) === 1 ? "1er" : dayOfMonth(d)} ${MONTHS_SHORT[Number(d.slice(5, 7)) - 1]}`;
/** « 4 au 8 janv. », « 28 déc. au 4 janv. », « 13 janv. » */
const shortRange = (a: ISODate, b: ISODate) => (a === b ? shortDay(a) : a.slice(0, 7) === b.slice(0, 7) ? `${dayOfMonth(a) === 1 ? "1er" : dayOfMonth(a)} au ${shortDay(b)}` : `${shortDay(a)} au ${shortDay(b)}`);
const firstNames = (names: string[]) => new Intl.ListFormat("fr", { type: "conjunction" }).format(names.map((n) => n.trim().split(/\s+/)[0]!));
const Grid = ({ children }: { children: ReactNode }) => <div className="@container"><div className={PAGE}>{children}</div></div>;
const hello = (user: CurrentUser) => ({ title: `Bonjour ${user.firstName}`, description: capitalize(formatDateLong(today())) });

/* ---------- Période du graphique ---------- */

interface Span { from: ISODate; to: ISODate; custom: boolean }
/** Période demandée dans l'adresse (`?du=…&au=…`, trois ans au plus) ; à défaut, les six derniers mois. */
function readSpan(du: string | undefined, au: string | undefined): Span {
  if (isISODate(du) && isISODate(au) && du <= au && diffDays(du, au) <= 1100) return { from: du, to: au, custom: true };
  const now = monthOf(today());
  return { from: firstDay(addMonths(now, -5)), to: lastDay(now), custom: false };
}
const UNITS = { day: "jour", week: "semaine", month: "mois" } as const;
/** Les points du service, avec leurs libellés. */
function trendPoints(step: ActivityStep, points: ActivityPoint[]): TrendPoint[] {
  const years = new Set(points.map((p) => p.from.slice(0, 4))).size > 1;
  return points.map((p) => {
    const whole = step === "month" && p.from === firstDay(monthOf(p.from)) && p.to === lastDay(monthOf(p.to));
    return {
      key: p.from,
      tick: step === "month" ? `${MONTHS_SHORT[Number(p.from.slice(5, 7)) - 1]}${years ? ` ${p.from.slice(2, 4)}` : ""}` : shortDay(p.from),
      title: step === "day" ? capitalize(formatDateLong(p.from)) : whole ? formatMonthTitle(monthOf(p.from)) : step === "week" ? `Semaine ${formatRange(p.from, p.to)}` : capitalize(formatRange(p.from, p.to)),
      worked: p.worked, absent: p.absent, open: p.open,
    };
  });
}

export default async function Home({ searchParams }: PageProps<"/accueil">) {
  const user = await requireUser();
  const q = await searchParams;
  const span = readSpan(one(q.du), one(q.au));
  return user.role === "admin" ? <AdminHome user={user} asked={one(q.mois)} span={span} /> : <EmployeeHome user={user} span={span} />;
}

/* ---------- Administrateur ---------- */

/** Ordre du tableau : ce qui attend une décision, puis ce qui manque, puis ce qui est fait. */
const RANK: Record<ListStatus, number> = { submitted: 0, rejected: 1, draft: 2, missing: 3, approved: 4 };

async function AdminHome({ user, asked, span }: { user: CurrentUser; asked?: string; span: Span }) {
  const actor = actorOf(user);
  const now = today();
  const thisMonth = monthOf(now);
  const month = isISOMonth(asked) && asked <= thisMonth ? asked : await collectedMonth();
  const [company, sheets, pending, approved, history, curve] = await Promise.all([
    getCompany(), listSheets({ month }), listLeaves({ status: ["pending"] }), listLeaves({ status: ["approved"], from: now }),
    activity(actor, addMonths(month, -5), month), activitySpan(actor, span.from, span.to),
  ]);
  const rows = [...sheets].sort((a, b) => RANK[a.status] - RANK[b.status] || a.userName.localeCompare(b.userName, "fr"));
  const submitted = rows.filter((r) => r.status === "submitted");
  const waiting = rows.filter((r) => r.status !== "submitted" && r.status !== "approved");
  const done = rows.length - submitted.length - waiting.length;
  const due = dueText(month, company.craDeadlineDay);
  const list = (status?: string) => `/gestion/cra?mois=${month}${status ? `&statut=${status}` : ""}`;
  // Jours saisis : comparés au mois d'avant seulement quand le mois affiché est terminé.
  const worked = rows.reduce((n, r) => n + r.days, 0);
  const before = history.find((m) => m.month === addMonths(month, -1))?.worked ?? 0;
  const trend = month < thisMonth && before > 0 ? Math.round(((worked - before) / before) * 100) : null;
  const leaves = [...pending].sort((a, b) => a.startDate.localeCompare(b.startDate));
  // Absents aujourd'hui : les absences validées déjà commencées (la lecture ne garde que celles qui ne sont pas finies).
  const out = approved.filter((l) => l.startDate <= now);
  const outNames = [...new Set(out.map((l) => l.userName))];
  // La carte latérale tient la hauteur du graphique : les absences déjà validées prennent la place que les demandes laissent.
  const coming = [...approved].sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, Math.max(2, SHOWN + 1 - Math.min(leaves.length, SHOWN)));

  return (
    <HomeNav>
      <PageHeader {...hello(user)}><MonthSwitch month={month} last={thisMonth} keep={span.custom ? `&du=${span.from}&au=${span.to}` : ""} /></PageHeader>
      <Grid>
        <Hero
          className={`${HALF} ${WAITING}`} title={`Avancement des CRA ${ofMonth(month)}`}
          note={!rows.length || done === rows.length ? undefined : due.late ? due.text.replace("Attendu", "Attendus") : due.text}
          badge={!rows.length ? undefined : done === rows.length ? "Terminé" : waiting.length && due.late ? "En retard" : undefined} tone={done === rows.length ? "done" : "late"}
          value={<Count value={done} />} unit={!rows.length ? "CRA attendu pour l’instant" : `${done >= 2 ? "validés" : "validé"} sur ${rows.length}`}
          parts={[
            { key: "approved", label: "Validés", value: done, mark: "bg-brand", href: list("approved") },
            { key: "submitted", label: "À valider", value: submitted.length, mark: "bg-yellow", href: list("submitted") },
            { key: "waiting", label: "Non soumis", value: waiting.length, mark: "bg-surface/30", href: list("attente") },
          ]}
          action={submitted.length
            ? <LinkButton href={list("submitted")} variant="default" className="max-sm:w-full">{submitted.length > 1 ? `Valider les ${submitted.length} CRA` : "Valider le CRA"}</LinkButton>
            : waiting.length ? <LinkButton href={list("attente")} variant="ghost" className={`${ON_NIGHT} max-sm:w-full`}>Voir les CRA non soumis</LinkButton> : undefined}
        />
        <Kpis className={HALF}>
          <Kpi
            className={WAITING} icon={CalendarDays} href={list()} label={`Saisis en ${monthName(month)}`} value={<Count value={worked} />} unit={worked >= 2 ? "jours" : "jour"}
            badge={trend === null && month === thisMonth ? "En cours" : undefined}
            aside={trend ? <Delta icon={trend > 0 ? TrendUp : TrendDown}>{formatNumber(Math.abs(trend))} %</Delta> : undefined}
            spark={history.length > 1 ? history.map((m) => ({ key: m.month, value: m.worked, on: m.month === month })) : undefined}
            foot={trend === null ? (month === thisMonth ? "Le mois n’est pas terminé" : "Pas de mois précédent à comparer")
              : trend === 0 ? `Autant qu’en ${monthName(addMonths(month, -1))}`
              : `${capitalize(formatDays(before))} en ${monthName(addMonths(month, -1))}`}
          />
          <Kpi
            icon={Luggage} href="/calendrier" label="Absents aujourd’hui" value={<Count value={outNames.length} />} unit={outNames.length > 1 ? "personnes" : "personne"} faces={outNames}
            foot={!out.length ? "Toute l’équipe est présente" : outNames.length === 1 ? `${firstNames(outNames)}, jusqu’au ${shortDay(out.reduce((d, l) => (l.endDate > d ? l.endDate : d), out[0]!.endDate))}` : firstNames(outNames)}
          />
        </Kpis>
        <Trend className={WIDE} title="Jours saisis" points={trendPoints(curve.step, curve.points)} unit={UNITS[curve.step]} from={span.from} to={span.to} today={now} custom={span.custom} />
        <Panel
          className={SIDE} title="Congés à traiter" count={pending.length}
          action={pending.length ? <LinkButton href="/gestion/conges" size="sm">{pending.length > SHOWN ? `Traiter les ${pending.length}` : "Traiter"}</LinkButton> : undefined}
        >
          {leaves.length ? (
            <Lines label="Demandes de congé en attente" items={leaves.slice(0, SHOWN).map((l) => ({
              key: l.id, href: "/gestion/conges", lead: <Face name={l.userName} />, title: l.userName, detail: `${l.typeLabel}, ${formatDays(l.days)}`,
              end: capitalize(shortRange(l.startDate, l.endDate)), note: soon(now, l.startDate, l.endDate),
            }))} />
          ) : <Quiet>Aucune demande en attente.</Quiet>}
          {coming.length ? (
            <Band title="Absences à venir">
              <Lines label="Absences validées à venir" items={coming.map((l) => ({
                key: l.id, href: "/calendrier", lead: <Face name={l.userName} />, title: l.userName, detail: `${l.typeLabel}, ${formatDays(l.days)}`,
                end: capitalize(shortRange(l.startDate, l.endDate)), note: soon(now, l.startDate, l.endDate),
              }))} />
            </Band>
          ) : null}
        </Panel>
        <Section compact className={`col-span-full ${WAITING}`} title={`CRA ${ofMonth(month)}`} action={<TextLink href={list()}>Voir tous les CRA</TextLink>}>
          {rows.length ? (
            <Table aria-label={`CRA ${ofMonth(month)}`}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Salarié</TableHead>
                  <TableHead className="max-md:hidden">Clients</TableHead>
                  <TableHead className="text-right max-sm:hidden">Jours saisis</TableHead>
                  <TableHead className="max-sm:hidden">État</TableHead>
                  <TableHead className="text-right max-sm:hidden">Action</TableHead>
                  <HiddenHead>Ouvrir</HiddenHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <LinkRow key={r.userId}>
                    <TableCell className="w-full max-w-0 sm:w-auto sm:max-w-64">
                      <RowTitle href={`/gestion/cra/${r.userId}/${month}`}>
                        <Person name={r.userName} detail={<span className="mt-0.5 flex items-center gap-2 sm:hidden"><CraTag status={r.status} /><span className="tabular">{formatNumber(r.days)} j</span></span>} />
                      </RowTitle>
                    </TableCell>
                    <TableCell className="max-w-56 truncate text-muted-foreground max-md:hidden">{r.clients.length ? `${r.clients[0]}${r.clients.length > 1 ? ` et ${r.clients.length - 1} autre${r.clients.length > 2 ? "s" : ""}` : ""}` : "Aucun"}</TableCell>
                    <TableCell className="tabular text-right whitespace-nowrap max-sm:hidden">{formatNumber(r.days)}</TableCell>
                    <TableCell className="max-sm:hidden"><CraTag status={r.status} /></TableCell>
                    <TableCell className="text-right text-sm font-medium whitespace-nowrap text-link max-sm:hidden">{r.status === "submitted" ? "Valider" : "Ouvrir"}</TableCell>
                  </LinkRow>
                ))}
              </TableBody>
            </Table>
          ) : <Quiet>Aucun CRA n’est attendu pour {monthName(month)}.</Quiet>}
        </Section>
      </Grid>
    </HomeNav>
  );
}

/* ---------- Salarié ---------- */

const OWN_STATE: Record<string, [string, KpiTone]> = { draft: ["Brouillon", "plain"], submitted: ["En validation", "todo"], approved: ["Validé", "done"], rejected: ["À corriger", "late"] };

const BalanceKpi = ({ b }: { b: Balance }) => (
  <Kpi
    icon={Beach} href="/conges" label={b.label} value={<Count value={b.remaining!} />} unit={Math.abs(b.remaining!) >= 2 ? "jours restants" : "jour restant"}
    meter={b.granted ? { value: b.remaining!, max: b.granted } : undefined}
    foot={b.pending ? `${capitalize(formatDays(b.pending))} en attente de validation` : b.taken ? `${formatDays(b.taken)} pris ou planifié${b.taken >= 2 ? "s" : ""}` : "Aucun jour pris"}
  />
);

async function EmployeeHome({ user, span }: { user: CurrentUser; span: Span }) {
  const now = today();
  const thisMonth = monthOf(now);
  const [balances, upcoming, types, holidays, company, month, own, curve] = await Promise.all([
    getBalances(user.id), upcomingLeaves(user.id), listLeaveTypes(true), holidayRecord(), getCompany(), user.tracksCra ? monthToFill(user) : null,
    user.tracksCra ? listOwnSheets(user.id) : [], user.tracksCra ? activitySpan(actorOf(user), span.from, span.to, user.id) : null,
  ]);
  const sheet = month ? (await getSheet(actorOf(user), user.id, month))! : null;
  const totals = sheet ? sheetTotals(sheet) : null;
  const open = sheet ? sheet.status === "draft" || sheet.status === "rejected" : false;
  const due = month ? dueText(month, company.craDeadlineDay) : null;
  const left = totals ? Math.max(0, totals.expected - totals.covered) : 0;
  const cta = !sheet || !totals ? "" : sheet.status === "rejected" ? "Corriger mon CRA" : !open ? "Consulter mon CRA" : totals.missing.length === 0 ? "Relire et signer" : totals.worked ? "Continuer ma saisie" : "Remplir mon CRA";
  const next = upcoming[0];
  const wait = next ? diffDays(now, next.startDate) : 0;
  const tracked = balances.filter((b) => b.remaining !== null);
  const state = sheet ? OWN_STATE[sheet.status] : undefined;
  // À côté de la carte du mois, deux tuiles ; sans elle, quatre : les soldes, la dernière place allant à la prochaine absence s'il y en a une.
  const room = (sheet ? 2 : 4) - (next ? 1 : 0);

  const kpis = [
    ...tracked.slice(0, room).map((b) => <BalanceKpi key={b.typeId} b={b} />),
    ...(next ? [
      <Kpi
        key="absence" icon={Luggage} href="/conges" label="Prochaine absence" value={wait <= 0 ? "En cours" : wait === 1 ? "Demain" : `Dans ${wait} j`}
        badge={next.status === "pending" ? "En attente" : "Validée"} tone={next.status === "pending" ? "todo" : "done"} foot={`${capitalize(shortRange(next.startDate, next.endDate))}, ${next.typeLabel}`}
      />,
    ] : []),
  ];

  return (
    <>
      <PageHeader {...hello(user)} />
      <Grid>
        {sheet?.status === "rejected" && sheet.rejectReason ? (
          <div className="col-span-full"><Notice tone="rose" title={`Votre CRA ${ofMonth(sheet.month)} est à corriger`}>{sheet.rejectReason}</Notice></div>
        ) : null}
        {sheet && totals && month && due ? (
          <Hero
            className={kpis.length ? HALF : "col-span-full"} title={`Mon CRA ${ofMonth(month)}`}
            note={open ? due.text : sheet.status === "approved" ? "Votre mois est validé" : "Votre mois attend sa validation"}
            badge={sheet.id ? state?.[0] : "À commencer"} tone={sheet.id ? state?.[1] : "plain"}
            value={<Count value={totals.covered} />} unit={`${totals.covered >= 2 ? "jours saisis" : "jour saisi"} sur ${formatNumber(totals.expected)}`}
            parts={[
              { key: "worked", label: "Travaillé", value: totals.worked, mark: "bg-brand" },
              { key: "absent", label: "Absences", value: totals.absent, mark: "bg-salmon" },
              { key: "left", label: "Reste à saisir", value: left, mark: "bg-surface/30" },
            ]}
            action={<LinkButton href={`/cra/${month}`} variant={open ? "default" : "ghost"} className={open ? "max-sm:w-full" : `${ON_NIGHT} max-sm:w-full`}>{cta}</LinkButton>}
          />
        ) : null}
        {kpis.length ? <Kpis className={sheet ? HALF : "col-span-full"} wide={!sheet}>{kpis}</Kpis> : null}
        {curve ? <Trend className={WIDE} title="Mes jours saisis" points={trendPoints(curve.step, curve.points)} unit={UNITS[curve.step]} from={span.from} to={span.to} today={now} custom={span.custom} /> : null}
        <Panel className={curve ? SIDE : FULL} title="Mes prochaines absences" action={<LeaveButton types={types} holidays={holidays} today={now} userId={user.id} variant="outline" size="sm" />}>
          {upcoming.length ? (
            <Lines label="Mes prochaines absences" items={upcoming.slice(0, SHOWN).map((l) => ({
              key: l.id, href: "/conges", lead: <Leaf top={MONTHS_SHORT[Number(l.startDate.slice(5, 7)) - 1]!} main={dayOfMonth(l.startDate)} />,
              title: capitalize(shortRange(l.startDate, l.endDate)), detail: `${l.typeLabel}, ${formatDays(l.days)}`,
              end: l.status === "pending" ? "En attente" : "Validée", note: soon(now, l.startDate, l.endDate),
            }))} />
          ) : <Quiet>Rien de prévu pour l’instant.</Quiet>}
          {tracked.length ? (
            <Band title="Mes soldes">
              <Balances items={tracked.map((b) => ({ key: b.typeId, label: b.label, remaining: b.remaining!, granted: b.granted!, text: `${formatNumber(b.remaining!)} sur ${formatDays(b.granted!)}` }))} />
            </Band>
          ) : null}
        </Panel>
        {user.tracksCra ? (
          <Section compact className="col-span-full" title="Mes CRA" action={<TextLink href="/cra">Voir tous mes CRA</TextLink>}>
            {own.length ? (
              <Table aria-label="Mes derniers CRA">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Mois</TableHead>
                    <TableHead className="text-right">Jours saisis</TableHead>
                    <TableHead className="max-sm:hidden">État</TableHead>
                    <HiddenHead>Ouvrir</HiddenHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {own.slice(0, 6).map((r) => (
                    <LinkRow key={r.id}>
                      <TableCell className="font-medium whitespace-nowrap">
                        <RowTitle href={`/cra/${r.month}`}>{formatMonthTitle(r.month)}<span className="mt-1 block sm:hidden"><CraTag status={r.status} own /></span></RowTitle>
                      </TableCell>
                      <TableCell className="tabular text-right whitespace-nowrap">{formatNumber(r.days)}</TableCell>
                      <TableCell className="max-sm:hidden"><CraTag status={r.status} own /></TableCell>
                    </LinkRow>
                  ))}
                </TableBody>
              </Table>
            ) : <Quiet>Vous n’avez pas encore de CRA.</Quiet>}
          </Section>
        ) : null}
      </Grid>
    </>
  );
}
