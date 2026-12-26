import { Tabs } from "@/components/kit/core";

const ITEMS = [
  { href: "/gestion/conges", label: "Demandes" },
  { href: "/gestion/conges/types", label: "Types d’absence" },
  { href: "/gestion/conges/jours-feries", label: "Jours fériés" },
] as const;

/**
 * Les trois vues de « Congés de l'équipe » : les demandes, puis ce qui règle leur décompte (types d'absence, jours fériés).
 * Trois pages de même niveau : `shell.tsx` (`SIBLINGS`) les garde hors du fil d'Ariane.
 */
export const LeaveTabs = ({ current }: { current: (typeof ITEMS)[number]["href"] }) => (
  <div className="mb-6 max-w-full overflow-x-auto lg:mb-8">
    <Tabs label="Congés de l’équipe" items={ITEMS.map((i) => ({ ...i, active: i.href === current }))} />
  </div>
);
