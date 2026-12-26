import type { ReactNode } from "react";

/** Titre centré d'un écran de connexion, sous le symbole, avec une phrase d'explication. */
export function AuthHeading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mt-(--auth-block) mb-(--auth-block) text-center">
      <h1 className="text-[clamp(1.125rem,calc(10.7*var(--u)),1.375rem)] leading-tight tracking-[-0.01em]">{title}</h1>
      {children ? <p className="mt-1.5 text-[clamp(0.8125rem,calc(7.4*var(--u)),0.9375rem)] leading-snug text-pretty text-stone">{children}</p> : null}
    </div>
  );
}
