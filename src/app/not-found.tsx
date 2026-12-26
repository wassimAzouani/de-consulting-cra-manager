import { LinkButton } from "@/components/kit/core";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-[528px] content-center gap-4 px-6">
      <h1 className="text-2xl">Page introuvable</h1>
      <p>Cette page n’existe pas, ou vous n’y avez pas accès.</p>
      <LinkButton href="/accueil" variant="default" className="justify-self-start">Aller à l’accueil</LinkButton>
    </main>
  );
}
