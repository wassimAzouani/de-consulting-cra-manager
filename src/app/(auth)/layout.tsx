import Image from "next/image";
import type { ReactNode } from "react";
import photo from "@/assets/connexion.jpg";
import { APP_NAME } from "@/assets/logo";
import { Logo, LogoMark } from "@/components/logo";
import { getCompany, logoUrl } from "@/server/services/settings";

/**
 * Écrans de connexion, sur toute la fenêtre : la photo à gauche, le formulaire à droite.
 * La colonne de la photo a les proportions de la photo (3 pour 4) : on la voit entière, sans agrandissement.
 * Les mesures (classe `auth`) sont dans globals.css. Sous 1024 px de large, il ne reste que le formulaire.
 */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const company = await getCompany();
  const logo = logoUrl(company);
  return (
    <div className="auth grid min-h-dvh bg-surface lg:grid-cols-[min(50vw,75dvh)_minmax(0,1fr)]">
      {/* La photo reste en place, à la hauteur de la fenêtre, si le formulaire d'en face fait défiler la page. */}
      <div className="relative hidden overflow-hidden bg-plot-work lg:sticky lg:top-0 lg:block lg:h-dvh">
        <div className="absolute inset-0">
          <Image src={photo} alt="" fill preload placeholder="blur" sizes="(min-width: 1024px) 50vw, 1px" className="object-cover object-top" />
        </div>
        {/* Le haut de la photo s'assombrit un peu, pour que le texte blanc s'en détache. */}
        <div className="absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-ink/45 to-transparent" />
        <div className="relative flex flex-col items-center px-[calc(16*var(--u))] pt-[calc(50*var(--u))] text-center text-surface">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={company.name} className="max-h-11 max-w-48 rounded-md bg-surface object-contain p-2" />
          ) : (
            <Logo tone="white" className="text-[clamp(1.125rem,calc(14*var(--u)),1.625rem)]" />
          )}
          <p className="mt-[calc(43*var(--u))] font-display text-[clamp(1.75rem,calc(24*var(--u)),2.875rem)] leading-[1.2] font-semibold tracking-[-0.03em] text-balance">
            Bienvenue sur {APP_NAME}
          </p>
          <p className="mt-[calc(3.5*var(--u))] text-[clamp(0.875rem,calc(9.6*var(--u)),1.125rem)] leading-snug text-balance text-surface/90">
            CRA, congés et missions, au même endroit.
          </p>
        </div>
      </div>
      {/* Le bloc est centré un peu au-dessus du milieu, comme sur la maquette. */}
      <main className="grid place-items-center px-5 py-10 sm:px-8 lg:pt-0 lg:pb-[calc(41*var(--u))]">
        <div className="w-full max-w-[clamp(20rem,calc(264*var(--u)),31rem)] lg:py-6">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={company.name} className="mx-auto max-h-12 max-w-48 object-contain" />
          ) : (
            <LogoMark className="mx-auto h-[clamp(2.25rem,calc(30*var(--u)),3.25rem)]" />
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
