"use client";

import { Loader, Paperclip, Luggage } from "@/components/icons";
import { useEffect, useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { toast } from "sonner";
import { firstDay, formatDateLong, formatDays, formatNumber, formatRange, monthOf, type ISODate } from "@/domain/dates";
import { checkLeaveAction, createLeaveAction, updateLeaveAction } from "@/server/actions";
import type { LeaveCheck, LeaveRow } from "@/server/services/leave";
import type { LeaveTypeRow } from "@/server/services/settings";
import { Button, Notice } from "../kit/core";
import { DateInput, DayCalendar, toDate, toISO } from "../kit/date";
import { Dialog, DialogActions } from "../kit/dialog";
import { FormError, Segmented, Select, Textarea } from "../kit/form";

export interface LeaveFormProps {
  types: LeaveTypeRow[];
  holidays: Record<ISODate, string>;
  today: ISODate;
  userId: string;
  /** Saisie directe par l'administrateur : choix du salarié, validée d'emblée. */
  employees?: { id: string; name: string }[];
  /** Modification d'une demande existante. */
  leave?: LeaveRow;
}

/** Bouton qui ouvre la demande. Le contenu est remonté à neuf à chaque ouverture. */
export function LeaveButton({ children, variant = "default", size, ...form }: LeaveFormProps & { children?: ReactNode } & Pick<ComponentProps<typeof Button>, "variant" | "size">) {
  const [open, setOpen] = useState(false);
  const title = form.leave ? "Modifier l’absence" : form.employees ? "Saisir une absence" : "Demander un congé";
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        {children ?? <><Luggage aria-hidden /> {title}</>}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={title} description={form.leave ? form.leave.userName : undefined} wide>
        <LeaveForm {...form} onDone={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

type Half = "all" | "am" | "pm";

function LeaveForm({ types, holidays, today, userId, employees, leave, onDone }: LeaveFormProps & { onDone: () => void }) {
  const [person, setPerson] = useState(leave?.userId ?? (employees ? "" : userId));
  const [typeId, setTypeId] = useState(leave?.typeId ?? types[0]?.id ?? "");
  const [start, setStart] = useState<ISODate | "">(leave?.startDate ?? "");
  const [end, setEnd] = useState<ISODate | "">(leave?.endDate ?? "");
  const [startPm, setStartPm] = useState(leave?.startPm ?? false);
  const [endAm, setEndAm] = useState(leave?.endAm ?? false);
  const [comment, setComment] = useState(leave?.comment ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<{ key: string; data: LeaveCheck | null; error: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, send] = useTransition();

  const single = Boolean(start) && start === end;
  const ready = Boolean(person && typeId && start && end);
  const key = JSON.stringify([person, typeId, start, startPm, end, endAm]);
  const exceptId = leave?.id;

  useEffect(() => {
    if (!ready) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const [p, t, s, sp, e, ea] = JSON.parse(key) as [string, string, string, boolean, string, boolean];
      const r = await checkLeaveAction(p, { typeId: t, startDate: s, startPm: sp, endDate: e, endAm: ea }, exceptId);
      if (!stale) setCheck({ key, data: r.ok ? r.data : null, error: r.ok ? null : r.error });
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [key, ready, exceptId]);

  const result = ready && check?.key === key ? check : null;
  const half: Half = startPm ? "pm" : endAm ? "am" : "all";
  const pick = (s: ISODate, e: ISODate) => {
    setStart(s);
    setEnd(e);
    if (s !== e && startPm && endAm) setStartPm(false);
    if (s === e && startPm !== endAm) return;
    setStartPm(false);
    setEndAm(false);
  };

  const submit = () =>
    send(async () => {
      const data = { typeId, startDate: start, startPm, endDate: end, endAm, comment: comment.trim() || null };
      let r;
      if (leave) r = await updateLeaveAction(leave.id, data);
      else {
        const form = new FormData();
        form.set("data", JSON.stringify(data));
        form.set("userId", person);
        if (employees) form.set("direct", "1");
        if (file) form.set("file", file);
        r = await createLeaveAction(form);
      }
      if (!r.ok) return setError(r.error);
      toast.success(leave ? "Absence modifiée" : employees ? "Absence enregistrée et validée" : "Demande envoyée à l’administrateur");
      onDone();
    });

  return (
    <form
      className="grid gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          {employees ? (
            <Select label="Salarié" value={person} onValueChange={setPerson} required options={employees.map((u) => ({ value: u.id, label: u.name }))} />
          ) : null}
          <Select label="Type d’absence" value={typeId} onValueChange={setTypeId} required options={types.map((t) => ({ value: t.id, label: t.label }))} />
          <div className="grid grid-cols-2 gap-3">
            <DateInput picker={false} label="Premier jour" required value={start} onValueChange={(v) => (v ? pick(v, end && end >= v ? end : v) : setStart(""))} />
            <DateInput picker={false} label="Dernier jour" required min={start || undefined} value={end} onValueChange={(v) => (v ? pick(start && start <= v ? start : v, v) : setEnd(""))} />
          </div>
          {single ? (
            <Segmented<Half>
              label="Durée" value={half}
              onChange={(v) => (setStartPm(v === "pm"), setEndAm(v === "am"))}
              options={[{ value: "all", label: "Journée" }, { value: "am", label: "Matin" }, { value: "pm", label: "Après-midi" }]}
            />
          ) : start && end ? (
            <div className="grid gap-3">
              <Segmented label={`Départ ${formatDateLong(start)}`} value={startPm ? "pm" : "am"} onChange={(v) => setStartPm(v === "pm")} options={[{ value: "am", label: "Le matin" }, { value: "pm", label: "Le midi" }]} />
              <Segmented label={`Fin ${formatDateLong(end)}`} value={endAm ? "am" : "pm"} onChange={(v) => setEndAm(v === "am")} options={[{ value: "am", label: "Le midi" }, { value: "pm", label: "Le soir" }]} />
            </div>
          ) : null}
        </div>
        <RangeCalendar start={start} end={end} onPick={pick} holidays={holidays} today={today} />
      </div>

      <Verdict ready={ready} result={result} self={!employees && !leave} />

      <div className="grid gap-4 md:grid-cols-2">
        <Textarea label="Commentaire (facultatif)" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={2} />
        {leave ? null : (
          <div>
            <p className="mb-1.5 text-sm font-semibold">Justificatif (facultatif)</p>
            <label className="flex h-11 cursor-pointer items-center gap-2 rounded-md border border-dashed border-input bg-card px-3 text-sm hover:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring md:h-10">
              <Paperclip className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate">{file ? file.name : "Joindre un PDF ou une photo"}</span>
              <input type="file" accept="application/pdf,image/png,image/jpeg" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <p className="mt-1.5 text-sm text-muted-foreground">Visible par l’administrateur et vous seulement. 5 Mo au plus.</p>
          </div>
        )}
      </div>
      <FormError>{error}</FormError>
      <DialogActions>
        <Button onClick={onDone}>Annuler</Button>
        <Button type="submit" variant="default" pending={pending} disabled={!result?.data || Boolean(result.data.blocker)}>
          {leave ? "Enregistrer" : employees ? "Enregistrer l’absence" : "Envoyer la demande"}
        </Button>
      </DialogActions>
    </form>
  );
}

/** Ce que la demande coûte, ce qu'il restera, et qui d'autre est absent. */
function Verdict({ ready, result, self }: { ready: boolean; result: { data: LeaveCheck | null; error: string | null } | null; self: boolean }) {
  if (!ready) return <p className="rounded-lg bg-canvas px-4 py-3 text-sm text-muted-foreground">Choisissez les dates pour connaître le nombre de jours décomptés.</p>;
  if (!result) return <p className="flex min-h-18 items-center gap-2 rounded-lg bg-canvas px-4 py-3 text-sm text-muted-foreground"><Loader className="size-4 animate-spin" aria-hidden /> Calcul en cours</p>;
  const { data, error } = result;
  if (!data || data.blocker) return <Notice tone="rose" title="Cette demande n’est pas possible">{data?.blocker ?? error}</Notice>;
  const { balance, colleagues } = data;
  return (
    <div className="grid gap-3" aria-live="polite">
      <div className="tabular flex flex-wrap items-baseline gap-x-9 gap-y-2 rounded-lg bg-canvas px-4 py-3">
        <p><span className="figure text-2xl">{formatNumber(data.days)}</span> jour{data.days >= 2 ? "s" : ""} décompté{data.days >= 2 ? "s" : ""}</p>
        {balance ? (
          <p className="text-sm">Solde {balance.label.toLowerCase()} : {formatNumber(balance.before)} avant, <strong>{formatNumber(balance.after)} après</strong></p>
        ) : null}
      </div>
      {balance && balance.after < 0 ? (
        <Notice title="Solde insuffisant">Il manque {formatDays(-balance.after)}. {self ? "Vous pouvez envoyer la demande : l’administrateur décidera." : "L’absence peut tout de même être enregistrée."}</Notice>
      ) : null}
      {colleagues.length ? (
        <p className="text-sm text-muted-foreground">
          Aussi absent{colleagues.length > 1 ? "s" : ""} : {colleagues.map((c) => `${c.name} ${formatRange(c.startDate, c.endDate)}${c.status === "pending" ? " (en attente)" : ""}`).join(" ; ")}.
        </p>
      ) : null}
    </div>
  );
}

function RangeCalendar({
  start, end, onPick, holidays, today,
}: {
  start: ISODate | "";
  end: ISODate | "";
  onPick: (start: ISODate, end: ISODate) => void;
  holidays: Record<ISODate, string>;
  today: ISODate;
}) {
  const [month, setMonth] = useState(monthOf(start || today));
  // Premier clic : un jour. Deuxième clic : la fin de la période.
  const [anchor, setAnchor] = useState<ISODate | null>(null);
  const [hover, setHover] = useState<ISODate | null>(null);
  const from = anchor && hover ? (hover < anchor ? hover : anchor) : start;
  const to = anchor && hover ? (hover < anchor ? anchor : hover) : end;
  // Date saisie au clavier : le calendrier se place sur son mois.
  const [seen, setSeen] = useState(start);
  if (start !== seen) {
    setSeen(start);
    if (start && !anchor) setMonth(monthOf(start));
  }

  return (
    <div className="card flex flex-col p-3 sm:p-4" onPointerLeave={() => setHover(null)}>
      <DayCalendar
        mode="range" className="w-full" holidays={holidays} today={toDate(today)}
        month={toDate(firstDay(month))} onMonthChange={(d) => setMonth(monthOf(toISO(d)))}
        selected={from && to ? { from: toDate(from), to: toDate(to) } : undefined} onSelect={() => {}}
        onDayMouseEnter={(d) => setHover(toISO(d))}
        onDayClick={(day) => {
          const d = toISO(day);
          if (anchor) {
            onPick(d < anchor ? d : anchor, d < anchor ? anchor : d);
            setAnchor(null);
          } else {
            onPick(d, d);
            setAnchor(d);
          }
        }}
      />
      <p className="mt-auto min-h-5 pt-2 text-center text-sm text-muted-foreground" aria-live="polite">{anchor ? "Choisissez le dernier jour, ou gardez ce seul jour." : ""}</p>
    </div>
  );
}
