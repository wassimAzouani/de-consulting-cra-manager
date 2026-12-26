import { cn } from "cn";
import Link from "next/link";
import { Children, type ReactNode } from "react";
import type { Icon } from "@/components/icons";
import { Face } from "@/components/kit/core";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/domain/dates";

/**
 * Briques de l'accueil : la carte d'avancement (vert profond), les tuiles de chiffres clés
 * et les listes courtes qui accompagnent le graphique. Le choix du mois est dans `nav.tsx`.
 */

const TONES = { todo: "cream", late: "rose", done: "mint", plain: "sand" } as const;
/**
 * À poser sur un bloc dont le contenu dépend du mois : atténué pendant qu'un autre mois se charge (voir `HomeNav`),
 * et seulement si l'attente dépasse 200 ms. Reste ici, côté serveur : exportée d'un fichier client, ce ne serait plus une chaîne.
 */
export const WAITING = "transition-opacity group-data-[pending]/home:opacity-50 group-data-[pending]/home:delay-200";

export type KpiTone = keyof typeof TONES;

/* ---------- Carte d'avancement ---------- */

/** Une part du tout : son nom, sa valeur, la couleur de son segment (une classe de fond) et, si elle mène à une liste, son lien. */
export interface HeroPart { key: string; label: string; value: number; mark: string; href?: string }

/** Bouton secondaire posé sur le vert profond : à passer en `className` d'un bouton `ghost`. */
export const ON_NIGHT = "bg-surface/10! text-surface! hover:bg-surface/20! active:bg-surface/20!";

/**
 * Carte d'avancement, la seule surface sombre de la page et son seul grand chiffre : où en est le mois.
 * De haut en bas : le titre, avec à droite l'échéance et l'état ; le chiffre, son unité et l'action à mener ;
 * une barre fine découpée en parts (une couleur par état, 2 px entre deux parts), puis sa légende,
 * qui donne le nom et le nombre de chaque part et ouvre la liste correspondante.
 */
export function Hero({ title, note, badge, tone = "plain", value, unit, parts, action, className }: {
  title: string; note?: string; badge?: string; tone?: KpiTone; value: ReactNode; unit: string; parts: HeroPart[]; action?: ReactNode; className?: string;
}) {
  const filled = parts.filter((p) => p.value > 0);
  return (
    <section className={cn("flex min-w-0 flex-col justify-between gap-6 rounded-lg bg-night p-5 text-surface shadow-sm sm:p-6", className)}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <h2 className="text-base text-surface">{title}</h2>
        {note || badge ? (
          <p className="flex items-center gap-2.5 text-sm text-surface/75">
            {note}{badge ? <Badge variant={TONES[tone]}>{badge}</Badge> : null}
          </p>
        ) : null}
      </header>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="figure tabular text-4xl leading-none">{value}</span>
          <span className="text-base text-surface/80">{unit}</span>
        </p>
        {action}
      </div>
      <div>
        {/* Décor : la légende dessous dit les mêmes nombres. */}
        {filled.length ? (
          <div className="flex h-2 gap-0.5" aria-hidden>
            {filled.map((p) => <span key={p.key} className={cn("h-full min-w-2 rounded-full", p.mark)} style={{ flex: `${p.value} 1 0%` }} />)}
          </div>
        ) : null}
        <ul className="mt-3.5 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {parts.map((p) => {
            const body = (
              <>
                <span className={cn("size-2.5 shrink-0 rounded-full", p.mark)} aria-hidden />
                <span className="text-surface/80">{p.label}</span>
                <span className="tabular font-semibold">{formatNumber(p.value)}</span>
              </>
            );
            return (
              <li key={p.key}>
                {p.href
                  ? <Link href={p.href} className="inline-flex min-h-6 items-center gap-2 rounded-sm underline-offset-4 hover:underline">{body}</Link>
                  : <span className="inline-flex min-h-6 items-center gap-2">{body}</span>}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ---------- Tuiles de chiffres clés ---------- */

const COLS = { 1: "@4xl:grid-cols-1", 2: "@4xl:grid-cols-2", 3: "@4xl:grid-cols-3", 4: "@4xl:grid-cols-4" } as const;

/**
 * Rangée des tuiles : deux par ligne. `wide` : la rangée a toute la largeur (pas de carte d'avancement à côté),
 * elle aligne alors jusqu'à quatre tuiles. Sur téléphone, une tuile seule en bas prend la largeur.
 */
export function Kpis({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  const n = Math.min(4, Math.max(1, Children.count(children))) as keyof typeof COLS;
  return (
    <div className={cn("grid gap-4 @5xl:gap-5", n > 1 && "grid-cols-2 [&>*:last-child:nth-child(odd)]:col-span-2", wide && COLS[n], wide && "@4xl:[&>*:last-child:nth-child(odd)]:col-span-1", className)}>
      {children}
    </div>
  );
}

/** Évolution par rapport à la période d'avant : une pastille pâle, flèche et pourcentage. Le pied de la tuile dit par rapport à quoi. */
export const Delta = ({ icon: Glyph, children }: { icon: Icon; children: ReactNode }) => (
  <span className="tabular inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-wash px-2 text-xs font-semibold text-link @max-[13rem]:hidden">
    <Glyph className="size-3.5" strokeWidth={2.25} aria-hidden />{children}
  </span>
);

/** Les personnes derrière un chiffre : trois pastilles au plus, côte à côte (un chevauchement couperait les initiales). Décor : le pied les nomme. */
function Stack({ names, max = 3 }: { names: string[]; max?: number }) {
  const shown = names.slice(0, names.length > max ? max - 1 : max);
  return (
    <span className="flex shrink-0 gap-1 @max-[13rem]:hidden" aria-hidden>
      {shown.map((n, i) => <Face key={i} name={n} className="size-7" />)}
      {names.length > shown.length ? <span className="tabular grid h-7 min-w-7 place-items-center rounded-full bg-hairline px-1.5 text-xs font-semibold text-coal">+{names.length - shown.length}</span> : null}
    </span>
  );
}

/**
 * Mini-colonnes : les périodes d'avant en vert pâle, celle du chiffre en vert. Décor : le graphique dessous donne les valeurs.
 * Elles montrent l'allure, pas la mesure : la plus basse garde un tiers de la hauteur, pour que les écarts se voient.
 */
function Spark({ values }: { values: { key: string; value: number; on?: boolean }[] }) {
  const most = Math.max(...values.map((v) => v.value));
  const least = Math.min(...values.map((v) => v.value));
  return (
    <span className="flex h-9 shrink-0 items-end gap-1 @max-[13rem]:hidden" aria-hidden>
      {values.map((v) => <span key={v.key} className={cn("w-2 rounded-t-xs", v.on ? "bg-plot-work" : "bg-line")} style={{ height: `${most > least ? 34 + ((v.value - least) / (most - least)) * 66 : 100}%` }} />)}
    </span>
  );
}

/**
 * Chiffre clé, une tuile blanche. De haut en bas : l'icône sur pastille pâle et le libellé, avec à droite l'évolution (`aside`)
 * ou la pastille d'état, qui n'existe que si elle dit quelque chose que le libellé ne dit pas (en retard, à jour) ;
 * le chiffre et son unité, avec à droite les personnes concernées ou la suite dont il est le dernier terme (`spark`) ;
 * une jauge quand le chiffre est la part d'un tout ; une ligne qui dit de quoi il s'agit.
 * Toute la tuile mène à la liste qu'elle compte : son ombre se creuse au survol.
 */
export function Kpi({ icon: Glyph, label, badge, tone = "plain", value, unit, faces, aside, spark, meter, foot, href, className }: {
  icon: Icon; label: string; badge?: string; tone?: KpiTone; value: ReactNode; unit?: string;
  faces?: string[]; aside?: ReactNode; spark?: { key: string; value: number; on?: boolean }[]; meter?: { value: number; max: number }; foot: ReactNode; href: string; className?: string;
}) {
  const state = (look: string) => (badge ? <Badge variant={TONES[tone]} className={look}>{badge}</Badge> : null);
  return (
    <Link href={href} className={cn("card group @container flex min-w-0 flex-col gap-3 p-4 transition-shadow duration-150 ease-out hover:shadow-[var(--shadow-ring),var(--shadow-md)] sm:p-5", className)}>
      <span className="flex min-h-8 items-center justify-between gap-2">
        {/* Tuile étroite : l'icône passe au-dessus du libellé, qui reste entier. */}
        <span className="flex min-w-0 flex-col items-start gap-2 @[13rem]:flex-row @[13rem]:items-center @[13rem]:gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-md bg-wash text-ink" aria-hidden><Glyph className="size-4.5" strokeWidth={1.75} /></span>
          <span className="max-w-full truncate text-sm font-medium text-coal">{label}</span>
        </span>
        {aside ?? state("hidden shrink-0 @[13rem]:inline-flex")}
      </span>
      {/* Le libellé en haut, le chiffre en bas : la tuile prend la hauteur de sa voisine sans se vider au milieu. */}
      <span className="mt-auto flex items-end justify-between gap-3 pt-2">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          {/* Un mot (« Demain ») reste plus petit qu'un nombre. */}
          <span className={cn("figure tabular leading-none whitespace-nowrap text-ink", typeof value === "string" ? "text-xl @[11rem]:text-2xl" : "text-2xl @[11rem]:text-3xl")}>{value}</span>
          {unit ? <span className="text-sm text-muted-foreground">{unit}</span> : null}
        </span>
        {faces?.length ? <Stack names={faces} /> : spark ? <Spark values={spark} /> : null}
      </span>
      {/* Tuile étroite : la pastille passe sous le chiffre, pour que les chiffres restent alignés d'une tuile à l'autre. */}
      {aside ? null : state("self-start @[13rem]:hidden")}
      {meter && meter.max > 0 ? (
        <span className="block h-1.5 w-full overflow-hidden rounded-full bg-line/60" aria-hidden>
          <span className="block h-full rounded-full bg-plot-work" style={{ width: `${Math.max(0, Math.min(100, (meter.value / meter.max) * 100))}%` }} />
        </span>
      ) : null}
      <span className="line-clamp-2 text-sm text-pretty text-muted-foreground">{foot}</span>
    </Link>
  );
}

/* ---------- Listes courtes ---------- */

export interface Line { key: string; href: string; lead: ReactNode; title: string; detail: string; end?: string; note?: string }

/**
 * Liste courte à côté du graphique : chaque ligne ouvre ce qu'elle nomme et se teinte au survol, sans filet entre elles.
 * À droite, l'essentiel (les dates, l'état) et dessous une précision (dans combien de temps).
 */
export function Lines({ items, label }: { items: Line[]; label: string }) {
  return (
    <ul aria-label={label} className="grid gap-0.5 px-2 pb-2 sm:px-2.5 sm:pb-2.5">
      {items.map((i) => (
        <li key={i.key}>
          <Link href={i.href} className="flex min-h-14 items-center gap-3 rounded-md px-2 py-2 transition-colors duration-150 ease-out hover:bg-canvas active:bg-hairline sm:px-2.5">
            {i.lead}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">{i.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{i.detail}</span>
            </span>
            {i.end || i.note ? (
              <span className="shrink-0 text-right">
                {i.end ? <span className="tabular block text-sm font-medium text-ink">{i.end}</span> : null}
                {i.note ? <span className="block text-xs text-muted-foreground">{i.note}</span> : null}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Soldes de congés : ce qu'il reste, sur une jauge qui se vide à mesure que les jours sont pris. */
export function Balances({ items }: { items: { key: string; label: string; remaining: number; granted: number; text: string }[] }) {
  return (
    <ul className="grid gap-3.5 px-4 pt-1 pb-4 sm:px-5 sm:pb-5">
      {items.map((b) => (
        <li key={b.key}>
          <span className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium">{b.label}</span>
            <span className="tabular shrink-0 text-muted-foreground">{b.text}</span>
          </span>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line/60" aria-hidden>
            <span className="block h-full rounded-full bg-plot-work" style={{ width: `${b.granted > 0 ? Math.min(100, Math.max(0, (b.remaining / b.granted) * 100)) : 0}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Feuillet de calendrier, à la place d'une pastille quand la ligne parle d'un jour. */
export const Leaf = ({ top, main }: { top: string; main: ReactNode }) => (
  <span className="grid size-9 shrink-0 content-center justify-items-center gap-0.5 rounded-md bg-wash leading-none" aria-hidden>
    <span className="text-[10px] font-medium text-link">{top}</span>
    <span className="tabular text-sm font-semibold text-link">{main}</span>
  </span>
);

/** Quand il n'y a rien à lister : une phrase, dans un aplat calme qui tient la hauteur de la carte. */
export const Quiet = ({ children }: { children: ReactNode }) => (
  <p className="mx-4 mb-4 grid min-h-24 flex-1 place-items-center rounded-md bg-canvas p-4 text-center text-sm text-pretty text-muted-foreground sm:mx-5 sm:mb-5">{children}</p>
);
