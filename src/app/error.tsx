"use client";

import { Button } from "@/components/kit/core";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto grid min-h-[60dvh] max-w-[528px] content-center gap-4 px-6">
      <h1 className="text-2xl">La page n’a pas pu s’afficher</h1>
      <p>Vos données sont enregistrées. Réessayez ; si le problème revient, transmettez la référence {error.digest ?? "inconnue"} à votre administrateur.</p>
      <Button variant="default" className="justify-self-start" onClick={reset}>Réessayer</Button>
    </main>
  );
}
