"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building, CalendarDays, ClipboardCheck, Lock, User, type Icon } from "@/components/icons";

interface Entry { href: string; label: string; icon: Icon }
const ACCOUNT: Entry[] = [
  { href: "/parametres", label: "Profil", icon: User },
  { href: "/parametres/securite", label: "Mot de passe et sécurité", icon: Lock },
];
const COMPANY: Entry[] = [
  { href: "/parametres/entreprise", label: "Coordonnées et logo", icon: Building },
  { href: "/parametres/regles", label: "CRA et conservation", icon: CalendarDays },
  { href: "/parametres/journal", label: "Journal d’activité", icon: ClipboardCheck },
];

/**
 * Menu des paramètres : une colonne à gauche du contenu sur grand écran, une rangée qui défile en dessous de 1024 px.
 * « Mon compte » est à tout le monde ; « Entreprise » ne s'affiche qu'à l'administrateur.
 */
export function SettingsNav({ admin }: { admin: boolean }) {
  const path = usePathname();
  const groups = [{ title: "Mon compte", items: ACCOUNT }, ...(admin ? [{ title: "Entreprise", items: COMPANY }] : [])];
  return (
    <nav aria-label="Paramètres" className="flex gap-1 max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4 max-lg:pb-1 lg:sticky lg:top-24 lg:flex-col lg:gap-6">
      {groups.map((g) => (
        <div key={g.title} className="flex gap-1 lg:flex-col">
          <p className="px-3 pb-1 text-xs font-semibold text-stone max-lg:hidden">{g.title}</p>
          {g.items.map((i) => {
            const on = path === i.href;
            return (
              <Link
                key={i.href} href={i.href} aria-current={on ? "page" : undefined}
                className={cn(
                  "flex h-10 shrink-0 items-center gap-2.5 rounded-md px-3 text-sm whitespace-nowrap transition-colors duration-150 ease-out pointer-coarse:h-11",
                  on ? "bg-wash font-semibold text-ink" : "font-medium text-coal hover:bg-canvas active:bg-hairline",
                )}
              >
                <i.icon className="size-4.5 shrink-0" strokeWidth={1.75} aria-hidden />{i.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
