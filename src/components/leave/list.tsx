"use client";

import { Paperclip } from "@/components/icons";
import type { ReactNode } from "react";
import { formatDays, formatNumber, formatRange } from "@/domain/dates";
import { describeHalves } from "@/domain/leave";
import { leaveAction } from "@/server/actions";
import type { LeaveCheck, LeaveRow } from "@/server/services/leave";
import { Face, LeaveTag, Person } from "../kit/core";
import { ActionButton } from "../kit/dialog";
import { LeaveButton, type LeaveFormProps } from "./dialog";

type Shared = Pick<LeaveFormProps, "types" | "holidays" | "today">;

export const Attachment = ({ id }: { id: string | null }) =>
  id ? (
    <a href={`/api/fichiers/${id}`} download className="inline-flex min-h-6 items-center gap-1.5 text-sm font-semibold text-coal underline">
      <Paperclip className="size-4" aria-hidden /> Justificatif
    </a>
  ) : null;

const period = (l: LeaveRow) => {
  const halves = describeHalves(l);
  const text = formatRange(l.startDate, l.endDate);
  return text.charAt(0).toUpperCase() + text.slice(1) + (halves ? `, ${halves}` : "");
};

/** Demandes du salarié, de la plus récente à la plus ancienne. */
export function OwnLeaves({ leaves }: { leaves: LeaveRow[] }) {
  return (
    <ul className="divide-y divide-border">
      {leaves.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1 basis-64">
            <p className="font-semibold">{l.typeLabel}, {formatDays(l.days)}</p>
            <p>{period(l)}</p>
            {l.comment ? <p className="text-sm text-muted-foreground">{l.comment}</p> : null}
            {l.decisionReason ? <p className="mt-1 text-sm"><span className="font-semibold">Motif du refus :</span> {l.decisionReason}</p> : null}
            <Attachment id={l.attachmentId} />
          </div>
          <div className="flex items-center gap-3">
            <LeaveTag status={l.status} />
            {l.status === "pending" ? (
              <ActionButton
                size="sm" action={() => leaveAction(l.id, { kind: "cancel" })} success="Demande annulée"
                confirm={{ title: "Annuler cette demande ?", body: period(l), label: "Annuler la demande" }}
              >
                Annuler
              </ActionButton>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** File de décision : tout ce qu'il faut pour trancher est sur la carte. */
export function PendingLeaves({ items, ...shared }: Shared & { items: { leave: LeaveRow; check: LeaveCheck }[] }) {
  return (
    <ul className="grid gap-3">
      {items.map(({ leave: l, check }) => (
        <li key={l.id} className="card grid gap-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="flex min-w-0 flex-1 basis-72 gap-3">
              <Face name={l.userName} size="lg" />
              <div className="min-w-0">
                <p className="font-semibold">{l.userName}</p>
                <p>{l.typeLabel}, {formatDays(l.days)}</p>
                <p>{period(l)}</p>
                {l.comment ? <p className="mt-1 text-sm text-muted-foreground">{l.comment}</p> : null}
                <Attachment id={l.attachmentId} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <LeaveButton {...shared} userId={l.userId} leave={l} variant="ghost">Modifier</LeaveButton>
              <ActionButton
                action={(reason) => leaveAction(l.id, { kind: "refuse", reason })} success="Demande refusée"
                confirm={{ title: "Refuser cette demande", body: `${l.userName}, ${period(l).toLowerCase()}`, label: "Refuser" }}
                reason={{ label: "Motif du refus", hint: "Le salarié le verra avec sa demande.", suggestions: ["Effectif insuffisant sur cette période.", "Échéance importante chez le client."] }}
              >
                Refuser
              </ActionButton>
              <ActionButton variant="default" action={() => leaveAction(l.id, { kind: "approve" })} success={`Congé validé pour ${l.userName}`}>Valider</ActionButton>
            </div>
          </div>
          <ul className="grid gap-x-6 gap-y-1 rounded-md bg-canvas px-3 py-2 text-sm sm:grid-cols-2">
            <li>
              {check.balance ? (
                <>Solde : {formatNumber(check.balance.before)}, puis <strong>{formatNumber(check.balance.after)}</strong> après validation{check.balance.after < 0 ? <strong className="text-danger"> (insuffisant)</strong> : null}</>
              ) : "Type sans solde suivi"}
            </li>
            <li>
              {check.colleagues.length
                ? <>Aussi absents : {check.colleagues.map((c) => `${c.name}${c.status === "pending" ? " (en attente)" : ""}`).join(", ")}</>
                : "Personne d’autre n’est absent"}
            </li>
            {check.blocker ? <li className="font-semibold text-danger sm:col-span-2">{check.blocker}</li> : null}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** Historique complet, avec les actions de l'administrateur. */
export function AllLeaves({ leaves, ...shared }: Shared & { leaves: LeaveRow[] }) {
  return (
    <ul className="divide-y divide-border">
      {leaves.map((l) => (
        <li key={l.id} className="grid items-center grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 py-3 last:pb-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_110px_12rem] md:gap-x-6">
          <Person name={l.userName} detail={l.typeLabel} />
          <div className="min-w-0 text-sm max-md:col-span-2 max-md:row-start-2 max-md:pl-11">
            <p>{period(l)}, {formatDays(l.days)}</p>
            {l.decisionReason ? <p className="text-muted-foreground">Refusé : {l.decisionReason}</p> : l.comment ? <p className="truncate text-muted-foreground">{l.comment}</p> : null}
            <Attachment id={l.attachmentId} />
          </div>
          <div><LeaveTag status={l.status} /></div>
          <Actions>
            {l.status === "approved" || l.status === "pending" ? (
              <>
                <LeaveButton {...shared} userId={l.userId} leave={l} variant="ghost" size="sm">Modifier</LeaveButton>
                <ActionButton
                  size="sm" variant="destructive" action={() => leaveAction(l.id, { kind: "cancel" })} success="Absence annulée"
                  confirm={{ title: "Annuler cette absence ?", body: `${l.userName}, ${period(l).toLowerCase()}. Elle quitte le calendrier et le CRA, et le solde est recrédité.`, label: "Annuler l’absence" }}
                >
                  Annuler
                </ActionButton>
              </>
            ) : null}
          </Actions>
        </li>
      ))}
    </ul>
  );
}

const Actions = ({ children }: { children: ReactNode }) => <div className="flex gap-2 max-md:col-span-2 max-md:pl-8 max-md:empty:hidden md:min-w-44 md:justify-end">{children}</div>;
