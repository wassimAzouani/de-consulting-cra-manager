"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { CraTotals } from "@/domain/cra";
import { formatDateLong, formatDateShort, formatDays, formatMonth, formatNumber } from "@/domain/dates";
import type { Result } from "@/server/action";
import type { CraSheet } from "@/server/services/cra";
import { Button, Notice } from "../kit/core";
import { Dialog, DialogActions } from "../kit/dialog";
import { Checkbox, FormError, Input } from "../kit/form";

/** Récapitulatif, avertissement si le mois est incomplet, puis signature. */
export function SubmitDialog({
  open, onOpenChange, sheet, totals, onSubmit, onFix,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sheet: CraSheet;
  totals: CraTotals;
  onSubmit: (signature: string, acceptIncomplete: boolean) => Promise<Result<unknown>>;
  onFix: (date: string) => void;
}) {
  const [signature, setSignature] = useState(sheet.userName);
  const [accept, setAccept] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const incomplete = totals.missing.length > 0;
  const toExplain = totals.unexplained[0];
  const lines = sheet.lines.filter((l) => (totals.byLine[l.key] ?? 0) > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={`Soumettre ${formatMonth(sheet.month)}`}>
      {toExplain ? (
        <div className="grid gap-4">
          <p>Vous avez travaillé le {formatDateLong(toExplain)}. Ajoutez un mot d’explication avant l’envoi.</p>
          <DialogActions><Button variant="default" onClick={() => onFix(toExplain)}>Ajouter le commentaire</Button></DialogActions>
        </div>
      ) : (
        <form
          className="grid grid-cols-1 gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await onSubmit(signature, incomplete && accept);
              if (!r.ok) return setError(r.error);
              onOpenChange(false);
              toast.success("CRA envoyé à l’administrateur");
            });
          }}
        >
          <dl className="tabular grid grid-cols-1 gap-1">
            {lines.map((l) => (
              <div key={l.key} className="flex justify-between gap-4">
                <dt className="min-w-0 truncate">{l.label} <span className="text-sm text-muted-foreground">{l.context}</span></dt>
                <dd className="font-semibold whitespace-nowrap">{formatDays(totals.byLine[l.key]!)}</dd>
              </div>
            ))}
            {totals.absent ? <div className="flex justify-between gap-4"><dt>Absences</dt><dd className="font-semibold">{formatDays(totals.absent)}</dd></div> : null}
            <div className="mt-2 flex justify-between gap-4 border-t border-border pt-2 text-lg font-semibold">
              <dt>Jours ouvrés couverts</dt>
              <dd>{formatNumber(totals.covered)} sur {formatNumber(totals.expected)}</dd>
            </div>
          </dl>
          {incomplete ? (
            <div className="grid gap-3">
              <Notice title={totals.missing.length > 1 ? `Il manque ${totals.missing.length} jours ouvrés` : "Il manque un jour ouvré"}>
                {totals.missing.slice(0, 6).map(formatDateShort).join(", ")}{totals.missing.length > 6 ? ` et ${totals.missing.length - 6} autre${totals.missing.length > 7 ? "s" : ""}` : ""}
              </Notice>
              <Checkbox label="Envoyer quand même ce mois incomplet" checked={accept} onCheckedChange={setAccept} />
            </div>
          ) : null}
          <Input
            label="Votre signature" value={signature} onChange={(e) => setSignature(e.target.value)} required minLength={3} maxLength={120} autoComplete="name"
            hint="En signant, vous certifiez l’exactitude de ce compte rendu. La date, l’heure et l’adresse de connexion sont conservées comme preuve."
          />
          {signature.trim() ? <p aria-hidden className="truncate rounded-lg bg-canvas px-4 py-3 figure text-2xl text-coal">{signature}</p> : null}
          <FormError>{error}</FormError>
          <DialogActions>
            <Button onClick={() => onOpenChange(false)}>Revenir à la saisie</Button>
            <Button type="submit" variant="default" pending={pending} disabled={incomplete && !accept}>Signer et soumettre</Button>
          </DialogActions>
        </form>
      )}
    </Dialog>
  );
}
