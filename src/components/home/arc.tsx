"use client";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useId, type ReactNode } from "react";

const R = 140;
const PATH = `M20 160 A${R} ${R} 0 0 1 300 160`;
const LENGTH = Math.PI * R;

/**
 * La course du soleil : un cran par unité à remplir, et un repère pour aujourd'hui.
 * `layers` : parts remplies, cumulées, de 0 à 1. Le texte au centre porte les valeurs. `track` : couleur de la piste, à changer sur un fond de couleur.
 */
export function Arc({ units, layers, today, track = "stroke-hairline", children }: { units: number; layers: { to: number; className: string }[]; today?: number | null; track?: string; children: ReactNode }) {
  const id = useId();
  const still = useReducedMotion();
  const fill = useMotionValue(0);
  const sun = useMotionValue(0);
  const end = Math.max(0, ...layers.map((l) => l.to));
  const steps = units > 0 && units <= 45 ? Math.ceil(units) : 1;
  const gap = steps > 1 ? (3 * units) / LENGTH : 0;
  useEffect(() => {
    if (still) {
      fill.set(end);
      sun.set(today ?? 0);
      return;
    }
    const ease = [0.22, 0.8, 0.2, 1] as const;
    const runs = [animate(fill, end, { duration: 1.4, ease, delay: 0.15 }), animate(sun, today ?? 0, { duration: 1.7, ease, delay: 0.15 })];
    return () => runs.forEach((r) => r.stop());
  }, [still, end, today, fill, sun]);
  const reveal = useTransform(fill, (v) => `${v} 2`);
  const cx = useTransform(sun, (v) => 160 - R * Math.cos(Math.PI * v));
  const cy = useTransform(sun, (v) => 160 - R * Math.sin(Math.PI * v));
  const notch = steps > 1 ? { pathLength: units, strokeDasharray: `${1 - gap} ${gap}`, strokeDashoffset: -gap / 2 } : {};
  return (
    <div className="relative mx-auto w-full max-w-80">
      <svg viewBox="0 0 320 172" className="block w-full" fill="none" aria-hidden>
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="320" height="172">
          <motion.path d={PATH} pathLength={1} stroke="white" strokeWidth={24} strokeDasharray={reveal} />
        </mask>
        <path d={PATH} strokeWidth={20} className={track} {...notch} />
        <g mask={`url(#${id})`}>
          {[...layers].reverse().map((l) => (
            <g key={l.className} className={l.className}>
              <mask id={`${id}${l.className}`} maskUnits="userSpaceOnUse" x="0" y="0" width="320" height="172">
                <path d={PATH} pathLength={1} stroke="white" strokeWidth={24} strokeDasharray={`${l.to} 2`} />
              </mask>
              <path d={PATH} strokeWidth={20} stroke="currentColor" mask={`url(#${id}${l.className})`} {...notch} />
            </g>
          ))}
        </g>
        {today != null ? <motion.circle cx={cx} cy={cy} r={11} className="fill-brand stroke-surface" strokeWidth={4} /> : null}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">{children}</div>
    </div>
  );
}
