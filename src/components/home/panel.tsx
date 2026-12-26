import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * Carte de l'accueil à en-tête, pour le graphique et la liste d'en face : le titre (avec un compteur vert vif
 * s'il y a de quoi faire), une précision dessous, une action à droite.
 * Le contenu vient dessous : chaque bloc pose ses propres marges.
 * Sans directive client : sert aussi bien à la page (serveur) qu'au graphique (client).
 */
export function Panel({ title, count, description, live, action, children, className }: {
  title: string; count?: number; description?: ReactNode; live?: boolean; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={cn("card flex min-w-0 flex-col", className)}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
        <div className="min-w-0">
          <div className="flex min-h-9 items-center gap-2">
            <h2 className="truncate text-base">{title}</h2>
            {count ? <span className="tabular grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand px-1.5 text-xs font-semibold text-ink" aria-hidden>{count}</span> : null}
          </div>
          {description ? <p className="-mt-1 text-sm text-pretty text-muted-foreground first-letter:uppercase" aria-live={live ? "polite" : undefined}>{description}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Second groupe dans une carte : un filet, son titre en petit, puis son contenu. */
export const Band = ({ title, children }: { title: string; children: ReactNode }) => (
  <>
    <h3 className="mx-4 mt-1 border-t border-hairline pt-4 pb-2 text-xs font-semibold text-stone sm:mx-5">{title}</h3>
    {children}
  </>
);
