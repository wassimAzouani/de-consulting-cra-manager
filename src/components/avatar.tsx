"use client";

import { cn } from "cn";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { avatarUri } from "@/assets/avatar";

/** Les noms des administrateurs, pour leur donner leur avatar partout où une personne n'est connue que par son nom. */
const Admins = createContext<ReadonlySet<string>>(new Set());

export function Roles({ admins, children }: { admins: string[]; children: ReactNode }) {
  const key = admins.join("\n");
  const names = useMemo(() => new Set(key ? key.split("\n") : []), [key]);
  return <Admins value={names}>{children}</Admins>;
}

const SIZES = { sm: "size-6", default: "size-8", lg: "size-10" };

/**
 * Avatar d'une personne : celui de son nom pour un salarié, l'avatar unique des administrateurs sinon.
 * Décor : le nom est toujours écrit à côté, ou donné au survol.
 */
export function Face({ name, admin, size = "default", className }: { name: string; admin?: boolean; size?: keyof typeof SIZES; className?: string }) {
  const admins = useContext(Admins);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={avatarUri(name, admin ?? admins.has(name))} alt="" title={name} aria-hidden width={40} height={40} className={cn("shrink-0 rounded-full select-none", SIZES[size], className)} />
  );
}
