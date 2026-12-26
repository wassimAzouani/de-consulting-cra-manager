import { APP_NAME } from "@/assets/logo";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const manrope = localFont({ src: "../assets/fonts/manrope.woff2", weight: "200 800", variable: "--font-manrope", display: "swap" });

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s, ${APP_NAME}` },
  description: "Comptes rendus d’activité, congés et missions.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Lire les en-têtes rend chaque page dynamique : le jeton CSP est propre à chaque requête.
  await headers();
  return (
    <html lang="fr" className={manrope.variable}>
      <body>
        {children}
        <Toaster
          // En haut : en bas, il couvrirait « Signer et soumettre ».
          position="top-center"
          toastOptions={{ classNames: { toast: "!rounded-xl !border-0 !bg-surface !text-ink !font-sans !text-sm !shadow-lg", actionButton: "!bg-brand !text-ink !font-medium !rounded-md !h-9 !px-3" } }}
        />
      </body>
    </html>
  );
}
