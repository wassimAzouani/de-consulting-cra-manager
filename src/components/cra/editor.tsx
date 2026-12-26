"use client";

import { cn } from "cn";
import { Building, Check, ChevronLeft, ChevronRight, CircleDashed, Clock, CloudAlert, CloudCheck, Copy, Download, Eraser, Loader, Lock, Comment, Pencil, Plus, Trash, Undo, Warning, type Icon } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  computeTotals, copyMonth, fill, getMinutes, isExceptional, moveTo, roomFor, setMinutes, workedOn,
  type CraDay, type CraLine, type CraTotals, type Entries,
} from "@/domain/cra";
import { addMonths, capitalize, formatDateLong, formatDateShort, formatDateTime, formatDays, formatMonth, formatMonthTitle, formatNumber, monthName, ofMonth } from "@/domain/dates";
import { sheetAction } from "@/server/actions";
import type { CraSheet } from "@/server/services/cra";
import { AnchorButton, Button, CraTag, Face, LinkButton, Notice } from "../kit/core";
import { ActionButton, Dialog, DialogActions } from "../kit/dialog";
import { Select, Textarea } from "../kit/form";
import { Hero, ON_NIGHT, type KpiTone } from "../home/figures";
import { DesktopGrid } from "./grid";
import { MobileMonth } from "./mobile";
import { SubmitDialog } from "./submit";
import { useSheet, type SaveState } from "./use-sheet";

export interface GridProps {
  sheet: CraSheet;
  lines: CraLine[];
  entries: Entries;
  notes: Record<string, string>;
  totals: CraTotals;
  readOnly: boolean;
  activeKey: string | null;
  onActivate: (key: string) => void;
  /** Pose une valeur ; `merge` la rattache au geste en cours. */
  onSet: (line: CraLine, day: CraDay, minutes: number, merge?: boolean) => void;
  /** Reprend sur cette ligne un jour déjà rempli par d'autres. */
  onMove: (line: CraLine, day: CraDay) => void;
  onFill: (line: CraLine, days?: CraDay[]) => void;
  onNote: (date: string) => void;
}

interface Props {
  sheet: CraSheet;
  previous: Entries | null;
  /** Vue de l'administrateur sur le CRA d'un salarié. */
  review?: boolean;
  nav: { previous: string | null; next: string | null };
  afterReview?: string;
}

export function CraEditor({ sheet, previous, review = false, nav, afterReview = "/gestion/cra" }: Props) {
  const router = useRouter();
  const { draft, state, canUndo, change, undo, flush, getId } = useSheet(sheet, sheet.status === "approved" || (sheet.status === "submitted" && !review));
  const [editing, setEditing] = useState(false);
  const [showInternal, setShowInternal] = useState(false);
  const [noteDate, setNoteDate] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const readOnly = review
    ? !editing || sheet.status === "approved"
    : sheet.status === "approved" || sheet.status === "submitted";

  const { entries, notes } = draft;
  const totals = useMemo(
    () => computeTotals(entries, sheet.lines, sheet.days, notes, sheet.dayMinutes),
    [entries, notes, sheet.lines, sheet.days, sheet.dayMinutes],
  );
  const hasTime = (l: CraLine) => (totals.byLine[l.key] ?? 0) > 0;
  const internalUsed = sheet.lines.some((l) => !l.billable && hasTime(l));
  const missions = sheet.lines.filter((l) => l.billable);
  const internalOpen = showInternal || (!readOnly && missions.length === 0);
  const lines = sheet.lines.filter((l) => (l.billable ? !readOnly || hasTime(l) : hasTime(l) || (!readOnly && internalOpen)));

  const [activeKey, setActiveKey] = useState<string | null>(() => sheet.lines.find((l) => l.editable)?.key ?? null);
  const active = lines.find((l) => l.key === activeKey && l.editable) ?? lines.find((l) => l.editable) ?? null;

  const setCell = useCallback(
    (line: CraLine, day: CraDay, minutes: number, merge = false) => {
      change((d) => {
        const value = Math.min(minutes, roomFor(d.entries, line, day, sheet.unit, sheet.dayMinutes));
        // Une ligne fermée reste effaçable.
        const next = minutes === 0 ? 0 : value;
        if (next === getMinutes(d.entries, line.key, day.date)) return d;
        return { ...d, entries: setMinutes(d.entries, line.key, day.date, next) };
      }, merge);
      if (minutes > 0 && isExceptional(day) && !notes[day.date]) setNoteDate(day.date);
    },
    [change, notes, sheet.unit, sheet.dayMinutes],
  );

  const withUndo = useCallback((message: string) => toast(message, { id: "cra-undo", action: { label: "Annuler", onClick: undo } }), [undo]);

  const fillLine = useCallback(
    (line: CraLine, days?: CraDay[]) => {
      const dates = days && new Set(days.map((d) => d.date));
      const next = fill(entries, line, sheet.days, dates);
      if (next === entries) {
        toast(days ? "Cette semaine est déjà complète pour cette ligne." : "Aucun jour libre à compléter sur cette ligne.", { id: "cra-undo" });
        return;
      }
      change((d) => ({ ...d, entries: fill(d.entries, line, sheet.days, dates) }));
      withUndo(days ? `Semaine remplie : ${line.label}` : `Mois complété : ${line.label}`);
    },
    [change, entries, sheet.days, withUndo],
  );

  const moveDay = useCallback(
    (line: CraLine, day: CraDay) => {
      change((d) => ({ ...d, entries: moveTo(d.entries, line, day) }));
      setActiveKey(line.key);
      withUndo(`${capitalize(formatDateShort(day.date))} passé sur ${line.label}`);
    },
    [change, withUndo],
  );

  const copyPrevious = () => {
    if (!previous) return;
    const copied = copyMonth(previous, addMonths(sheet.month, -1), sheet.lines, sheet.days, sheet.dayMinutes);
    if (Object.keys(copied).length === 0) {
      toast("Aucune mission du mois dernier n’est encore ouverte.", { id: "cra-undo" });
      return;
    }
    change((d) => ({ ...d, entries: copied }));
    withUndo(`Temps ${ofMonth(addMonths(sheet.month, -1))} repris`);
  };

  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("textarea, input:not([data-cell])");
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [readOnly, undo]);

  const act = async (action: Parameters<typeof sheetAction>[1]) => {
    if (!(await flush(true))) return { ok: false as const, error: "Votre saisie n’a pas pu être enregistrée." };
    const id = getId();
    if (!id) return { ok: false as const, error: "Ce CRA est vide." };
    const r = await sheetAction(id, action);
    if (r.ok) {
      setEditing(false);
      if (review && (action.kind === "approve" || action.kind === "reject"))
        router.push(r.data.next ? `/gestion/cra/${r.data.next.userId}/${r.data.next.month}` : afterReview);
      else if (action.kind === "delete") router.push(afterReview);
      else router.refresh();
    }
    return r;
  };

  const grid: GridProps = {
    sheet, lines, entries, notes, totals, readOnly,
    activeKey: active?.key ?? null,
    onActivate: setActiveKey,
    onSet: setCell,
    onMove: moveDay,
    onFill: fillLine,
    onNote: setNoteDate,
  };
  const empty = totals.worked === 0;
  /** L'administrateur relit : la page résume, montre et fait décider. Dès qu'il modifie, elle redevient l'éditeur. */
  const reviewing = review && !editing;

  return (
    <div>
      {review ? (
        <header className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <div className="flex min-w-0 items-center gap-4">
            <Face name={sheet.userName} size="lg" className="size-12" />
            <div className="min-w-0">
              <h1 className="truncate text-2xl lg:text-3xl">{sheet.userName}</h1>
              <p className="mt-0.5 truncate text-muted-foreground">{sheet.jobTitle ?? "Poste non renseigné"}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 max-sm:w-full">
            {editing ? <><SaveIndicator state={state} onRetry={() => void flush()} /><CraTag status={sheet.status} /></> : null}
            <MonthNav month={sheet.month} nav={nav} />
            <Downloads sheet={sheet} review />
            {reviewing ? <ReviewTools sheet={sheet} act={act} setEditing={setEditing} /> : null}
          </div>
        </header>
      ) : (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 lg:mb-6">
          <div className="flex items-center gap-1">
            <h1 className="mr-2 text-2xl">{formatMonthTitle(sheet.month)}</h1>
            <MonthLink href={nav.previous} label="Mois précédent" icon={ChevronLeft} />
            <MonthLink href={nav.next} label="Mois suivant" icon={ChevronRight} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {readOnly ? null : <SaveIndicator state={state} onRetry={() => void flush()} />}
            <CraTag status={sheet.status} own />
            <Downloads sheet={sheet} review={false} />
          </div>
        </header>
      )}

      <div className="mb-4 grid gap-3 empty:hidden">
        {state === "conflict" ? (
          <Notice tone="rose" title="Ce CRA a changé ailleurs" action={<Button onClick={() => window.location.reload()}>Recharger</Button>}>
            Un autre onglet ou l’administrateur l’a modifié. Rechargez pour repartir de la dernière version.
          </Notice>
        ) : null}
        {sheet.status === "rejected" && sheet.rejectReason ? (
          <Notice tone="rose" title={review ? "Renvoyé au salarié" : "À corriger avant un nouvel envoi"}>{sheet.rejectReason}</Notice>
        ) : null}
        {!review && sheet.status === "submitted" ? (
          <Notice
            title="Envoyé, en attente de validation"
            action={<ActionButton action={() => act({ kind: "withdraw" })} success="CRA repris"><Pencil className="size-4" aria-hidden /> Reprendre la saisie</ActionButton>}
          >
            Une erreur ? Vous pouvez le reprendre tant qu’il n’est pas validé.
          </Notice>
        ) : null}
        {!review && sheet.status === "approved" ? (
          <Notice tone="mint" title="Validé et verrouillé">Pour le corriger, demandez à l’administrateur de le déverrouiller.</Notice>
        ) : null}
      </div>

      {readOnly ? null : (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {previous ? (
            <Button size="sm" onClick={copyPrevious}><Copy className="size-4" aria-hidden /> Reprendre {monthName(addMonths(sheet.month, -1))}</Button>
          ) : null}
          {internalOpen || internalUsed ? null : (
            <Button size="sm" onClick={() => setShowInternal(true)}><Plus className="size-4" aria-hidden /> Temps interne</Button>
          )}
          <Button size="sm" onClick={() => setNoteDate("")}><Comment className="size-4" aria-hidden /> Commenter un jour</Button>
          {canUndo ? (
            <Button size="sm" variant="ghost" onClick={undo}><Undo className="size-4" aria-hidden /> Annuler</Button>
          ) : null}
          {empty ? null : (
            <Button size="sm" variant="ghost" onClick={() => (change((d) => ({ ...d, entries: {} })), withUndo("Mois vidé"))}>
              <Eraser className="size-4" aria-hidden /> Tout effacer
            </Button>
          )}
        </div>
      )}

      {!readOnly && missions.length === 0 ? (
        <div className="mb-3">
          <Notice tone="sand" title="Aucune mission ouverte ce mois-ci">
            {review ? "Affectez ce salarié à une mission depuis la fiche du client." : "L’administrateur doit vous affecter à une mission. Vous pouvez déjà saisir du temps interne."}
          </Notice>
        </div>
      ) : null}

      {reviewing ? (
        <ReviewSummary sheet={sheet} totals={totals}>
          <ReviewActions sheet={sheet} editing={false} setEditing={setEditing} act={act} flush={flush} night />
        </ReviewSummary>
      ) : null}
      <DesktopGrid {...grid} />
      <MobileMonth {...grid} />

      {reviewing ? <ReviewNotes notes={notes} comment={draft.comment} /> : null}
      {reviewing && sheet.id && sheet.status !== "approved" ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">Supprimer ce CRA efface tout le temps saisi par {sheet.userName} en {formatMonth(sheet.month)}.</p>
          <ActionButton
            variant="destructive" size="sm" action={() => act({ kind: "delete" })} success="CRA supprimé"
            confirm={{ title: "Supprimer ce CRA ?", body: `Tout le temps saisi par ${sheet.userName} en ${formatMonth(sheet.month)} sera effacé.`, label: "Supprimer" }}
          >
            <Trash className="size-4" aria-hidden /> Supprimer ce CRA
          </ActionButton>
        </div>
      ) : null}

      {reviewing ? null : <>
      {totals.byClient.length ? (
        <p className="tabular mt-3 px-1 text-sm">
          <span className="text-muted-foreground">Jours par client : </span>
          {totals.byClient.map((c, i) => <span key={c.id}>{i ? ", " : ""}{c.name} <span className="font-semibold">{formatDays(c.days)}</span></span>)}
        </p>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Notes notes={notes} onEdit={readOnly ? null : setNoteDate} />
        <section className="card p-4 sm:p-6">
          {readOnly ? (
            <>
              <h2 className="mb-2 text-lg">Commentaire du mois</h2>
              <p className="whitespace-pre-wrap">{draft.comment || <span className="text-sm text-muted-foreground">Aucun commentaire.</span>}</p>
            </>
          ) : (
            <Textarea
              label="Commentaire du mois" maxLength={2000} value={draft.comment} disabled={readOnly}
              hint="Visible par l’administrateur, absent du PDF remis au client."
              onChange={(e) => change((d) => ({ ...d, comment: e.target.value }), true)}
            />
          )}
        </section>
      </div>

      {sheet.submittedAt ? (
        <p className="mt-3 px-1 text-sm text-muted-foreground">
          {sheet.signedName && sheet.signedAt
            ? `Signé électroniquement par ${sheet.signedName} le ${formatDateTime(sheet.signedAt)}.`
            : `Soumis par l’administrateur le ${formatDateTime(sheet.submittedAt)}, sans signature du salarié.`}
          {sheet.approvedAt ? ` Validé${sheet.approvedByName ? ` par ${sheet.approvedByName}` : ""} le ${formatDateTime(sheet.approvedAt)}.` : ""}
        </p>
      ) : null}

      <footer className="sticky bottom-[calc(56px+env(safe-area-inset-bottom))] z-20 -mx-4 mt-4 border-t border-border bg-surface px-4 py-3 sm:mx-0 sm:rounded-lg sm:border sm:px-6 sm:shadow-md lg:bottom-4">
        <div className="flex items-center justify-between gap-x-3 gap-y-3 sm:gap-x-6">
          <Coverage totals={totals} />
          <div className="flex shrink-0 justify-end gap-2 sm:gap-3">
            {review ? (
              <ReviewActions sheet={sheet} editing={editing} setEditing={setEditing} act={act} flush={flush} />
            ) : readOnly ? null : (
              <Button variant="default" className="sm:h-12 sm:px-6 sm:text-base" disabled={empty && totals.absent === 0} onClick={async () => (await flush()) && setSubmitting(true)}>
                <span>Signer<span className="max-sm:sr-only"> et soumettre</span></span>
              </Button>
            )}
          </div>
        </div>
      </footer>
      </>}

      <NoteDialog
        key={noteDate ?? "closed"}
        date={noteDate}
        days={sheet.days}
        notes={notes}
        entries={entries}
        onClose={() => setNoteDate(null)}
        onSave={(date, text) =>
          change((d) => {
            const next = { ...d.notes };
            if (text.trim()) next[date] = text.trim();
            else delete next[date];
            return { ...d, notes: next };
          })
        }
      />
      <SubmitDialog
        open={submitting}
        onOpenChange={setSubmitting}
        sheet={sheet}
        totals={totals}
        onSubmit={(signature, acceptIncomplete) => act({ kind: "submit", signature, acceptIncomplete })}
        onFix={(date) => (setSubmitting(false), setNoteDate(date))}
      />
    </div>
  );
}

function MonthLink({ href, label, icon: Icon }: { href: string | null; label: string; icon: typeof ChevronLeft }) {
  if (!href) return <span className="grid size-10 place-items-center text-ash" aria-hidden><Icon className="size-5" /></span>;
  return (
    <LinkButton href={href} variant="ghost" size="icon" aria-label={label}><Icon className="size-5" aria-hidden /></LinkButton>
  );
}

function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === "error")
    return <Button size="sm" variant="destructive" onClick={onRetry}><CloudAlert className="size-4" aria-hidden /> Non enregistré, réessayer</Button>;
  return (
    <span role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground">
      {state === "pending" ? <Loader className="size-4 animate-spin" aria-hidden /> : <CloudCheck className="size-4" aria-hidden />}
      {state === "pending" ? "Enregistrement" : "Enregistré"}
    </span>
  );
}

function Downloads({ sheet, review }: { sheet: CraSheet; review: boolean }) {
  const [open, setOpen] = useState(false);
  if (!sheet.id || sheet.status === "draft" || sheet.status === "rejected") return null;
  const clients = [...new Map(sheet.lines.filter((l) => l.clientId && sheet.entries[l.key]).map((l) => [l.clientId!, l.context]))];
  const url = `/api/cra/${sheet.id}/pdf`;
  if (!review || clients.length === 0)
    return <AnchorButton href={url} download><Download className="size-4" aria-hidden /> PDF</AnchorButton>;
  return (
    <>
      <Button onClick={() => setOpen(true)}><Download className="size-4" aria-hidden /> PDF</Button>
      <Dialog open={open} onOpenChange={setOpen} title="Télécharger en PDF">
        <div className="grid gap-3">
          <a href={url} download className="card block p-4 transition-colors hover:bg-canvas">
            <span className="block font-semibold">Version complète</span>
            <span className="text-sm text-muted-foreground">Toutes les missions, les absences et les commentaires. Usage interne.</span>
          </a>
          {clients.map(([id, name]) => (
            <a key={id} href={`${url}?client=${id}`} download className="card block p-4 transition-colors hover:bg-canvas">
              <span className="block font-semibold">Version pour {name}</span>
              <span className="text-sm text-muted-foreground">Ses missions seulement. Ni absences, ni autres clients, ni tarif.</span>
            </a>
          ))}
        </div>
      </Dialog>
    </>
  );
}

/** Contrôle du CDC : le total doit correspondre aux jours ouvrés du mois. */
function Coverage({ totals }: { totals: CraTotals }) {
  const { expected, covered, missing, worked, absent } = totals;
  const pct = (v: number) => `${expected ? Math.min(100, (v / expected) * 100) : 0}%`;
  const complete = missing.length === 0 && expected > 0;
  const shown = missing.slice(0, 3).map(formatDateShort).join(", ");
  return (
    <div className="min-w-0 flex-1 sm:max-w-[640px]">
      <div className="flex items-baseline justify-between gap-3">
        <p className="tabular">
          <strong className="text-lg">{formatNumber(covered)}</strong> sur {formatNumber(expected)} jours<span className="max-sm:hidden"> ouvrés</span>
        </p>
        <p className="tabular hidden text-sm text-muted-foreground sm:block">
          {formatDays(worked)} travaillé{worked >= 2 ? "s" : ""}{absent ? `, ${formatNumber(absent)} d’absence` : ""}
        </p>
      </div>
      <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-hairline" aria-hidden>
        <span className="bg-plot-work transition-[width] duration-200" style={{ width: pct(Math.max(0, covered - absent)) }} />
        <span className="bg-salmon transition-[width] duration-200" style={{ width: pct(absent) }} />
      </div>
      <p className="mt-1 truncate text-sm text-muted-foreground max-sm:text-xs" aria-live="polite">
        {complete ? "Le mois est complet." : expected === 0 ? "Aucun jour ouvré ce mois-ci." : `Il manque ${shown}${missing.length > 3 ? ` et ${missing.length - 3} autre${missing.length > 4 ? "s" : ""}` : ""}`}
      </p>
    </div>
  );
}

interface ReviewProps {
  sheet: CraSheet;
  act: (a: Parameters<typeof sheetAction>[1]) => ReturnType<typeof sheetAction>;
}

/** Dans l'en-tête, à côté du PDF : modifier le CRA à la place du salarié, ou le déverrouiller une fois validé. */
function ReviewTools({ sheet, act, setEditing }: ReviewProps & { setEditing: (v: boolean) => void }) {
  if (sheet.status === "approved")
    return (
      <ActionButton
        action={() => act({ kind: "unlock" })} success="CRA déverrouillé"
        confirm={{ title: "Déverrouiller ce CRA ?", body: "Il redevient un brouillon. Le salarié devra le signer et le soumettre à nouveau.", label: "Déverrouiller" }}
      >
        <Lock className="size-4" aria-hidden /> Déverrouiller
      </ActionButton>
    );
  return <Button onClick={() => setEditing(true)}><Pencil className="size-4" aria-hidden /> {sheet.id ? "Modifier" : "Créer ce CRA"}</Button>;
}

/** Choix du mois, dans la forme de celui de l'accueil. */
function MonthNav({ month, nav }: { month: string; nav: Props["nav"] }) {
  const arrow = "grid size-8 place-items-center rounded-sm text-coal pointer-coarse:size-11";
  const live = "transition-colors hover:bg-canvas active:bg-hairline";
  return (
    <div className="flex items-center rounded-md border bg-surface p-0.5 max-sm:w-full max-sm:justify-between">
      {nav.previous
        ? <Link href={nav.previous} aria-label="Mois précédent" className={cn(arrow, live)}><ChevronLeft className="size-4" aria-hidden /></Link>
        : <span className={cn(arrow, "text-ash")} aria-hidden><ChevronLeft className="size-4" /></span>}
      <span className="min-w-36 px-2 text-center text-sm font-medium">{formatMonthTitle(month)}</span>
      {nav.next
        ? <Link href={nav.next} aria-label="Mois suivant" className={cn(arrow, live)}><ChevronRight className="size-4" aria-hidden /></Link>
        : <span className={cn(arrow, "text-ash")} aria-hidden><ChevronRight className="size-4" /></span>}
    </div>
  );
}

const REVIEW_STATES: Record<CraSheet["status"], [string, KpiTone]> = {
  draft: ["Brouillon", "plain"], submitted: ["À valider", "todo"], approved: ["Validé", "done"], rejected: ["À corriger", "late"],
};

/** En-tête d'une tuile de relecture : l'icône dans sa pastille, puis le titre, comme sur l'accueil. */
const TileTitle = ({ icon: Glyph, children }: { icon: Icon; children: ReactNode }) => (
  <h2 className="flex items-center gap-2.5 text-base">
    <span className="grid size-8 shrink-0 place-items-center rounded-md bg-wash text-ink" aria-hidden><Glyph className="size-4.5" strokeWidth={1.75} /></span>
    <span className="truncate">{children}</span>
  </h2>
);

/**
 * Le haut de la relecture, dans le langage de l'accueil : la carte sombre dit où en est le mois et porte la décision ;
 * à côté, la répartition par client (la base de la facturation) et le suivi du CRA, de la saisie à la validation.
 */
function ReviewSummary({ sheet, totals, children }: { sheet: CraSheet; totals: CraTotals; children: ReactNode }) {
  const { expected, covered, worked, absent, internal, byClient } = totals;
  const short = Math.max(0, expected - covered);
  const [badge, tone] = REVIEW_STATES[sheet.status];
  const share = (days: number) => `${worked ? Math.min(100, (days / worked) * 100) : 0}%`;
  const rows = [...byClient.map((c) => ({ key: c.id, name: c.name, days: c.days })), ...(internal ? [{ key: "interne", name: "Temps interne", days: internal }] : [])];
  return (
    <div className="@container mb-4 @5xl:mb-5">
      <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2 @5xl:grid-cols-12 @5xl:gap-5">
        <Hero
          className="@3xl:col-span-2 @5xl:col-span-6" title={`CRA ${ofMonth(sheet.month)}`} badge={badge} tone={tone}
          note={expected === 0 ? undefined : short ? `Il manque ${formatDays(short)}` : "Mois complet"}
          value={formatNumber(covered)} unit={`sur ${formatNumber(expected)} ${expected >= 2 ? "jours ouvrés" : "jour ouvré"}`}
          parts={[
            { key: "worked", label: "Travaillés", value: worked, mark: "bg-brand" },
            { key: "absent", label: "Absences", value: absent, mark: "bg-salmon" },
            { key: "short", label: "Manquants", value: short, mark: "bg-surface/30" },
          ]}
          action={<div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">{children}</div>}
        />
        <section className="card flex min-w-0 flex-col gap-4 p-4 sm:p-5 @5xl:col-span-3">
          <TileTitle icon={Building}>Jours par client</TileTitle>
          {rows.length ? (
            <ul className="grid gap-3.5">
              {rows.map((r) => (
                <li key={r.key}>
                  <p className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-medium text-ink">{r.name}</span>
                    <span className="tabular shrink-0 font-semibold">{formatDays(r.days)}</span>
                  </p>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-hairline" aria-hidden><span className="block h-full rounded-full bg-plot-work" style={{ width: share(r.days) }} /></span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Aucun jour saisi ce mois-ci.</p>}
        </section>
        <section className="card flex min-w-0 flex-col gap-4 p-4 sm:p-5 @5xl:col-span-3">
          <TileTitle icon={Clock}>Suivi</TileTitle>
          <Track sheet={sheet} worked={worked + absent} />
        </section>
      </div>
    </div>
  );
}

const STEP_MARKS = {
  done: ["bg-mint text-coal", Check], now: ["bg-cream text-ink", Clock], late: ["bg-rose text-danger", Warning], todo: ["bg-canvas text-ash", CircleDashed],
} as const;

/** Les trois temps d'un CRA : la saisie, la signature et l'envoi, la validation. */
function Track({ sheet, worked }: { sheet: CraSheet; worked: number }) {
  const { status } = sheet;
  const sent = status === "submitted" || status === "approved";
  const steps: { label: string; detail: string; state: keyof typeof STEP_MARKS }[] = [
    {
      label: "Saisie", state: sent ? "done" : "now",
      detail: status === "rejected" ? "À corriger par le salarié" : worked ? `${formatDays(worked)} ${worked >= 2 ? "renseignés" : "renseigné"}` : "Rien de saisi pour l’instant",
    },
    {
      label: sent && !sheet.signedName ? "Envoi sans signature" : "Signature et envoi", state: sent ? "done" : "todo",
      detail: !sent ? (status === "rejected" ? "À renvoyer après correction" : "En attente du salarié")
        : sheet.signedName && sheet.signedAt ? `${sheet.signedName}, le ${formatDateTime(sheet.signedAt)}`
        : sheet.submittedAt ? `Par l’administrateur, le ${formatDateTime(sheet.submittedAt)}` : "Envoyé",
    },
    {
      label: "Validation", state: status === "approved" ? "done" : status === "submitted" ? "now" : status === "rejected" ? "late" : "todo",
      detail: status === "approved" ? `${sheet.approvedByName ?? "Validé"}${sheet.approvedAt ? `, le ${formatDateTime(sheet.approvedAt)}` : ""}`
        : status === "submitted" ? "En attente de votre décision" : status === "rejected" ? "Renvoyé pour correction" : "Après l’envoi",
    },
  ];
  return (
    <ol className="grid gap-3.5">
      {steps.map((step) => {
        const [look, Glyph] = STEP_MARKS[step.state];
        return (
          <li key={step.label} className="flex gap-3">
            <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", look)} aria-hidden><Glyph className="size-3.5" strokeWidth={2.25} /></span>
            <p className="min-w-0 text-sm leading-snug">
              <span className={cn("block font-medium", step.state === "todo" ? "text-stone" : "text-ink")}>{step.label}</span>
              <span className="block text-muted-foreground">{step.detail}</span>
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/** Les commentaires à la relecture : une seule carte, et une simple ligne quand il n'y en a aucun. */
function ReviewNotes({ notes, comment }: { notes: Record<string, string>; comment: string }) {
  const list = Object.entries(notes).sort(([a], [b]) => a.localeCompare(b));
  if (!list.length && !comment.trim()) return <p className="mt-4 rounded-lg bg-canvas px-4 py-3 text-sm text-muted-foreground @5xl:mt-5">Aucun commentaire sur ce mois.</p>;
  return (
    <section className="card mt-4 grid gap-x-10 gap-y-5 p-4 sm:p-5 lg:grid-cols-2">
      <div className="min-w-0">
        <TileTitle icon={Comment}>Commentaire du mois</TileTitle>
        <p className="mt-3 whitespace-pre-wrap">{comment.trim() || <span className="text-sm text-muted-foreground">Aucun.</span>}</p>
      </div>
      <div className="min-w-0">
        <TileTitle icon={Comment}>Commentaires par jour</TileTitle>
        {list.length ? (
          <ul className="mt-3 grid gap-2">
            {list.map(([date, text]) => <li key={date}><span className="font-semibold">{capitalize(formatDateShort(date))}</span> <span>{text}</span></li>)}
          </ul>
        ) : <p className="mt-3 text-sm text-muted-foreground">Aucun.</p>}
      </div>
    </section>
  );
}

function ReviewActions({
  sheet, editing, setEditing, act, flush, night = false,
}: ReviewProps & {
  editing: boolean;
  setEditing: (v: boolean) => void;
  flush: () => Promise<boolean>;
  /** Posé sur la carte sombre : le bouton secondaire s'y adapte. */
  night?: boolean;
}) {
  if (editing) return <Button variant="default" onClick={async () => (await flush()) && setEditing(false)}><span>Terminer<span className="max-sm:sr-only"> la modification</span></span></Button>;
  const { status } = sheet;
  return (
    <>
      {sheet.id && (status === "draft" || status === "rejected") ? (
        <ActionButton
          variant="default" action={() => act({ kind: "submit", signature: "", acceptIncomplete: true })} success="CRA soumis"
          confirm={{ title: "Soumettre à la place du salarié ?", body: "Le CRA passera à valider sans la signature du salarié. Le PDF l’indiquera.", label: "Soumettre" }}
        >
          Soumettre à sa place
        </ActionButton>
      ) : null}
      {status === "submitted" ? (
        <>
          <ActionButton
            action={(reason) => act({ kind: "reject", reason })} success="CRA renvoyé au salarié"
            confirm={{ title: "Renvoyer pour correction", label: "Renvoyer" }}
            reason={{ label: "Que faut-il corriger ?", hint: "Le salarié lira ce message en haut de son CRA." }}
            variant={night ? "ghost" : "outline"} className={night ? ON_NIGHT : undefined}
          >
            Rejeter
          </ActionButton>
          <ActionButton variant="default" action={() => act({ kind: "approve" })} success="CRA validé, PDF généré">Valider</ActionButton>
        </>
      ) : null}
    </>
  );
}

function Notes({ notes, onEdit }: { notes: Record<string, string>; onEdit: ((date: string) => void) | null }) {
  const list = Object.entries(notes).sort(([a], [b]) => a.localeCompare(b));
  return (
    <section className="card p-4 sm:p-6">
      <h2 className="mb-2 text-lg">Commentaires par jour</h2>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{onEdit ? "Aucun pour l’instant. Un commentaire est demandé pour tout travail le week-end ou un jour férié." : "Aucun commentaire."}</p>
      ) : (
        <ul className="grid gap-1">
          {list.map(([date, text]) => (
            <li key={date} className="flex items-start justify-between gap-3 rounded-md py-1">
              <p><span className="font-semibold">{formatDateShort(date)}</span> {text}</p>
              {onEdit ? <Button size="sm" variant="ghost" onClick={() => onEdit(date)} aria-label={`Modifier le commentaire du ${formatDateLong(date)}`}>Modifier</Button> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function NoteDialog({
  date, days, notes, entries, onClose, onSave,
}: {
  date: string | null;
  days: CraDay[];
  notes: Record<string, string>;
  entries: Entries;
  onClose: () => void;
  onSave: (date: string, text: string) => void;
}) {
  const [chosen, setChosen] = useState(date || days.find((d) => !notes[d.date] && d.expected)?.date || days[0]!.date);
  const [text, setText] = useState(notes[chosen] ?? "");
  const day = days.find((d) => d.date === chosen)!;
  const required = isExceptional(day) && workedOn(entries, chosen) > 0;
  return (
    <Dialog
      open={date !== null}
      onOpenChange={(o) => !o && onClose()}
      title={required ? "Travail exceptionnel" : "Commenter un jour"}
      description={required ? `${day.holiday ?? "Week-end"}. Expliquez en quelques mots pourquoi ce jour a été travaillé.` : undefined}
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(chosen, text);
          onClose();
        }}
      >
        <Select
          label="Jour" value={chosen} onValueChange={(d) => (setChosen(d), setText(notes[d] ?? ""))}
          options={days.map((d) => ({ value: d.date, label: `${formatDateLong(d.date)}${notes[d.date] ? " (commenté)" : ""}` }))}
        />
        <Textarea label="Commentaire" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} autoFocus required={required} placeholder={required ? "Ex. : mise en production chez le client" : undefined} />
        <DialogActions>
          <Button onClick={onClose}>Plus tard</Button>
          <Button type="submit" variant="default">Enregistrer</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
