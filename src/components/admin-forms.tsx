"use client";

import { cn } from "cn";
import { Plus, Trash } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { formatDate, formatNumber, WEEKDAYS, WEEKDAYS_SHORT, type ISODate } from "@/domain/dates";
import { describeSchedule, FULL_TIME } from "@/domain/leave";
import {
  clientStateAction, employeeAction, holidayAction, saveClientAction, saveCompanyAction, saveEmployeeAction, saveLeaveTypeAction, saveLogoAction, saveMissionAction,
} from "@/server/actions";
import type { ClientDetail, MissionDetail } from "@/server/services/clients";
import type { EmployeeDetail } from "@/server/services/employees";
import type { HolidayRow, LeaveTypeRow } from "@/server/services/settings";
import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button";
import { AnchorButton, Button, Section } from "./kit/core";
import { DateInput } from "./kit/date";
import { ActionButton, Dialog, DialogActions } from "./kit/dialog";
import { Checkbox, FormError, Input, Segmented, Select, Textarea } from "./kit/form";

type Failure = { error: string; field?: string } | null;
const at = (f: Failure, field: string) => (f?.field === field ? f.error : null);
const str = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/\s/g, "").replace("\u2212", "-").replace(",", ".")));

/* ---------- Salarié ---------- */

const DAY_VALUES = [{ value: "1", label: "Journée" }, { value: "0.5", label: "Demi-journée" }, { value: "0", label: "Non travaillé" }];

export function EmployeeForm({ employee, balanceTypes, today }: { employee?: EmployeeDetail; balanceTypes: LeaveTypeRow[]; today: ISODate }) {
  const router = useRouter();
  const [schedule, setSchedule] = useState<number[]>([...(employee?.schedule ?? FULL_TIME)]);
  const [partTime, setPartTime] = useState(!FULL_TIME.every((f, i) => f === schedule[i]));
  const [role, setRole] = useState(employee?.role ?? "employee");
  const [isStaff, setIsStaff] = useState(employee?.isStaff ?? true);
  const staff = role === "employee" || isStaff;
  const [unit, setUnit] = useState(employee?.entryUnit ?? "day");
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();

  const submit = (form: FormData) =>
    start(async () => {
      const balances = (staff ? balanceTypes : []).map((t) => ({ typeId: t.id, granted: num(str(form, `solde-${t.id}`)), asOf: str(form, `date-${t.id}`) || today }));
      if (balances.some((b) => Number.isNaN(b.granted))) return setFailure({ error: "Un solde n’est pas un nombre valide." });
      const r = await saveEmployeeAction(employee?.id ?? null, {
        firstName: str(form, "firstName"), lastName: str(form, "lastName"), email: str(form, "email"), role,
        jobTitle: str(form, "jobTitle"), phone: str(form, "phone"), hireDate: str(form, "hireDate") || null,
        schedule: (partTime ? schedule : [...FULL_TIME]) as (0 | 0.5 | 1)[], entryUnit: unit, isStaff: staff, tracksCra: form.get("tracksCra") === "on", balances,
      });
      if (!r.ok) return setFailure(r);
      setFailure(null);
      if (employee) toast.success("Fiche enregistrée");
      else {
        if (r.data.invited) toast.success("Compte créé, invitation envoyée");
        else toast.error("Compte créé, mais l’invitation n’est pas partie. Renvoyez-la depuis la fiche.");
        router.push(`/gestion/salaries/${r.data.id}`);
      }
    });

  return (
    // onSubmit plutôt qu'action : React viderait les champs après un envoi refusé.
    <form className={cn("grid gap-6", !employee && "xl:grid-cols-2")} onSubmit={(e) => (e.preventDefault(), submit(new FormData(e.currentTarget)))}>
      <Section title="Identité">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Prénom" name="firstName" required defaultValue={employee?.firstName} error={at(failure, "firstName")} autoComplete="off" />
          <Input label="Nom" name="lastName" required defaultValue={employee?.lastName} error={at(failure, "lastName")} autoComplete="off" />
          <Input label="Adresse e-mail" name="email" type="email" required defaultValue={employee?.email} error={at(failure, "email")} autoComplete="off" hint={employee ? undefined : "L’invitation y est envoyée dès la création."} />
          <Input label="Téléphone" name="phone" type="tel" defaultValue={employee?.phone ?? ""} autoComplete="off" />
          <Input label="Poste" name="jobTitle" defaultValue={employee?.jobTitle ?? ""} />
          <DateInput label="Date d’entrée" name="hireDate" defaultValue={employee?.hireDate ?? ""} />
        </div>
      </Section>

      <Section title="Accès">
        <Segmented label="Rôle" value={role} onChange={setRole} options={[{ value: "employee", label: "Salarié" }, { value: "admin", label: "Administrateur" }]} />
        <p className="mt-2 text-sm text-muted-foreground">
          {role === "admin" ? "Voit et modifie toutes les données." : "Voit ses propres données et les absences de l’équipe, sans leur motif."}
        </p>
        {role === "admin" ? (
          <div className="mt-4">
            <Checkbox label="Fait aussi partie des salariés" checked={isStaff} onCheckedChange={setIsStaff} hint="Pose des congés et apparaît dans le calendrier. À décocher pour un dirigeant." />
          </div>
        ) : null}
      </Section>

      {staff ? <>
      <Section title="Temps de travail">
        <div className="grid gap-4">
          <Segmented label="Contrat" value={partTime ? "part" : "full"} onChange={(v) => setPartTime(v === "part")} options={[{ value: "full", label: "Temps plein" }, { value: "part", label: "Temps partiel" }]} />
          {partTime ? (
            <div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(156px,1fr))] gap-3">
                {WEEKDAYS.map((name, i) => (
                  <Select
                    key={name} label={name.charAt(0).toUpperCase() + name.slice(1)} value={String(schedule[i])} options={DAY_VALUES}
                    onValueChange={(value) => setSchedule(schedule.map((v, j) => (j === i ? Number(value) : v)))}
                  />
                ))}
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{describeSchedule(schedule)}. S’applique à partir du mois en cours ; les mois validés ne changent pas.</p>
            </div>
          ) : null}
          <Segmented label="Saisie du CRA" value={unit} onChange={setUnit} options={[{ value: "day", label: "Par journée ou demi-journée" }, { value: "hour", label: "En heures" }]} />
          <Checkbox label="Remplit un CRA chaque mois" name="tracksCra" defaultChecked={employee?.tracksCra ?? true} hint="À décocher pour une personne qui ne saisit pas son temps." />
        </div>
      </Section>

      <Section title="Soldes de congés">
        <p className="mb-4 text-sm text-muted-foreground">Indiquez le solde constaté à une date. Les congés validés à partir de cette date en sont déduits automatiquement.</p>
        <div className="grid gap-4">
          {balanceTypes.map((t) => {
            const b = employee?.balances.find((x) => x.typeId === t.id);
            return (
              <div key={t.id} className="grid grid-cols-2 gap-3 sm:max-w-[528px]">
                <Input label={`${t.label}, en jours`} name={`solde-${t.id}`} inputMode="decimal" defaultValue={b ? formatNumber(b.granted) : ""} placeholder="Non suivi" />
                <DateInput label="Constaté le" name={`date-${t.id}`} defaultValue={b?.asOf ?? today} />
              </div>
            );
          })}
        </div>
      </Section>
      </> : null}
      <div className="col-span-full grid gap-6">
        <FormError>{failure && !["firstName", "lastName", "email"].includes(failure.field ?? "") ? failure.error : null}</FormError>
        <Button type="submit" variant="default" size="lg" pending={pending} className="justify-self-start max-sm:w-full">
          {employee ? "Enregistrer" : "Créer et inviter"}
        </Button>
      </div>
    </form>
  );
}

export function EmployeeActions({ employee, self, erasable, today }: { employee: EmployeeDetail; self: boolean; erasable: boolean; today: ISODate }) {
  const router = useRouter();
  const [exitDate, setExitDate] = useState(today);
  const [open, setOpen] = useState(false);
  const { id, status, name } = employee;
  return (
    <div className="grid gap-2">
      {status === "invited" ? (
        <ActionButton action={() => employeeAction(id, { kind: "invite" })} success={`Invitation renvoyée à ${employee.email}`}>Renvoyer l’invitation</ActionButton>
      ) : null}
      {employee.twoFactorEnabled && !self ? (
        <ActionButton
          action={() => employeeAction(id, { kind: "reset-2fa" })} success="Double authentification réinitialisée"
          confirm={{ title: "Réinitialiser la double authentification ?", body: `À utiliser si ${name} a perdu son téléphone et ses codes de secours. Vérifiez son identité de vive voix avant de continuer.`, label: "Réinitialiser" }}
        >
          Réinitialiser la 2FA
        </ActionButton>
      ) : null}
      <AnchorButton href={`/api/salaries/${id}/export`} download>Exporter ses données</AnchorButton>
      {status === "left" ? (
        <ActionButton action={() => employeeAction(id, { kind: "reactivate" })} success="Compte réactivé">Réactiver le compte</ActionButton>
      ) : self ? null : (
        <>
          <Button variant="destructive" onClick={() => setOpen(true)}>Désactiver le compte</Button>
          <Dialog open={open} onOpenChange={setOpen} title={`Désactiver ${name} ?`} description="L’accès est coupé immédiatement. Ses CRA, ses congés et son historique restent consultables.">
            <DateInput label="Date de sortie" value={exitDate} onValueChange={setExitDate} required />
            <DialogActions>
              <Button onClick={() => setOpen(false)}>Annuler</Button>
              <ActionButton variant="dark" action={() => employeeAction(id, { kind: "deactivate", exitDate })} success="Compte désactivé" onDone={() => setOpen(false)}>Désactiver</ActionButton>
            </DialogActions>
          </Dialog>
        </>
      )}
      {self ? null : (
        <ActionButton
          variant="ghost" action={() => employeeAction(id, { kind: "delete" })} success="Compte supprimé" onDone={() => router.push("/gestion/salaries")}
          confirm={{
            title: `Supprimer ${name} ?`, label: "Supprimer",
            body: erasable
              ? "Ses CRA, ses congés, ses justificatifs et ses PDF seront effacés pour toujours. Exportez ses données avant si vous en avez besoin."
              : "Possible seulement si aucun CRA ni congé n’existe. Pour un départ, désactivez plutôt le compte.",
          }}
        >
          Supprimer définitivement
        </ActionButton>
      )}
    </div>
  );
}

/* ---------- Client ---------- */

type Contact = { name: string; jobTitle: string; email: string; phone: string };
const emptyContact = (): Contact => ({ name: "", jobTitle: "", email: "", phone: "" });

export function ClientButton({ client, label }: { client?: ClientDetail; label: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={client ? "outline" : "default"} onClick={() => setOpen(true)}>{client ? null : <Plus aria-hidden />}{label}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={client ? "Modifier le client" : "Nouveau client"} wide>
        <ClientForm client={client} onCancel={() => setOpen(false)} onDone={(id) => (setOpen(false), client ? router.refresh() : router.push(`/gestion/clients/${id}`))} />
      </Dialog>
    </>
  );
}

function ClientForm({ client, onDone, onCancel }: { client?: ClientDetail; onDone: (id: string) => void; onCancel: () => void }) {
  const [contacts, setContacts] = useState<Contact[]>(
    client?.contacts.map((c) => ({ name: c.name, jobTitle: c.jobTitle ?? "", email: c.email ?? "", phone: c.phone ?? "" })) ?? [],
  );
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();
  const edit = (i: number, patch: Partial<Contact>) => setContacts(contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const known = ["name", "siret", "reportEmail"];
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        start(async () => {
          const r = await saveClientAction(client?.id ?? null, {
            name: str(form, "name"), siret: str(form, "siret"), address: str(form, "address"), reportEmail: str(form, "reportEmail"), notes: str(form, "notes"), contacts,
          });
          if (!r.ok) return setFailure(r);
          toast.success(client ? "Client enregistré" : "Client créé");
          onDone(r.data.id);
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Raison sociale" name="name" required autoFocus defaultValue={client?.name} error={at(failure, "name")} />
        <Input label="SIRET" name="siret" inputMode="numeric" defaultValue={client?.siret ?? ""} error={at(failure, "siret")} hint="14 chiffres, espaces acceptés." />
        <Input label="Adresse" name="address" defaultValue={client?.address ?? ""} />
        <Input label="E-mail de réception du CRA" name="reportEmail" type="email" defaultValue={client?.reportEmail ?? ""} error={at(failure, "reportEmail")} hint="L’interlocuteur qui reçoit les CRA validés." />
      </div>
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-semibold">Contacts</legend>
        {contacts.map((c, i) => (
          <div key={i} className="grid items-end gap-3 rounded-lg bg-muted p-3 sm:grid-cols-[1fr_1fr_1fr_1fr_40px]">
            <Input label="Nom" value={c.name} required onChange={(e) => edit(i, { name: e.target.value })} />
            <Input label="Fonction" value={c.jobTitle} onChange={(e) => edit(i, { jobTitle: e.target.value })} />
            <Input label="E-mail" type="email" value={c.email} onChange={(e) => edit(i, { email: e.target.value })} />
            <Input label="Téléphone" type="tel" value={c.phone} onChange={(e) => edit(i, { phone: e.target.value })} />
            <Button variant="ghost" size="icon" aria-label={`Retirer ${c.name || "ce contact"}`} onClick={() => setContacts(contacts.filter((_, j) => j !== i))} className="text-destructive">
              <Trash aria-hidden />
            </Button>
          </div>
        ))}
        <Button size="sm" className="justify-self-start" onClick={() => setContacts([...contacts, emptyContact()])}><Plus className="size-4" aria-hidden /> Ajouter un contact</Button>
      </fieldset>
      <Textarea label="Notes" name="notes" defaultValue={client?.notes ?? ""} maxLength={4000} />
      <FormError>{failure && !known.includes(failure.field ?? "") ? failure.error : null}</FormError>
      <DialogActions>
        <Button onClick={onCancel}>Annuler</Button>
        <Button type="submit" variant="default" pending={pending}>{client ? "Enregistrer" : "Créer le client"}</Button>
      </DialogActions>
    </form>
  );
}

export function StateActions({ target, id, name, archived }: { target: "client" | "mission"; id: string; name: string; archived: boolean }) {
  const router = useRouter();
  const size = target === "client" ? "default" : "sm";
  const what = target === "client" ? "Client" : "Mission";
  const e = target === "client" ? "" : "e";
  return (
    <>
      {archived ? (
        <ActionButton size={size} action={() => clientStateAction(target, id, "restore")} success={`${what} restauré${e}`}>Restaurer</ActionButton>
      ) : (
        <ActionButton
          size={size} action={() => clientStateAction(target, id, "archive")} success={`${what} archivé${e}`}
          confirm={{ title: `Archiver ${name} ?`, body: "La saisie est fermée. L’historique et les PDF restent disponibles.", label: "Archiver" }}
        >
          Archiver
        </ActionButton>
      )}
      <ActionButton
        size={size} variant="destructive" action={() => clientStateAction(target, id, "delete")} success={`${what} supprimé${e}`}
        onDone={() => target === "client" && router.push("/gestion/clients")}
        confirm={{ title: `Supprimer ${name} ?`, body: "Possible seulement si aucun CRA n’y est rattaché. Sinon, archivez.", label: "Supprimer" }}
      >
        Supprimer
      </ActionButton>
    </>
  );
}

export function MissionButton({ clientId, mission, people, label }: { clientId: string; mission?: MissionDetail; people: { id: string; name: string }[]; label: string }) {
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();
  // Un salarié parti reste affiché s'il est encore affecté.
  const choices = [...people, ...(mission?.members.filter((m) => !people.some((p) => p.id === m.id)) ?? [])];
  return (
    <>
      <Button size={mission ? "sm" : "default"} variant={mission ? "outline" : "default"} onClick={() => (setFailure(null), setOpen(true))}>
        {mission ? null : <Plus aria-hidden />}{label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={mission ? "Modifier la mission" : "Nouvelle mission"}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const rate = num(str(form, "rate"));
            const sold = num(str(form, "soldDays"));
            if (Number.isNaN(rate)) return setFailure({ error: "Ce montant n’est pas valide.", field: "rate" });
            if (Number.isNaN(sold)) return setFailure({ error: "Ce nombre n’est pas valide.", field: "soldDays" });
            start(async () => {
              const r = await saveMissionAction(clientId, mission?.id ?? null, {
                name: str(form, "name"), startDate: str(form, "startDate") || null, endDate: str(form, "endDate") || null,
                dailyRateCents: rate === null ? null : Math.round(rate * 100), purchaseOrder: str(form, "purchaseOrder"), soldDays: sold,
                memberIds: form.getAll("members").map(String),
              });
              if (!r.ok) return setFailure(r);
              toast.success(mission ? "Mission enregistrée" : "Mission créée");
              setOpen(false);
            });
          }}
        >
          <Input label="Nom de la mission" name="name" required autoFocus defaultValue={mission?.name} error={at(failure, "name")} />
          <div className="grid grid-cols-2 gap-3">
            <DateInput label="Début" name="startDate" defaultValue={mission?.startDate ?? ""} />
            <DateInput label="Fin" name="endDate" defaultValue={mission?.endDate ?? ""} error={at(failure, "endDate")} />
            <Input label="TJM hors taxes, en euros" name="rate" inputMode="decimal" defaultValue={mission?.dailyRateCents != null ? formatNumber(mission.dailyRateCents / 100) : ""} error={at(failure, "rate")} />
            <Input label="Jours vendus" name="soldDays" inputMode="decimal" defaultValue={mission?.soldDays != null ? formatNumber(mission.soldDays) : ""} error={at(failure, "soldDays")} />
          </div>
          <Input label="Bon de commande" name="purchaseOrder" defaultValue={mission?.purchaseOrder ?? ""} hint="Repris sur le PDF remis au client. Le TJM n’y figure jamais." />
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">Salariés affectés</legend>
            <div className="max-h-48 overflow-y-auto rounded-lg px-3 py-2 shadow-ring">
              {choices.length ? choices.map((p) => (
                <Checkbox key={p.id} label={p.name} name="members" value={p.id} defaultChecked={mission?.members.some((m) => m.id === p.id)} />
              )) : <p className="text-sm text-muted-foreground">Créez d’abord un salarié.</p>}
            </div>
            <p className="mt-1.5 text-sm text-muted-foreground">La mission apparaît aussitôt dans leur CRA.</p>
          </fieldset>
          <FormError>{failure && !["name", "endDate", "rate", "soldDays"].includes(failure.field ?? "") ? failure.error : null}</FormError>
          <DialogActions>
            <Button onClick={() => setOpen(false)}>Annuler</Button>
            <Button type="submit" variant="default" pending={pending}>{mission ? "Enregistrer" : "Créer la mission"}</Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}

/* ---------- Paramètres ---------- */

interface Company {
  name: string; address: string; siren: string; vatNumber: string; legalMentions: string; craDeadlineDay: number; dayMinutes: number; retentionYears: number;
}

/** Le logo de l'entreprise : il remplace celui de l'application dans le menu, à la connexion et sur les PDF. */
export function LogoForm({ logo }: { logo: string | null }) {
  const [uploading, upload] = useTransition();
  return (
    <Section title="Logo" description="Il apparaît dans l’application, à la connexion et sur les PDF.">
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid h-24 w-48 place-items-center rounded-lg bg-canvas p-3">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="Logo actuel" className="max-h-full max-w-full object-contain" />
          ) : <Logo className="text-lg" />}
        </div>
        <form
          className="flex flex-wrap gap-3"
          onChange={(e) => {
            const form = new FormData(e.currentTarget);
            upload(async () => {
              const r = await saveLogoAction(form);
              if (r.ok) toast.success("Logo enregistré");
              else toast.error(r.error);
            });
          }}
        >
          <label className={cn(buttonVariants({ variant: "outline" }), "cursor-pointer has-focus-visible:ring-2 has-focus-visible:ring-ring")}>
            {uploading ? "Envoi en cours" : logo ? "Remplacer" : "Choisir une image"}
            <input type="file" name="file" accept="image/png,image/jpeg" className="sr-only" disabled={uploading} />
          </label>
          {logo ? <ActionButton variant="destructive" action={() => saveLogoAction(new FormData())} success="Logo retiré">Retirer</ActionButton> : null}
        </form>
        <p className="basis-full text-sm text-muted-foreground">PNG (fond transparent de préférence) ou JPEG, 5 Mo au plus. Sans image, l’application et les PDF portent le logo par défaut.</p>
      </div>
    </Section>
  );
}

/**
 * Les réglages de l'entreprise, en deux écrans : `identity` (coordonnées et mentions des PDF) et `rules` (CRA et conservation).
 * Ils s'enregistrent ensemble : chaque écran renvoie tels quels les champs qu'il ne montre pas.
 */
export function CompanyForm({ company, part }: { company: Company; part: "identity" | "rules" }) {
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();
  const identity = part === "identity";
  return (
    <Section
      title={identity ? "Coordonnées" : "CRA et conservation"}
      description={identity ? "Elles figurent en pied des PDF envoyés aux clients." : "Les règles communes à toute l’équipe."}
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          start(async () => {
            const r = await saveCompanyAction({
              name: identity ? str(form, "name") : company.name, address: identity ? str(form, "address") : company.address,
              siren: identity ? str(form, "siren") : company.siren, vatNumber: identity ? str(form, "vatNumber") : company.vatNumber,
              legalMentions: identity ? str(form, "legalMentions") : company.legalMentions,
              craDeadlineDay: identity ? company.craDeadlineDay : Number(str(form, "craDeadlineDay")),
              dayMinutes: identity ? company.dayMinutes : Math.round((num(str(form, "dayHours")) ?? 0) * 60),
              retentionYears: identity ? company.retentionYears : Number(str(form, "retentionYears")),
            });
            setFailure(r.ok ? null : r);
            if (r.ok) toast.success("Paramètres enregistrés");
          });
        }}
      >
        {identity ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Nom" name="name" required defaultValue={company.name} className="sm:col-span-2" />
              <Input label="Adresse" name="address" defaultValue={company.address} className="sm:col-span-2" />
              <Input label="SIREN" name="siren" defaultValue={company.siren} />
              <Input label="Numéro de TVA" name="vatNumber" defaultValue={company.vatNumber} />
            </div>
            <Textarea label="Mentions en bas des PDF" name="legalMentions" defaultValue={company.legalMentions} maxLength={600} rows={2} />
          </>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Date limite du CRA" name="craDeadlineDay" type="number" min={1} max={28} required defaultValue={company.craDeadlineDay} hint="Jour du mois suivant. Le 3 : le CRA de janvier est attendu au plus tard le 3 février." />
            <Input label="Durée d’une journée, en heures" name="dayHours" inputMode="decimal" required defaultValue={formatNumber(company.dayMinutes / 60)} hint="Convertit les heures en jours. Les CRA existants gardent leur valeur." />
            <Input label="Conservation après un départ, en années" name="retentionYears" type="number" min={1} max={50} required defaultValue={company.retentionYears} className="sm:col-span-2" hint="Passé ce délai, vous pourrez effacer toutes les données d’un salarié parti. Rien n’est effacé automatiquement." />
          </div>
        )}
        <FormError>{failure?.error}</FormError>
        <Button type="submit" variant="default" pending={pending} className="justify-self-start">Enregistrer</Button>
      </form>
    </Section>
  );
}

export function Holidays({ rows }: { rows: HolidayRow[] }) {
  const [failure, setFailure] = useState<Failure>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const run = (key: string, action: Parameters<typeof holidayAction>[0], done: string, after?: () => void) => {
    setBusy(key);
    start(async () => {
      const r = await holidayAction(action);
      setBusy(null);
      setFailure(r.ok ? null : r);
      if (r.ok) (toast.success(done), after?.());
    });
  };
  return (
    <div className="grid gap-4">
      <ul className="divide-y divide-border">
        {rows.map((h) => (
          <li key={h.date} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <p><span className="font-semibold">{h.label}</span> <span className="text-muted-foreground">{formatDate(h.date)}</span></p>
            {h.legal ? (
              <Segmented
                label={`${h.label} est`} hideLabel value={h.off ? "off" : "worked"}
                onChange={(v) => run(h.date, { kind: "set", date: h.date, off: v === "off" }, v === "off" ? `${h.label} est chômé` : `${h.label} est travaillé`)}
                options={[{ value: "off", label: "Chômé", disabled: busy !== null }, { value: "worked", label: "Travaillé", disabled: busy !== null }]}
              />
            ) : (
              <Button size="sm" variant="destructive" pending={busy === h.date} onClick={() => run(h.date, { kind: "remove", date: h.date }, "Jour retiré")}>Retirer</Button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="grid items-end gap-3 rounded-lg bg-canvas p-4 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          const target = e.currentTarget;
          const form = new FormData(target);
          run("add", { kind: "add", date: str(form, "date"), label: str(form, "label") }, "Jour ajouté", () => target.reset());
        }}
      >
        <Input label="Ajouter un jour chômé" name="label" required placeholder="Pont, fermeture annuelle…" />
        <DateInput label="Date" name="date" required />
        <Button type="submit" pending={busy === "add"}>Ajouter</Button>
      </form>
      <FormError>{failure?.error}</FormError>
    </div>
  );
}

export function LeaveTypeButton({ type }: { type?: LeaveTypeRow }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState(type?.countMode ?? "scheduled");
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button size="sm" onClick={() => (setFailure(null), setOpen(true))}>{type ? "Modifier" : <><Plus className="size-4" aria-hidden /> Ajouter un type</>}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={type ? type.label : "Nouveau type d’absence"}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const on = (n: string) => form.get(n) === "on";
            start(async () => {
              const r = await saveLeaveTypeAction(type?.id ?? null, {
                label: str(form, "label"), code: str(form, "code"), countMode: mode, isAbsence: on("isAbsence"), tracksBalance: on("tracksBalance"), active: on("active"),
              });
              if (!r.ok) return setFailure(r);
              toast.success("Type enregistré");
              setOpen(false);
            });
          }}
        >
          <div className="grid grid-cols-[1fr_120px] gap-3">
            <Input label="Nom" name="label" required defaultValue={type?.label} error={at(failure, "label")} />
            <Input label="Abréviation" name="code" required maxLength={6} defaultValue={type?.code} error={at(failure, "code")} />
          </div>
          <Segmented label="Décompte" value={mode} onChange={setMode} options={[{ value: "scheduled", label: "Jours travaillés" }, { value: "ouvres", label: "Jours ouvrés (congés payés)" }]} />
          <p className="-mt-2 text-sm text-muted-foreground">La différence ne joue que pour un temps partiel : en jours ouvrés, on compte tous les jours jusqu’à la reprise.</p>
          <Checkbox label="Bloque les jours dans le CRA" name="isAbsence" defaultChecked={type?.isAbsence ?? true} hint="À décocher pour le télétravail, visible au calendrier mais travaillé." />
          <Checkbox label="Décompte un solde" name="tracksBalance" defaultChecked={type?.tracksBalance ?? false} />
          <Checkbox label="Proposé dans les demandes" name="active" defaultChecked={type?.active ?? true} />
          <FormError>{failure && !["label", "code"].includes(failure.field ?? "") ? failure.error : null}</FormError>
          <DialogActions>
            <Button onClick={() => setOpen(false)}>Annuler</Button>
            <Button type="submit" variant="default" pending={pending}>Enregistrer</Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
}

export const scheduleText = (schedule: number[]) =>
  schedule.map((f, i) => (f ? `${WEEKDAYS_SHORT[i]}${f === 0.5 ? " ½" : ""}` : null)).filter(Boolean).join(", ");
