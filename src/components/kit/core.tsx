import { cn } from "cn";
import { ArrowUpRight, Check, ChevronLeft, CircleDashed, Clock, Info, Inbox, Loader, Lock, Pencil, TrendDown, TrendUp, Warning, X, type Icon } from "@/components/icons";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Face } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button as BaseButton, buttonVariants } from "@/components/ui/button";
import { Empty as EmptyRoot, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

/**
 * Briques de l'application, composées à partir de shadcn/ui (src/components/ui).
 * Les écrans n'utilisent que ce dossier : un changement de style se fait à un seul endroit.
 */

/* ---------- Boutons ---------- */

type Look = Pick<ComponentProps<typeof BaseButton>, "variant" | "size">;

/** Discret par défaut : le bleu (`variant="default"`) est réservé à l'action principale de l'écran. */
export function Button({
  variant = "outline", pending, children, disabled, type = "button", ...props
}: Omit<ComponentProps<typeof BaseButton>, "asChild"> & { pending?: boolean }) {
  return (
    <BaseButton type={type} variant={variant} disabled={disabled || pending} aria-busy={pending} {...props}>
      {pending ? <Loader className="animate-spin" aria-hidden /> : null}
      {children}
    </BaseButton>
  );
}

export function LinkButton({ variant = "outline", size, className, ...props }: Look & ComponentProps<typeof Link>) {
  return <Link data-slot="button" data-variant={variant} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

/** Téléchargements et routes d'API : pas de navigation côté client. */
export function AnchorButton({ variant = "outline", size, className, ...props }: Look & ComponentProps<"a">) {
  return <a data-slot="button" data-variant={variant} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export const TextLink = ({ className, ...props }: ComponentProps<typeof Link>) => (
  <Link className={cn("inline-flex min-h-6 items-center gap-1 rounded-sm text-sm font-medium text-link underline-offset-4 hover:underline", className)} {...props} />
);

export const BackLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <TextLink href={href} className="-ml-1 text-muted-foreground"><ChevronLeft className="size-4" aria-hidden />{children}</TextLink>
);

/* ---------- Personnes ---------- */

export { Face };

/** Pastille, nom, et une précision facultative dessous. */
export function Person({ name, detail, size }: { name: string; detail?: ReactNode; size?: "sm" | "default" | "lg" }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Face name={name} size={size} />
      <span className="min-w-0">
        <span className="block truncate font-medium text-ink">{name}</span>
        {detail ? <span className="block truncate text-sm text-muted-foreground">{detail}</span> : null}
      </span>
    </span>
  );
}

/* ---------- États ---------- */

type Tone = "sand" | "cream" | "mint" | "rose" | "sky";

export function Tag({ tone, icon: Icon, children }: { tone: Tone; icon?: Icon; children: ReactNode }) {
  return <Badge variant={tone}>{Icon ? <Icon strokeWidth={2.25} aria-hidden /> : null}{children}</Badge>;
}

const CRA_STATES = {
  missing: ["sand", CircleDashed, "Non commencé"],
  draft: ["sand", Pencil, "Brouillon"],
  submitted: ["cream", Clock, "À valider"],
  approved: ["mint", Lock, "Validé"],
  rejected: ["rose", Warning, "À corriger"],
} as const;
export type CraState = keyof typeof CRA_STATES;
export function CraTag({ status, own }: { status: CraState; own?: boolean }) {
  const [tone, icon, label] = CRA_STATES[status];
  return <Tag tone={tone} icon={icon}>{own && status === "submitted" ? "En validation" : label}</Tag>;
}

const LEAVE_STATES = {
  pending: ["cream", Clock, "En attente"],
  approved: ["mint", Check, "Validé"],
  refused: ["rose", X, "Refusé"],
  cancelled: ["sand", X, "Annulé"],
} as const;
export function LeaveTag({ status }: { status: keyof typeof LEAVE_STATES }) {
  const [tone, icon, label] = LEAVE_STATES[status];
  return <Tag tone={tone} icon={icon}>{label}</Tag>;
}

/* ---------- Mise en page ---------- */

export function PageHeader({ title, description, children, back }: {
  title: ReactNode; description?: ReactNode; children?: ReactNode; back?: { href: string; label: string };
}) {
  return (
    <header className="mb-6 lg:mb-8">
      {back ? <div className="mb-1 lg:hidden"><BackLink href={back.href}>{back.label}</BackLink></div> : null}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-2xl lg:text-3xl">{title}</h1>
          {description ? <p className="mt-1 text-muted-foreground">{description}</p> : null}
        </div>
        {children ? <div className="flex flex-wrap items-center gap-3">{children}</div> : null}
      </div>
    </header>
  );
}

/** Pastille d'icône d'une tuile : un fond très pâle dans la couleur de ce dont parle le chiffre. Elle repère la tuile, elle ne la peint pas. */
const STAT_TONES = {
  orange: "bg-cream text-ink", green: "bg-mint text-coal", red: "bg-rose text-danger", sky: "bg-wash text-link",
  gray: "bg-canvas text-stone", purple: "bg-blue/15 text-coal",
};

/**
 * Tuile de chiffre clé, case d'une grille bento. En haut : l'icône, le libellé, et la flèche si la tuile mène quelque part.
 * En bas : la valeur en grand suivie de son unité (« sur 6 », « jours »), une précision en pastille à droite,
 * puis un petit visuel qui dit de quoi le chiffre est fait (`children` : visages, jauge, mini-colonnes).
 */
export function Stat({ label, value, unit, hint, trend, tone, icon: Glyph, href, children }: {
  label: string; value: ReactNode; unit?: string; hint?: ReactNode; trend?: "up" | "down"; tone: keyof typeof STAT_TONES; icon: Icon; href?: string; children?: ReactNode;
}) {
  const Trend = trend === "up" ? TrendUp : trend === "down" ? TrendDown : null;
  const look = "card group @container flex min-h-40 flex-col p-4 sm:p-5";
  const body = (
    <>
      <span className="flex items-start gap-2.5">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-md", STAT_TONES[tone])}><Glyph className="size-4.5" strokeWidth={1.75} aria-hidden /></span>
        <span className="min-w-0 flex-1 self-center text-sm leading-5 font-medium text-pretty text-coal">{label}</span>
        {href ? <ArrowUpRight className="mt-1.5 hidden size-4 shrink-0 text-ash @[11rem]:block transition-[color,translate] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink" strokeWidth={2} aria-hidden /> : null}
      </span>
      <span className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-1 pt-4">
        {/* Un mot (« Demain », « En cours ») reste plus petit qu'un nombre : il doit tenir sur une ligne. */}
        <span className={cn("figure tabular text-2xl whitespace-nowrap text-ink", typeof value !== "string" && "@[11rem]:text-3xl")}>
          {value}{unit ? <span className="ml-1.5 text-sm font-normal tracking-normal text-muted-foreground">{unit}</span> : null}
        </span>
        {hint ? (
          <span className={cn("mb-1 inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-semibold whitespace-nowrap", tone === "red" ? "bg-rose text-danger" : "bg-canvas text-coal")}>
            {hint}{Trend ? <Trend className="size-3.5" strokeWidth={2.25} aria-hidden /> : null}
          </span>
        ) : null}
      </span>
      {children ? <span className="mt-3 flex min-h-7 min-w-0 items-center">{children}</span> : null}
    </>
  );
  return href
    ? <Link href={href} className={cn(look, "transition-shadow hover:shadow-md")}>{body}</Link>
    : <div className={look}>{body}</div>;
}

/** Les personnes derrière un chiffre : pastilles qui se chevauchent, puis les prénoms. `empty` quand il n'y a personne. */
export function Faces({ names, empty, max = 4 }: { names: string[]; empty: string; max?: number }) {
  if (!names.length) return <span className="text-sm text-muted-foreground">{empty}</span>;
  const shown = names.slice(0, names.length > max ? max - 1 : max);
  const first = (n: string) => n.trim().split(/\s+/)[0]!;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="flex shrink-0 -space-x-1">
        {shown.map((n) => <Face key={n} name={n} size="sm" className="size-7 ring-2 ring-surface" />)}
        {names.length > shown.length ? <span className="tabular z-10 grid h-7 min-w-7 place-items-center rounded-full bg-canvas px-1 text-xs font-semibold text-coal ring-2 ring-surface" aria-hidden>+{names.length - shown.length}</span> : null}
      </span>
      <span className="truncate text-sm text-muted-foreground @max-[11rem]:sr-only">{names.length > 3 ? `${first(names[0]!)}, ${first(names[1]!)} et ${names.length - 2} autres` : new Intl.ListFormat("fr", { type: "conjunction" }).format(names.map(first))}</span>
    </span>
  );
}

/** Mini-colonnes : la suite dont le chiffre est le dernier terme. Décor : les valeurs sont lisibles ailleurs. */
export function Spark({ values }: { values: { key: string; value: number; on?: boolean }[] }) {
  const most = Math.max(1, ...values.map((v) => v.value));
  return (
    <span className="flex h-7 w-full items-end gap-1" aria-hidden>
      {values.map((v) => <span key={v.key} className={cn("min-h-0.5 flex-1 rounded-xs", v.on ? "bg-coal" : "bg-hairline")} style={{ height: `${(v.value / most) * 100}%` }} />)}
    </span>
  );
}

/** Jauge fine : la part faite d'un tout. Décor : le chiffre de la tuile dit la même chose. */
export const Meter = ({ value, max }: { value: number; max: number }) => (
  <span className="block h-1.5 w-full overflow-hidden rounded-full bg-hairline" aria-hidden>
    <span className="block h-full rounded-full bg-coal" style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }} />
  </span>
);

/**
 * Bloc titré : une carte blanche à filet. `open` : posé à même le papier, pour un tableau ou un contenu principal.
 * `soft` : information d'appoint, même carte. `compact` : case d'une grille bento, titre en 16.
 */
export function Section({ title, description, action, children, className, look = "line", compact }: {
  title: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; look?: "line" | "soft" | "open"; compact?: boolean;
}) {
  return (
    <section className={cn(look !== "open" && (compact ? "card p-4 sm:p-5" : "card p-4 sm:p-6"), className)}>
      <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className={compact ? "text-base" : "text-lg"}>{title}</h2>
          {description ? <p className="text-sm text-pretty text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ title, children, action, icon: Icon = Inbox }: { title: string; children?: ReactNode; action?: ReactNode; icon?: Icon }) {
  return (
    <EmptyRoot className="border border-dashed border-line in-[.card]:border-0 in-[.card]:bg-muted">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Icon strokeWidth={1.75} aria-hidden /></EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {children ? <EmptyDescription>{children}</EmptyDescription> : null}
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </EmptyRoot>
  );
}

const NOTICE_ICONS: Record<Tone, Icon> = { sand: Info, cream: Clock, mint: Lock, rose: Warning, sky: Info };
export function Notice({ tone = "cream", title, children, action }: { tone?: Tone; title: string; children?: ReactNode; action?: ReactNode }) {
  const Icon = NOTICE_ICONS[tone];
  return (
    <Alert role="status" variant={tone} className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <Icon className="mt-0.5 size-5 shrink-0 self-start" strokeWidth={1.75} aria-hidden />
      <div className="min-w-0 flex-1 basis-60">
        <AlertTitle>{title}</AlertTitle>
        {children ? <AlertDescription>{children}</AlertDescription> : null}
      </div>
      {action}
    </Alert>
  );
}

/** Bascule entre vues portées par l'adresse. */
export function Tabs({ label, items }: { label: string; items: { href: string; label: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="inline-flex rounded-md bg-hairline/70 p-0.5">
      {items.map((t) => (
        <Link
          key={t.label}
          href={t.href}
          scroll={false}
          aria-current={t.active ? "page" : undefined}
          className={cn("inline-flex h-8 items-center rounded-sm px-3.5 text-sm font-medium whitespace-nowrap transition-colors pointer-coarse:h-9", t.active ? "bg-card text-ink shadow-sm" : "text-stone hover:text-ink")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
