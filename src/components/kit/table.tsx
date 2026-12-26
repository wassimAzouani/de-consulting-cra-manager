import { cn } from "cn";
import { ChevronRight } from "@/components/icons";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { TableCell, TableHead, TableRow } from "@/components/ui/table";

export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** Ligne entièrement cliquable : le lien de la première cellule la recouvre (un seul arrêt au clavier). */
export function LinkRow({ children, className, ...props }: ComponentProps<typeof TableRow>) {
  return (
    <TableRow className={cn("group relative", className)} {...props}>
      {children}
      <TableCell className="w-10 pl-0">
        <ChevronRight className="ml-auto size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
      </TableCell>
    </TableRow>
  );
}

export const RowTitle = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="block outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">
    {children}
  </Link>
);

/** Colonne sans titre visible, annoncée aux lecteurs d'écran. */
export const HiddenHead = ({ children }: { children: ReactNode }) => <TableHead className="w-10"><span className="sr-only">{children}</span></TableHead>;
