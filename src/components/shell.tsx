"use client";

import { cn } from "cn";
import { APP_NAME } from "@/assets/logo";
import { Logo, LogoMark } from "@/components/logo";
import { Beach, Building, CalendarDays, CalendarTeam, ChevronDown, ChevronLeft, ChevronUp, ClipboardCheck, Home, LogOut, Luggage, Menu, Settings, User, Users, type Icon } from "@/components/icons";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem,
  SidebarProvider, useSidebar,
} from "@/components/ui/sidebar";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatMonthTitle } from "@/domain/dates";
import { keepAliveAction, signOutAction } from "@/server/actions";
import { Button, Face } from "./kit/core";
import { Dialog, DialogActions } from "./kit/dialog";
import { Search, type SearchEntry } from "./search";

interface Item {
  href: string;
  label: string;
  short?: string;
  icon: Icon;
  count?: number;
}

export interface ShellProps {
  user: { name: string; admin: boolean; staff: boolean; tracksCra: boolean };
  company: { name: string; logo: string | null };
  counts: { cra: number; leave: number };
  /** Fiches que la recherche peut ouvrir. Vide pour un salarié. */
  directory: { people: { id: string; name: string; staff: boolean }[]; clients: { id: string; name: string }[] };
  idleMinutes: number;
  children: ReactNode;
}

function navigation({ user, counts }: Pick<ShellProps, "user" | "counts">) {
  const home: Item = { href: "/accueil", label: "Accueil", icon: Home };
  const calendar: Item = { href: "/calendrier", label: "Calendrier", icon: CalendarTeam };
  const own: Item[] = [
    ...(user.tracksCra ? [{ href: "/cra", label: "Mon CRA", short: "CRA", icon: CalendarDays }] : []),
    ...(user.staff ? [{ href: "/conges", label: "Mes congés", short: "Congés", icon: Luggage }] : []),
  ];
  const foot: Item[] = [{ href: "/parametres", label: "Paramètres", icon: Settings }];
  if (!user.admin) return { groups: [{ items: [home] }, { title: "Mon espace", items: own }, { title: "Équipe", items: [calendar] }], foot, tabs: [home, ...own, calendar] };
  const review: Item[] = [
    { href: "/gestion/cra", label: "CRA", icon: ClipboardCheck, count: counts.cra },
    { href: "/gestion/conges", label: "Congés", icon: Beach, count: counts.leave },
  ];
  const manage: Item[] = [
    { href: "/gestion/clients", label: "Clients et missions", icon: Building },
    { href: "/gestion/salaries", label: "Salariés", icon: Users },
  ];
  return {
    groups: [{ items: [home, calendar] }, { title: "Équipe", items: [...review, ...manage] }, ...(own.length ? [{ title: "Mon espace", items: own }] : [])],
    foot,
    tabs: [home, ...review, calendar],
  };
}

/**
 * Cadre de l'application : à gauche, un panneau vert flottant (menu en haut, compte en bas) ;
 * à droite, la barre du haut blanche (recherche et files d'attente), puis le contenu en cartes blanches.
 */
export function Shell(props: ShellProps & { sidebarOpen: boolean }) {
  const { children, idleMinutes, sidebarOpen } = props;
  return (
    <TooltipProvider delayDuration={200}>
      <SidebarProvider defaultOpen={sidebarOpen} className="max-lg:flex-col">
        <a href="#contenu" className="sr-only z-50 rounded-md bg-surface px-4 py-3 font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
          Aller au contenu
        </a>
        <AppSidebar {...props} />
        <SidebarInset className="min-w-0">
          <TopBar {...props} />
          {/* 40 px de marge de chaque côté ; 24 sur tablette, 16 sur téléphone. */}
          <main id="contenu" tabIndex={-1} className="w-full flex-1 px-4 pt-6 pb-28 focus:outline-none sm:px-6 lg:px-10 lg:pt-7 lg:pb-10">
            {children}
          </main>
        </SidebarInset>
        <MobileTabs {...props} />
        <IdleGuard minutes={idleMinutes} />
      </SidebarProvider>
    </TooltipProvider>
  );
}

const useActive = () => {
  const path = usePathname();
  return (href: string) => path === href || path.startsWith(`${href}/`);
};

/** `dark` : sur le panneau vert, le logo par défaut passe en blanc et celui de l'entreprise se pose sur un cartouche blanc. */
function Brand({ company, className, dark }: Pick<ShellProps, "company"> & { className?: string; dark?: boolean }) {
  return (
    <Link href="/accueil" className={cn("flex h-12 min-w-0 items-center rounded-md px-2", className)} aria-label={`${company.logo ? company.name : APP_NAME}, accueil`}>
      {company.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={company.logo} alt={company.name} className={cn("max-w-36 object-contain", dark ? "max-h-10 rounded-md bg-surface p-1.5" : "max-h-8")} />
      ) : (
        <Logo tone={dark ? "white" : "color"} className="text-lg" />
      )}
    </Link>
  );
}

function NavItem({ item }: { item: Item }) {
  const on = useActive()(item.href);
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={on} tooltip={item.count ? `${item.label} (${item.count})` : item.label} className={NAV}>
        <Link href={item.href} onClick={() => setOpenMobile(false)} aria-current={on ? "page" : undefined}>
          <item.icon strokeWidth={1.75} aria-hidden />
          <span className="flex-1 truncate">{item.label}{item.count ? <span className="sr-only">, {item.count} à traiter</span> : null}</span>
        </Link>
      </SidebarMenuButton>
      {item.count ? (
        <>
          <SidebarMenuBadge className="top-1/2! right-2.5 -translate-y-1/2 rounded-4xl bg-brand px-1.5 font-semibold text-ink!" aria-hidden>{item.count}</SidebarMenuBadge>
          <span className="absolute top-1 right-1 hidden size-2.5 rounded-full bg-brand ring-2 ring-sidebar group-data-[collapsible=icon]:block" aria-hidden />
        </>
      ) : null}
    </SidebarMenuItem>
  );
}

const GUTTER = "px-3";
/**
 * Ligne du menu : en blanc. La page ouverte s'éclaire, passe en demi-gras et son icône passe au vert vif ;
 * le survol n'est qu'un voile plus léger, pour ne jamais passer pour la page ouverte.
 */
const NAV = "font-medium text-sidebar-foreground hover:bg-surface/8 active:bg-surface/8 data-active:font-semibold data-active:hover:bg-sidebar-accent data-active:[&_svg]:text-brand";
/** 4 px entre deux lignes : deux pastilles voisines (page ouverte et survol) ne se touchent pas. */
const MENU = "gap-1";

function AppSidebar(props: ShellProps) {
  const { groups, foot } = navigation(props);
  return (
    <Sidebar collapsible="icon" variant="floating" className="z-30">
      {/* Le logo, aligné sur les icônes du menu et à mi-hauteur de la barre du haut ; replié, son seul pictogramme. Même hauteur dans les deux états : le menu ne bouge pas. */}
      <SidebarHeader className={cn("flex-row items-center py-1 group-data-[collapsible=icon]:justify-center", GUTTER)}>
        <Brand dark company={props.company} className="px-2.5 group-data-[collapsible=icon]:hidden" />
        <Link href="/accueil" aria-label={`${APP_NAME}, accueil`} className="hidden h-12 w-10 place-items-center rounded-lg outline-hidden ring-sidebar-ring focus-visible:ring-2 group-data-[collapsible=icon]:grid">
          <LogoMark tone="white" className="h-5" />
        </Link>
      </SidebarHeader>
      <Collapse />
      <SidebarContent>
        <nav aria-label="Navigation principale">
          {groups.map((g, i) => (
            <SidebarGroup key={i} className={cn("py-2", GUTTER)}>
              {"title" in g && g.title ? <SidebarGroupLabel className="px-2.5 text-xs font-semibold text-sidebar-foreground">{g.title}</SidebarGroupLabel> : null}
              <SidebarMenu className={MENU}>
                {g.items.map((item) => <NavItem key={item.href} item={item} />)}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>
      {/* Toujours visible : seule la liste au-dessus défile. Les réglages, puis le compte, qui porte la déconnexion. */}
      <SidebarFooter className={cn("gap-2 pt-2 pb-3", GUTTER)}>
        {foot.length ? (
          <nav aria-label="Réglages" className="w-full">
            <SidebarMenu className={MENU}>{foot.map((item) => <NavItem key={item.href} item={item} />)}</SidebarMenu>
          </nav>
        ) : null}
        <Account dock user={props.user} />
      </SidebarFooter>
    </Sidebar>
  );
}

/** Sous-pages qui sont des onglets de leur écran (voir `LeaveTabs`), pas des fiches : pas de fil d'Ariane. */
const SIBLINGS = new Set(["/gestion/conges/types", "/gestion/conges/jours-feries", "/parametres/securite", "/parametres/entreprise", "/parametres/regles", "/parametres/journal"]);

/** Où l'on est : groupe, écran, puis fiche ouverte. L'écran devient un lien de retour quand une fiche est ouverte. */
function trail(path: string, props: ShellProps): { icon?: Icon; crumbs: { label: string; href?: string }[] } {
  const { groups, foot } = navigation(props);
  for (const g of [...groups, { items: foot }]) {
    const item = g.items.find((i) => path === i.href || path.startsWith(`${i.href}/`));
    if (!item) continue;
    const month = /\/(\d{4}-\d{2})$/.exec(path)?.[1];
    const detail =
      path === item.href || SIBLINGS.has(path) ? null
      : month ? formatMonthTitle(month)
      : path.endsWith("/nouveau") ? "Nouveau salarié"
      : item.href === "/gestion/clients" ? "Fiche client" : "Fiche";
    return {
      icon: item.icon,
      crumbs: [
        ...("title" in g && g.title ? [{ label: g.title }] : []),
        { label: item.label, href: detail ? (month && item.href === "/gestion/cra" ? `${item.href}?mois=${month}` : item.href) : undefined },
        ...(detail ? [{ label: detail }] : []),
      ],
    };
  }
  return { crumbs: [] };
}

/** Où l'on est : l'icône de la rubrique, dans la même pastille que les tuiles de l'accueil, puis le chemin jusqu'à la page ouverte. */
function Place(props: ShellProps) {
  const { icon: Glyph, crumbs } = trail(usePathname(), props);
  if (!Glyph) return <span className="flex-1 max-lg:hidden" />;
  const last = crumbs.length - 1;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5 max-lg:hidden">
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-wash text-ink" aria-hidden><Glyph className="size-4.5" strokeWidth={1.75} /></span>
      <Breadcrumb aria-label="Fil d’Ariane" className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((c, i) => (
            <Fragment key={c.label}>
              {i ? <BreadcrumbSeparator /> : null}
              <BreadcrumbItem className={cn("whitespace-nowrap", i === last && "min-w-0 font-semibold text-ink")}>
                {c.href ? <BreadcrumbLink asChild><Link href={c.href}>{c.label}</Link></BreadcrumbLink>
                  : i === last ? <span className="truncate" aria-current="page">{c.label}</span> : c.label}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
    </div>
  );
}

/** En tête du panneau : il le réduit à ses icônes, ou le déplie. */
/**
 * Poignée de repli : une pastille blanche à cheval sur le bord du panneau, à hauteur du logo.
 * Hors de la colonne des icônes, pour ne jamais passer pour une page du menu ; au même endroit, panneau ouvert ou replié.
 */
function Collapse() {
  const { state, toggleSidebar } = useSidebar();
  const closed = state === "collapsed";
  const label = closed ? "Déplier le menu" : "Réduire le menu";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button" onClick={toggleSidebar} aria-expanded={!closed} aria-label={label}
          className="absolute top-6 -right-2 grid size-6 place-items-center rounded-full bg-surface text-ink shadow-md outline-hidden transition-colors after:absolute after:-inset-2 hover:bg-wash focus-visible:ring-2 focus-visible:ring-brand-deep max-lg:hidden"
        >
          <ChevronLeft className={cn("size-3.5 transition-transform duration-200", closed && "rotate-180")} strokeWidth={2.25} aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{label} (Ctrl+B)</TooltipContent>
    </Tooltip>
  );
}

/** Ce que la recherche sait ouvrir : les pages du menu, puis les fiches de l'administrateur. */
function useEntries(props: ShellProps): SearchEntry[] {
  const { user, counts, directory } = props;
  return useMemo(() => {
    const { groups, foot } = navigation({ user, counts });
    return [
      ...[...groups.flatMap((g) => g.items), ...foot].map((i) => ({ href: i.href, label: i.label, group: "Pages", icon: i.icon })),
      { href: "/parametres/securite", label: "Mot de passe et sécurité", group: "Pages", icon: User },
      ...directory.people.map((p) => ({ href: `/gestion/salaries/${p.id}`, label: p.name, group: p.staff ? "Salariés" : "Administrateurs", icon: User })),
      ...directory.clients.map((c) => ({ href: `/gestion/clients/${c.id}`, label: c.name, group: "Clients", icon: Building })),
    ];
  }, [user, counts, directory]);
}

/** Une file d'attente de l'administrateur : son nom quand la barre a la place, toujours son compteur. */
function Queue({ href, label, icon: Icon, count }: { href: string; label: string; icon: Icon; count: number }) {
  const text = `${label} : ${count || "aucun"}`;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link href={href} aria-label={text} className="group/file flex h-10 shrink-0 items-center gap-2 rounded-md px-2.5 text-sm font-medium text-coal transition-colors hover:bg-canvas hover:text-ink">
          <Icon className="size-5" strokeWidth={1.75} aria-hidden />
          <span className="hidden @5xl:inline" aria-hidden>{label}</span>
          <span className={cn("tabular grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-xs font-semibold", count ? "bg-brand text-ink" : "bg-canvas text-stone group-hover/file:bg-surface")} aria-hidden>{count}</span>
        </Link>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="@5xl:hidden">{text}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Barre du haut. À partir de 1024 px, un bandeau flottant dans le langage des cartes, aligné sur elles et sur le haut du panneau :
 * à gauche où l'on est, à droite la recherche puis les files d'attente de l'administrateur. Il reste en place quand la page défile,
 * et le contenu s'efface dessous dans un fondu. En dessous de 1024 px, une barre simple : le menu, le logo, le compte.
 */
function TopBar(props: ShellProps) {
  const { setOpenMobile } = useSidebar();
  const entries = useEntries(props);
  const { user, counts } = props;
  return (
    <header className="z-20 shrink-0 bg-surface max-lg:border-b lg:sticky lg:top-0 lg:px-10 lg:pt-2 lg:after:pointer-events-none lg:after:absolute lg:after:inset-x-0 lg:after:top-full lg:after:h-4 lg:after:bg-linear-to-b lg:after:from-surface lg:after:to-transparent">
      <div className="@container flex h-14 items-center gap-2 px-2 sm:px-4 lg:card lg:gap-3 lg:pr-2 lg:pl-3">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpenMobile(true)} aria-label="Ouvrir le menu"><Menu className="size-5.5" aria-hidden /></Button>
        <Brand company={props.company} className="lg:hidden" />
        <Place {...props} />
        <Search entries={entries} className="w-80 min-w-52 shrink max-lg:hidden" />
        {user.admin ? (
          <>
            <span className="h-6 w-px shrink-0 bg-hairline max-lg:hidden" aria-hidden />
            <nav aria-label="À traiter" className="flex shrink-0 items-center gap-0.5 max-lg:hidden">
              <Queue href="/gestion/cra?statut=submitted" label="CRA à valider" icon={ClipboardCheck} count={counts.cra} />
              <Queue href="/gestion/conges" label="Congés à traiter" icon={Beach} count={counts.leave} />
            </nav>
          </>
        ) : null}
        <div className="ml-auto shrink-0 lg:hidden"><Account user={user} /></div>
      </div>
    </header>
  );
}

/**
 * Le compte. `dock` : sa carte au pied du panneau vert, réduite à la pastille quand le panneau est replié ; elle ne sert qu'à se déconnecter,
 * « Paramètres » étant juste au-dessus. Dans la barre du haut (téléphone, tablette), où le panneau est fermé, le menu mène aussi aux paramètres.
 */
function Account({ user, dock }: Pick<ShellProps, "user"> & { dock?: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  const role = user.admin ? "Administrateur" : "Salarié";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {dock ? (
          <button
            type="button" aria-label={`Mon compte, ${user.name}`}
            className="group/compte flex w-full items-center gap-2.5 rounded-lg bg-surface/10 p-2 text-left outline-hidden ring-sidebar-ring transition-colors hover:bg-surface/15 focus-visible:ring-2 data-open:bg-surface/15 group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0"
          >
            <Face name={user.name} admin={user.admin} />
            <span className="min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
              <span className="block truncate text-sm font-semibold text-sidebar-foreground">{user.name}</span>
              <span className="block truncate text-xs text-sidebar-foreground">{role}</span>
            </span>
            <ChevronUp className="size-4 shrink-0 text-sidebar-foreground/65 transition-transform group-data-open/compte:rotate-180 group-data-[collapsible=icon]:hidden" aria-hidden />
          </button>
        ) : (
          <button
            type="button" aria-label={`Mon compte, ${user.name}`}
            className="group flex h-11 shrink-0 items-center gap-2.5 rounded-md p-1 text-left transition-colors hover:bg-accent data-open:bg-accent sm:pr-2.5"
          >
            <Face name={user.name} admin={user.admin} />
            <span className="leading-tight max-sm:hidden">
              <span className="block text-sm font-semibold">{user.name}</span>
              <span className="block text-xs text-muted-foreground">{role}</span>
            </span>
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-data-open:rotate-180 max-sm:hidden" aria-hidden />
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side={dock ? "top" : "bottom"} align={dock ? "start" : "end"} sideOffset={8} collisionPadding={8} className="w-60">
        <DropdownMenuLabel className="sm:hidden">
          <span className="block text-sm font-semibold text-ink">{user.name}</span>
          <span className="block font-normal text-muted-foreground">{role}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="sm:hidden" />
        {dock ? null : (
          <>
            <DropdownMenuItem onSelect={() => router.push("/parametres")}><Settings aria-hidden /> Paramètres</DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onSelect={() => start(() => signOutAction())}><LogOut aria-hidden /> Se déconnecter</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MobileTabs(props: ShellProps) {
  const active = useActive();
  const { tabs } = navigation(props);
  return (
    <nav aria-label="Navigation rapide" className="fixed inset-x-0 bottom-0 z-30 border-t bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="grid auto-cols-fr grid-flow-col">
        {tabs.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={active(t.href) ? "page" : undefined}
              className={cn("relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold", active(t.href) ? "text-ink" : "text-muted-foreground")}
            >
              {active(t.href) ? <span className="absolute top-0 h-[3px] w-9 rounded-b-full bg-brand-deep" aria-hidden /> : null}
              <t.icon className="size-5" strokeWidth={1.75} aria-hidden />
              {t.short ?? t.label}
              {t.count ? (
                <span className="tabular absolute top-1 left-[calc(50%+8px)] min-w-4 rounded-full bg-brand px-1 text-center text-xs leading-4 font-semibold text-ink">
                  {t.count}<span className="sr-only"> à traiter</span>
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Prévient deux minutes avant la déconnexion ; le serveur reste seul juge. */
function IdleGuard({ minutes }: { minutes: number }) {
  const [warn, setWarn] = useState(false);
  const last = useRef(0);
  const synced = useRef(0);
  const [pending, start] = useTransition();

  useEffect(() => {
    last.current = synced.current = Date.now();
    const touch = () => {
      last.current = Date.now();
      // Lire ou cliquer sans charger de page compte aussi comme de l'activité.
      if (last.current - synced.current > 5 * 60_000) {
        synced.current = last.current;
        void keepAliveAction();
      }
    };
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(() => {
      const idle = Date.now() - last.current;
      if (idle > minutes * 60_000) window.location.assign("/connexion?motif=inactivite");
      else setWarn(idle > (minutes - 2) * 60_000);
    }, 10_000);
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, touch));
    };
  }, [minutes]);

  const stay = () =>
    start(async () => {
      if (!(await keepAliveAction())) return window.location.assign("/connexion?motif=inactivite");
      last.current = synced.current = Date.now();
      setWarn(false);
    });
  return (
    <Dialog open={warn} onOpenChange={(o) => !o && stay()} title="Toujours là ?" description="Sans activité, vous serez déconnecté dans moins de deux minutes.">
      <DialogActions>
        <Button variant="default" pending={pending} onClick={stay}>Rester connecté</Button>
      </DialogActions>
    </Dialog>
  );
}
