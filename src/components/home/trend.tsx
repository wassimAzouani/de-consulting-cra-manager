"use client";
import { cn } from "cn";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber, formatRange, type ISODate } from "@/domain/dates";
import { PeriodPicker } from "./period";
import { Panel } from "./panel";

/** Une colonne du graphique : un jour, une semaine ou un mois, selon la longueur de la période. */
export interface TrendPoint {
  key: string;
  /** Sous l'axe : « nov. », « 3 nov. ». */
  tick: string;
  /** Dans l'infobulle et le tableau : « Novembre 2026 », « Semaine du 2 au 8 novembre 2026 ». */
  title: string;
  worked: number;
  absent: number;
  /** Semaine ou mois pas encore terminé. */
  open?: boolean;
}
export type TrendUnit = "jour" | "semaine" | "mois";

/** Durée de la montée des colonnes : à l'arrivée, puis, plus court, quand la période change. */
const DRAW = 450;
const REDRAW = 250;

/**
 * Un segment de colonne. Le travaillé part de la ligne de base, les absences se posent dessus, séparées par 2 px de blanc.
 * Seul le sommet de la colonne est arrondi (4 px) ; la période en cours est éclaircie, son total va encore monter.
 */
const block = (kind: "worked" | "absent") => function Block({ x, y, width, height, payload }: { x: number; y: number; width: number; height: number; payload?: TrendPoint }) {
  const gap = kind === "absent" && payload?.worked ? 2 : 0;
  const h = height - gap;
  if (!(h > 0) || !(width > 0)) return <g />;
  const r = kind === "absent" || !payload?.absent ? Math.min(4, h, width / 2) : 0;
  return (
    <path
      d={`M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + h}Z`}
      className={kind === "worked" ? "fill-plot-work" : "fill-plot-leave"} opacity={payload?.open ? 0.4 : 1}
    />
  );
};
const WORKED = block("worked");
const ABSENT = block("absent");

/** Infobulle : la période, puis une ligne par série (pastille, nom, valeur à droite). */
function Tip({ active, payload }: { active?: boolean; payload?: readonly { payload?: TrendPoint }[] }) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  const row = (color: string, name: string, value: number) => (
    <p className="flex items-center gap-2 text-sm">
      <span className={cn("size-2.5 rounded-xs", color)} />
      <span className="text-muted-foreground">{name}</span>
      <span className="tabular ml-auto pl-4 font-semibold text-ink">{formatNumber(value)} j</span>
    </p>
  );
  return (
    <div className="grid min-w-44 gap-1 rounded-lg bg-surface px-3 py-2.5 shadow-md ring-1 ring-hairline">
      <p className="text-xs font-medium text-coal">{p.title}{p.open ? ", en cours" : ""}</p>
      {row("bg-plot-work", "Travaillé", p.worked)}
      {row("bg-plot-leave", "Absences", p.absent)}
    </div>
  );
}

/** Un total de la période. Sert aussi de légende : sa marque est celle de sa série sur le graphique. */
const Total = ({ mark, label, value }: { mark: ReactNode; label: string; value: number }) => (
  <div className="min-w-0">
    <dt className="flex items-center gap-2 text-sm text-muted-foreground">{mark}<span className="truncate">{label}</span></dt>
    <dd className="mt-1.5 flex items-baseline gap-1.5">
      <span className="figure tabular text-xl leading-none text-ink">{formatNumber(value)}</span>
      <span className="text-sm text-muted-foreground">{value >= 2 ? "jours" : "jour"}</span>
    </dd>
  </div>
);

/**
 * Jours saisis sur une période, en colonnes empilées : le travaillé en vert, les absences en saumon par-dessus,
 * et la moyenne des périodes terminées en trait tireté. Rien d'écrit sur le tracé : les chiffres viennent au survol
 * d'une colonne, et les totaux au-dessus servent de légende.
 * La période se choisit dans `PeriodPicker` et vit dans l'adresse (`?du=…&au=…`) : le serveur renvoie les points au bon pas.
 * La dernière colonne, si sa période n'est pas terminée, est éclaircie.
 */
export function Trend({ title, points, unit, from, to, today, custom, className }: {
  title: string; points: TrendPoint[]; unit: TrendUnit; from: ISODate; to: ISODate; today: ISODate; custom: boolean; className?: string;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const apply = (range: { from: ISODate; to: ISODate } | null) => {
    const next = new URLSearchParams(params);
    if (range) (next.set("du", range.from), next.set("au", range.to));
    else (next.delete("du"), next.delete("au"));
    start(() => router.push(next.size ? `${path}?${next}` : path, { scroll: false }));
  };

  const period = `${from} ${to}`;
  const [arrival] = useState(period);
  const partial = points.some((p) => p.open);
  const worked = points.reduce((n, p) => n + p.worked, 0);
  const absent = points.reduce((n, p) => n + p.absent, 0);
  // La moyenne ne compte que les périodes terminées : un mois en cours la tirerait vers le bas.
  const closed = points.filter((p) => !p.open);
  const mean = closed.length > 1 ? Math.round((closed.reduce((n, p) => n + p.worked, 0) / closed.length) * 10) / 10 : null;
  const ticks = new Map(points.map((p) => [p.key, p.tick]));
  const tick = ({ x, y, payload }: { x?: number | string; y?: number | string; payload?: { value: string } }) => (
    <text x={x} y={Number(y) + 16} textAnchor="middle" className="fill-stone text-xs">{payload ? ticks.get(payload.value) : ""}</text>
  );
  const rise = { stackId: "jours", maxBarSize: 24, animationDuration: period === arrival ? DRAW : REDRAW, animationEasing: "ease-out", legendType: "none", activeBar: false } as const;

  return (
    <Panel
      className={className} title={title} description={formatRange(from, to)} live
      action={<PeriodPicker from={from} to={to} today={today} custom={custom} onApply={apply} />}
    >
      {/* Les totaux de la période servent de légende : la marque de chacun est celle de sa série. */}
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 px-4 pt-1 sm:px-5">
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <Total mark={<span className="size-2.5 shrink-0 rounded-xs bg-plot-work" aria-hidden />} label="Travaillé" value={worked} />
          <Total mark={<span className="size-2.5 shrink-0 rounded-xs bg-plot-leave" aria-hidden />} label="Absences" value={absent} />
          {mean !== null ? <Total mark={<span className="w-4 shrink-0 border-t-[1.5px] border-dashed border-stone" aria-hidden />} label={`Moyenne par ${unit}`} value={mean} /> : null}
        </dl>
        {partial ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="size-2.5 rounded-xs bg-plot-work/40" aria-hidden />{unit === "semaine" ? "Semaine" : "Mois"} en cours</p> : null}
      </div>
      {points.length ? (
        // Le graphique prend la hauteur que la carte voisine lui laisse, jamais moins de 256 px.
        <div className={cn("relative mx-4 mt-5 mb-4 min-h-64 min-w-0 flex-1 transition-opacity sm:mx-5 sm:mb-5", pending && "opacity-50 delay-200")} aria-hidden>
          <div className="absolute inset-0">
            <ResponsiveContainer width="100%" height="100%">
              {/* La clé rejoue la montée quand la période change. */}
              <BarChart key={period} data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} accessibilityLayer={false}>
                <CartesianGrid vertical={false} stroke="var(--color-hairline)" />
                <XAxis dataKey="key" axisLine={false} tickLine={false} tick={tick} height={28} minTickGap={12} />
                <YAxis width={40} axisLine={false} tickLine={false} tickCount={5} tick={{ fontSize: 12, fill: "var(--color-stone)" }} tickFormatter={(v: number) => formatNumber(v)} />
                <Tooltip content={<Tip />} cursor={{ fill: "var(--color-canvas)", stroke: "none", radius: 6 }} isAnimationActive={false} offset={14} />
                <Bar {...rise} dataKey="worked" shape={WORKED} />
                <Bar {...rise} dataKey="absent" shape={ABSENT} />
                {mean !== null ? <ReferenceLine y={mean} stroke="var(--color-stone)" strokeWidth={1.5} strokeDasharray="6 4" /> : null}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <p className="mx-4 mt-5 mb-4 grid min-h-64 flex-1 place-items-center rounded-md bg-canvas p-4 text-center text-sm text-muted-foreground sm:mx-5 sm:mb-5">Aucun jour saisi sur cette période.</p>
      )}
      {/* Les mêmes chiffres en tableau, pour qui ne voit pas le graphique. */}
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead><tr><th scope="col">Période</th><th scope="col">Jours travaillés</th><th scope="col">Jours d’absence</th></tr></thead>
          <tbody>
            {points.map((p) => <tr key={p.key}><th scope="row">{p.title}</th><td>{formatNumber(p.worked)}</td><td>{formatNumber(p.absent)}</td></tr>)}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
