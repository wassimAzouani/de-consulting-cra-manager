"use client";
import { cn } from "cn";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Rectangle, ResponsiveContainer, Tooltip, YAxis, type BarShapeProps } from "recharts";
import { Button } from "@/components/kit/core";
import { formatDays, formatMonthTitle, formatNumber, MONTHS_SHORT } from "@/domain/dates";
import type { ActivityMonth } from "@/server/services/insights";

const short = (month: string) => MONTHS_SHORT[Number(month.slice(5, 7)) - 1]!;

function Tip({ active, payload }: { active?: boolean; payload?: readonly { payload?: ActivityMonth }[] }) {
  const m = payload?.[0]?.payload;
  if (!active || !m) return null;
  return (
    <div className="rounded-md bg-surface px-3 py-2 shadow-md">
      <p className="text-xs text-muted-foreground">{formatMonthTitle(m.month)}</p>
      <p className="tabular flex items-center gap-2 text-sm"><span className="h-0.5 w-3 bg-coal" /><span className="font-semibold">{formatNumber(m.worked)}</span> travaillés</p>
      <p className="tabular flex items-center gap-2 text-sm"><span className="h-0.5 w-3 bg-salmon" /><span className="font-semibold">{formatNumber(m.absent)}</span> d’absence</p>
    </div>
  );
}

const CARD = "card min-w-0 p-4 sm:p-5";

/** Deux cartes qui se répondent : les mois en colonnes, et la répartition par client. Choisir un mois recalcule l'une et l'autre. */
export function Activity({ title, months, current, links }: { title: string; months: ActivityMonth[]; current: string; links: boolean }) {
  const [picked, setPicked] = useState<string | null>(null);
  const pick = (month: string) => setPicked((p) => (p === month ? null : month));
  const { worked, absent, clients } = useMemo(() => {
    const shown = months.filter((m) => !picked || m.month === picked);
    const by = new Map<string, { id: string | null; name: string; days: number }>();
    for (const c of shown.flatMap((m) => m.clients)) by.set(c.name, { ...c, days: (by.get(c.name)?.days ?? 0) + c.days });
    const ranked = [...by.values()].sort((a, b) => b.days - a.days);
    const rest = ranked.slice(5);
    return {
      worked: shown.reduce((n, m) => n + m.worked, 0),
      absent: shown.reduce((n, m) => n + m.absent, 0),
      clients: rest.length ? [...ranked.slice(0, 5), { id: null, name: `${rest.length} autre${rest.length > 1 ? "s" : ""}`, days: rest.reduce((n, c) => n + c.days, 0) }] : ranked,
    };
  }, [months, picked]);
  const most = Math.max(1, ...clients.map((c) => c.days));
  const column = (p: BarShapeProps, top: boolean) => {
    const month = (p as unknown as { payload: ActivityMonth }).payload.month;
    const height = Math.max(0, Number(p.height) - (top ? 2 : 0));
    return <Rectangle x={p.x} y={p.y} width={p.width} height={height} radius={[4, 4, 0, 0]} className={cn("cursor-pointer transition-colors duration-300", top ? "fill-salmon" : picked && picked !== month ? "fill-hairline" : "fill-coal")} onClick={() => pick(month)} />;
  };
  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 320, damping: 36 }}>
      <div className="col-span-full grid grid-cols-1 gap-4 @5xl:grid-cols-12 @5xl:gap-5">
        <section className={cn(CARD, "@5xl:col-span-8")}>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
            <div>
              <h2 className="text-base">{title}</h2>
              <p className="text-sm text-muted-foreground" aria-live="polite">
                <span className="font-semibold text-ink">{formatNumber(worked)}</span> jours travaillés, {picked ? formatMonthTitle(picked).toLowerCase() : months.length > 1 ? `sur ${months.length} mois` : "ce mois-ci"}
              </p>
            </div>
<div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1">
              <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <li className="flex items-center gap-2"><span className="size-3 rounded-sm bg-coal" aria-hidden />Travaillé</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded-sm bg-salmon" aria-hidden />Absence, {formatDays(absent)}</li>
            </ul>
              {picked ? <Button size="sm" variant="ghost" onClick={() => setPicked(null)}>Tous les mois</Button> : null}
            </div>
          </div>
          {/* Coupé au bord : le graphique ne reprend sa largeur qu’un instant après une rotation. */}
          <div className="h-56 overflow-hidden" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={months} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
                <CartesianGrid vertical={false} stroke="var(--color-hairline)" />
                <YAxis width={32} allowDecimals={false} tickCount={4} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} />
                <Tooltip content={<Tip />} cursor={{ fill: "var(--color-canvas)", radius: 8 }} isAnimationActive={false} offset={16} />
                <Bar dataKey="worked" stackId="jours" maxBarSize={24} animationDuration={900} shape={(p: BarShapeProps) => column(p, false)} />
                <Bar dataKey="absent" stackId="jours" maxBarSize={24} animationDuration={900} shape={(p: BarShapeProps) => column(p, true)} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 grid auto-cols-fr grid-flow-col pl-8" role="group" aria-label="Choisir un mois">
            {months.map((m) => {
              const on = m.month === picked;
              return (
                <button
                  key={m.month} type="button" aria-pressed={on} onClick={() => pick(m.month)}
                  aria-label={`${formatMonthTitle(m.month)}${m.month === current ? ", en cours" : ""} : ${formatDays(m.worked)} de travail, ${formatDays(m.absent)} d’absence`}
                  className={cn("relative mx-auto inline-flex h-9 w-full max-w-20 items-center justify-center rounded-md text-sm font-medium transition-colors pointer-coarse:h-11", on ? "text-surface" : "text-coal hover:bg-canvas")}
                >
                  {on ? <motion.span layoutId="mois" className="absolute inset-0 rounded-md bg-coal" /> : null}
                  <span className="relative">{short(m.month)}</span>
                </button>
              );
            })}
          </div>
        </section>
        <section className={cn(CARD, "@5xl:col-span-4")}>
          <div className="mb-5">
            <h2 className="text-base">Par client</h2>
            <p className="text-sm text-muted-foreground">{picked ? formatMonthTitle(picked) : months.length > 1 ? `Sur ${months.length} mois` : "Ce mois-ci"}</p>
          </div>
          {clients.length ? (
            <ul className="grid gap-5">
              <AnimatePresence mode="popLayout" initial={false}>
                {clients.map((c) => (
                  <motion.li key={c.name} layout="position" exit={{ opacity: 0 }}>
                    <p className="mb-2 flex items-baseline justify-between gap-4 text-sm">
                      {links && c.id ? <Link href={`/gestion/clients/${c.id}`} className="min-w-0 truncate font-semibold underline-offset-4 hover:underline">{c.name}</Link> : <span className="min-w-0 truncate font-semibold">{c.name}</span>}
                      <span className="tabular shrink-0 text-sm text-muted-foreground">{formatNumber(c.days)} j</span>
                    </p>
                    <span className="block h-2 overflow-hidden rounded-full bg-hairline" aria-hidden>
                      <motion.span className="block h-full rounded-full bg-coal" initial={{ width: 0 }} animate={{ width: `${(c.days / most) * 100}%` }} />
                    </span>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          ) : <p className="text-muted-foreground">Aucun jour saisi ce mois-là.</p>}
        </section>
      </div>
    </MotionConfig>
  );
}
