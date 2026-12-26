import { Skeleton } from "@/components/ui/skeleton";

/** Même ossature que les écrans : un titre, une rangée de tuiles, puis des cartes. */
export default function Loading() {
  return (
    <div role="status" aria-label="Chargement">
      <Skeleton className="mb-6 h-9 w-64 lg:mb-8" />
      <div className="grid gap-4 lg:gap-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-6">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-lg" />)}</div>
        <Skeleton className="h-56 rounded-lg" />
        <div className="grid gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
      </div>
    </div>
  );
}
