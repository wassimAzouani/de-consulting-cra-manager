"use client";

import { X } from "@/components/icons";
import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Button } from "./kit/core";
import { Select } from "./kit/form";

export interface Filter {
  name: string;
  label: string;
  /** Libellé de l'option « aucun filtre ». Absent : le filtre a toujours une valeur. */
  all?: string;
  /** Valeur appliquée par la page quand l'adresse n'en donne pas. */
  fallback?: string;
  options: { value: string; label: string }[];
}

/** Filtres portés par l'adresse : la vue se partage, et le bouton Retour fonctionne. */
export function UrlFilters({ filters }: { filters: Filter[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const go = (next: URLSearchParams) => start(() => router.replace(`?${next}`, { scroll: false }));
  const used = filters.some((f) => params.get(f.name));
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center" aria-busy={pending}>
      {filters.map((f) => (
        <Select
          key={f.name} label={f.label} hideLabel size="sm" className="sm:w-auto sm:max-w-60 sm:min-w-44" filtered={Boolean(params.get(f.name))}
          value={params.get(f.name) ?? f.fallback ?? ""} options={f.all ? [{ value: "", label: f.all }, ...f.options] : f.options}
          onValueChange={(value) => {
            const next = new URLSearchParams(params);
            if (value) next.set(f.name, value);
            else next.delete(f.name);
            go(next);
          }}
        />
      ))}
      {used ? (
        <Button variant="ghost" size="sm" onClick={() => {
          const next = new URLSearchParams(params);
          filters.forEach((f) => next.delete(f.name));
          go(next);
        }}>
          <X aria-hidden /> Effacer les filtres
        </Button>
      ) : null}
    </div>
  );
}
