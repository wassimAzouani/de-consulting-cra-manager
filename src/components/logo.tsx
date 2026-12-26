import { cn } from "cn";
import { useId } from "react";
import { APP_NAME, LOGO, type LogoTone } from "@/assets/logo";

/** Logo par défaut : le symbole et le nom de l'application. Sa taille suit celle du texte (`text-…`). `white` : sur un fond sombre. */
export function Logo({ tone = "color", className }: { tone?: LogoTone; className?: string }) {
  return (
    <span
      role="img"
      aria-label={APP_NAME}
      className={cn("inline-flex shrink-0 items-center gap-[0.45em] font-display leading-none font-semibold tracking-[-0.02em] whitespace-nowrap", tone === "white" ? "text-surface" : "text-ink", className)}
    >
      <LogoMark tone={tone} className="h-[1.3em]" />
      <span aria-hidden>{APP_NAME}</span>
    </span>
  );
}

/** Symbole seul. Plus large que haut : on règle sa hauteur (`h-…`), la largeur suit. */
export function LogoMark({ tone = "color", className }: { tone?: LogoTone; className?: string }) {
  // Un identifiant par exemplaire : deux logos sur la même page ne se partagent pas leurs dégradés.
  const id = useId();
  const colors = LOGO.tones[tone];
  const parts = [
    { key: "a", shape: LOGO.first, stops: colors.first },
    { key: "b", shape: LOGO.second, stops: colors.second },
    { key: "c", shape: LOGO.shared, stops: colors.shared },
  ];
  return (
    <svg viewBox={LOGO.viewBox} aria-hidden className={cn("aspect-[296/187] w-auto shrink-0", className)}>
      <defs>
        {parts.map(({ key, shape, stops }) => (
          <linearGradient key={key} id={id + key} gradientUnits="userSpaceOnUse" x1={shape.from} y1="0" x2={shape.to} y2="0">
            <stop stopColor={stops[0]} />
            <stop offset="1" stopColor={stops[1]} />
          </linearGradient>
        ))}
      </defs>
      {parts.map(({ key, shape }) => <path key={key} d={shape.body} fill={`url(#${id + key})`} />)}
      <path d={LOGO.ring} fill={colors.ring} />
      <circle {...LOGO.first.head} fill={colors.firstHead} />
      <circle {...LOGO.second.head} fill={colors.secondHead} />
    </svg>
  );
}
