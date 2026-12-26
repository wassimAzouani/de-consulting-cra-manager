"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { isISODate, isISOMonth } from "@/domain/dates";
import { run, type Result } from "../action";
import { audit } from "../audit";
import { auth } from "../auth";
import { db } from "../db";
import { UserError } from "../errors";
import { createFirstAdmin, requestReset, sendInvitation, setPasswordWithToken, signIn, verifyAccount } from "../services/access";
import * as clients from "../services/clients";
import * as cras from "../services/cra";
import * as employees from "../services/employees";
import * as leaves from "../services/leave";
import { signOutOthers } from "../services/sessions";
import * as settings from "../services/settings";
import { actorOf, clientIp, getUser, requireAdmin, requireUser } from "../session";

/* ---------- Briques de validation ---------- */

const text = (max: number) => z.string().trim().max(max, `${max} caractères au maximum.`);
const required = (max: number, message: string) => text(max).min(1, message);
const optional = (max: number) => text(max).nullable().transform((v) => v || null);
const isoDate = z.string().refine(isISODate, "Date invalide.");
const optionalDate = z.string().nullable().transform((v) => v || null).refine((v) => v === null || isISODate(v), "Date invalide.");
const email = z.string().trim().toLowerCase().pipe(z.email("Adresse e-mail invalide."));
const optionalEmail = z.string().trim().toLowerCase().nullable().transform((v) => v || null).pipe(z.email("Adresse e-mail invalide.").nullable());
const uuid = z.uuid("Identifiant invalide.");
const month = z.string().refine(isISOMonth, "Mois invalide.");

const refresh = () => revalidatePath("/", "layout");

/* ---------- Connexion ---------- */

export async function signInAction(input: { email: string; password: string }): Promise<Result<{ needsCode: boolean }>> {
  return run(async () => {
    const data = z.object({ email, password: z.string().min(1, "Saisissez votre mot de passe.").max(128) }).parse(input);
    return signIn(data.email, data.password, await headers(), await clientIp());
  });
}

export async function createFirstAccountAction(input: { firstName: string; lastName: string; email: string; password: string }): Promise<Result> {
  return run(async () => {
    const data = z
      .object({ firstName: required(80, "Indiquez votre prénom."), lastName: required(80, "Indiquez votre nom."), email, password: z.string() })
      .parse(input);
    await createFirstAdmin(data, await clientIp());
  });
}

/** Validation du premier compte, depuis le lien reçu par e-mail. */
export async function verifyAccountAction(input: { token: string }): Promise<Result<{ email: string }>> {
  return run(async () => verifyAccount(z.string().max(100).parse(input.token), await clientIp()));
}

export async function verifyCodeAction(input: { code: string; backup: boolean }): Promise<Result> {
  return run(async () => {
    const code = z.string().max(40).parse(input.code).replace(/\s/g, "");
    try {
      const h = await headers();
      const result = input.backup
        ? await auth.api.verifyBackupCode({ body: { code }, headers: h })
        : await auth.api.verifyTOTP({ body: { code }, headers: h });
      const u = result.user;
      await audit(db, { id: u.id, name: u.name, role: "employee", ip: await clientIp() }, "connexion", "user", u.id, {
        after: { secondFacteur: input.backup ? "code de secours" : "application" },
      });
    } catch (error) {
      throw twoFactorError(error);
    }
  });
}

function twoFactorError(error: unknown): unknown {
  const code = (error as { body?: { code?: string } }).body?.code;
  if (code === "INVALID_CODE" || code === "INVALID_BACKUP_CODE") return new UserError("Ce code est incorrect ou a expiré.", "code");
  if (code === "ACCOUNT_TEMPORARILY_LOCKED") return new UserError("Trop d’essais. Réessayez dans 15 minutes.");
  if (code === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" || code === "INVALID_TWO_FACTOR_COOKIE")
    return new UserError("Cette étape a expiré. Reconnectez-vous avec votre mot de passe.", "restart");
  if (code === "INVALID_PASSWORD") return new UserError("Mot de passe incorrect.", "password");
  return error;
}

export async function signOutAction(): Promise<void> {
  if (await getUser()) await auth.api.signOut({ headers: await headers() });
  redirect("/connexion");
}

/** Appelée quand l'utilisateur choisit de rester connecté. */
export async function keepAliveAction(): Promise<boolean> {
  return (await getUser()) !== null;
}

export async function requestResetAction(input: { email: string }): Promise<Result> {
  return run(async () => {
    const address = email.parse(input.email);
    // Traitée après la réponse : ni la durée ni une panne d'envoi ne révèlent si le compte existe.
    after(() => requestReset(address).catch((e) => console.error("Réinitialisation non envoyée", e)));
  });
}

export async function setPasswordAction(input: { token: string; password: string }): Promise<Result> {
  return run(async () => {
    const data = z.object({ token: z.string().max(100), password: z.string() }).parse(input);
    await setPasswordWithToken(data.token, data.password, await clientIp());
  });
}

/* ---------- Double authentification ---------- */

export async function startTwoFactorAction(input: { password: string }): Promise<Result<{ uri: string; codes: string[] }>> {
  return run(async () => {
    await requireUser();
    try {
      const r = await auth.api.enableTwoFactor({ body: { password: input.password }, headers: await headers() });
      if (!("totpURI" in r) || !("backupCodes" in r)) throw new Error("Réponse 2FA inattendue.");
      return { uri: r.totpURI as string, codes: r.backupCodes as string[] };
    } catch (error) {
      throw twoFactorError(error);
    }
  });
}

export async function confirmTwoFactorAction(input: { code: string }): Promise<Result> {
  return run(async () => {
    const user = await requireUser();
    try {
      await auth.api.verifyTOTP({ body: { code: input.code.replace(/\s/g, "") }, headers: await headers() });
    } catch (error) {
      throw twoFactorError(error);
    }
    await audit(db, actorOf(user), "2fa.activee", "user", user.id);
  });
}

export async function disableTwoFactorAction(input: { password: string }): Promise<Result> {
  return run(async () => {
    const user = await requireUser();
    try {
      await auth.api.disableTwoFactor({ body: { password: input.password }, headers: await headers() });
    } catch (error) {
      throw twoFactorError(error);
    }
    await audit(db, actorOf(user), "2fa.desactivee", "user", user.id);
    refresh();
  });
}

/* ---------- Profil ---------- */

export async function updatePhoneAction(input: { phone: string | null }): Promise<Result> {
  return run(async () => {
    const user = await requireUser();
    await employees.updateOwnPhone(actorOf(user), optional(30).parse(input.phone));
    refresh();
  });
}

export async function signOutOthersAction(): Promise<Result> {
  return run(async () => {
    const user = await requireUser();
    await signOutOthers(actorOf(user), user.sessionId);
    refresh();
  });
}

export async function changePasswordAction(input: { current: string; next: string }): Promise<Result> {
  return run(async () => {
    const user = await requireUser();
    await employees.changeOwnPassword(actorOf(user), user.sessionId, input.current, input.next);
  });
}

/* ---------- Salariés ---------- */

const employeeSchema = z.object({
  firstName: required(80, "Indiquez le prénom."),
  lastName: required(80, "Indiquez le nom."),
  email,
  role: z.enum(["admin", "employee"]),
  jobTitle: optional(120),
  phone: optional(30),
  hireDate: optionalDate,
  schedule: z
    .array(z.union([z.literal(0), z.literal(0.5), z.literal(1)]))
    .length(7)
    .refine((v) => v.some((x) => x > 0), "Choisissez au moins un jour travaillé."),
  entryUnit: z.enum(["day", "hour"]),
  isStaff: z.boolean(),
  tracksCra: z.boolean(),
  balances: z
    .array(z.object({ typeId: uuid, granted: z.number().min(-365).max(365).nullable(), asOf: isoDate }))
    .max(50),
});

export async function saveEmployeeAction(id: string | null, input: z.input<typeof employeeSchema>): Promise<Result<{ id: string; invited: boolean }>> {
  return run(async () => {
    const actor = actorOf(await requireAdmin());
    const data = employeeSchema.parse(input);
    if (id) {
      await employees.updateEmployee(actor, id, data);
      refresh();
      return { id, invited: false };
    }
    const created = await employees.createEmployee(actor, data);
    // Le compte existe même si l'e-mail échoue : l'invitation se renvoie depuis la fiche.
    const invited = await sendInvitation(created).then(() => true, (e) => (console.error("Invitation non envoyée", e), false));
    refresh();
    return { id: created, invited };
  });
}

export async function employeeAction(
  id: string,
  action: { kind: "invite" | "reactivate" | "delete" | "reset-2fa" } | { kind: "deactivate"; exitDate: string },
): Promise<Result> {
  return run(async () => {
    const actor = actorOf(await requireAdmin());
    if (action.kind === "invite") {
      await sendInvitation(id);
      await audit(db, actor, "invitation.envoyee", "user", id);
    } else if (action.kind === "deactivate") await employees.deactivateEmployee(actor, id, isoDate.parse(action.exitDate));
    else if (action.kind === "reactivate") await employees.reactivateEmployee(actor, id);
    else if (action.kind === "reset-2fa") await employees.resetTwoFactor(actor, id);
    else if (action.kind === "delete") await employees.deleteEmployee(actor, id);
    else throw new UserError("Action inconnue.");
    refresh();
  });
}

/* ---------- Clients et missions ---------- */

const siret = z
  .string()
  .nullable()
  .transform((v) => v?.replace(/\s/g, "") || null)
  .refine((v) => v === null || /^\d{14}$/.test(v), "Un SIRET comporte 14 chiffres.");

const clientSchema = z.object({
  name: required(160, "Indiquez la raison sociale."),
  siret,
  address: optional(300),
  reportEmail: optionalEmail,
  notes: optional(4000),
  contacts: z
    .array(z.object({ name: required(120, "Indiquez le nom du contact."), jobTitle: optional(120), email: optionalEmail, phone: optional(30) }))
    .max(20),
});

export async function saveClientAction(id: string | null, input: z.input<typeof clientSchema>): Promise<Result<{ id: string }>> {
  return run(async () => {
    const actor = actorOf(await requireAdmin());
    const saved = await clients.saveClient(actor, id && uuid.parse(id), clientSchema.parse(input));
    refresh();
    return { id: saved };
  });
}

const missionSchema = z.object({
  name: required(160, "Donnez un nom à la mission."),
  startDate: optionalDate,
  endDate: optionalDate,
  dailyRateCents: z.number().int().min(0).max(100_000_000).nullable(),
  purchaseOrder: optional(80),
  soldDays: z.number().min(0).max(9999).nullable(),
  memberIds: z.array(z.string().max(64)).max(500),
});

export async function saveMissionAction(clientId: string, id: string | null, input: z.input<typeof missionSchema>): Promise<Result> {
  return run(async () => {
    const actor = actorOf(await requireAdmin());
    await clients.saveMission(actor, uuid.parse(clientId), id && uuid.parse(id), missionSchema.parse(input));
    refresh();
  });
}

export async function clientStateAction(target: "client" | "mission", id: string, action: "archive" | "restore" | "delete"): Promise<Result> {
  return run(async () => {
    const actor = actorOf(await requireAdmin());
    uuid.parse(id);
    if (target === "client") {
      if (action === "delete") await clients.deleteClient(actor, id);
      else await clients.archiveClient(actor, id, action === "archive");
    } else if (action === "delete") await clients.deleteMission(actor, id);
    else await clients.archiveMission(actor, id, action === "archive");
    refresh();
  });
}

/* ---------- CRA ---------- */

const payloadSchema = z.object({
  version: z.number().int().min(0),
  entries: z.record(z.string().max(60), z.record(z.string(), z.number())),
  notes: z.record(z.string(), text(500)),
  comment: text(2000),
});

export async function saveSheetAction(userId: string, m: string, payload: cras.SavePayload): Promise<Result<{ id: string; version: number }>> {
  return run(async () => {
    const user = await requireUser();
    return cras.saveSheet(actorOf(user), userId, month.parse(m), payloadSchema.parse(payload));
  });
}

export async function sheetAction(
  id: string,
  action:
    | { kind: "submit"; signature: string; acceptIncomplete: boolean }
    | { kind: "reject"; reason: string }
    | { kind: "withdraw" | "approve" | "unlock" | "delete" },
): Promise<Result<{ next: { userId: string; month: string } | null }>> {
  return run(async () => {
    const actor = actorOf(await requireUser());
    uuid.parse(id);
    let next: { userId: string; month: string } | null = null;
    switch (action.kind) {
      case "submit":
        await cras.submitSheet(actor, id, {
          signature: text(120).parse(action.signature),
          acceptIncomplete: action.acceptIncomplete === true,
          userAgent: (await headers()).get("user-agent"),
        });
        break;
      case "withdraw":
        await cras.withdrawSheet(actor, id);
        break;
      case "approve":
        await cras.approveSheet(actor, id);
        next = await cras.nextToReview(id);
        break;
      case "reject":
        await cras.rejectSheet(actor, id, text(1000).parse(action.reason));
        next = await cras.nextToReview(id);
        break;
      case "unlock":
        await cras.unlockSheet(actor, id);
        break;
      case "delete":
        await cras.deleteSheet(actor, id);
        break;
    }
    refresh();
    return { next };
  });
}

/* ---------- Congés ---------- */

const rangeSchema = z.object({
  typeId: z.uuid("Choisissez un type d’absence."),
  startDate: isoDate,
  startPm: z.boolean(),
  endDate: isoDate,
  endAm: z.boolean(),
});
const leaveSchema = rangeSchema.extend({ comment: optional(1000) });

export async function checkLeaveAction(
  userId: string,
  input: z.input<typeof rangeSchema>,
  exceptId?: string,
): Promise<Result<leaves.LeaveCheck>> {
  return run(async () => {
    const user = await requireUser();
    if (user.role !== "admin" && userId !== user.id) throw new UserError("Action réservée à l’administrateur.");
    return leaves.checkLeave(userId, rangeSchema.parse(input), { exceptId });
  });
}

export async function createLeaveAction(form: FormData): Promise<Result> {
  return run(async () => {
    const user = await requireUser();
    const data = leaveSchema.parse(JSON.parse(String(form.get("data"))));
    const upload = form.get("file");
    await leaves.createLeave(
      actorOf(user),
      String(form.get("userId") || user.id),
      data,
      upload instanceof File && upload.size > 0 ? upload : null,
      form.get("direct") === "1",
    );
    refresh();
  });
}

export async function updateLeaveAction(id: string, input: z.input<typeof leaveSchema>): Promise<Result> {
  return run(async () => {
    const actor = actorOf(await requireAdmin());
    await leaves.updateLeave(actor, uuid.parse(id), leaveSchema.parse(input));
    refresh();
  });
}

export async function leaveAction(
  id: string,
  action: { kind: "approve" | "cancel" } | { kind: "refuse"; reason: string },
): Promise<Result> {
  return run(async () => {
    const actor = actorOf(await requireUser());
    uuid.parse(id);
    if (action.kind === "approve") await leaves.approveLeave(actor, id);
    else if (action.kind === "refuse") await leaves.refuseLeave(actor, id, text(1000).parse(action.reason));
    else await leaves.cancelLeave(actor, id);
    refresh();
  });
}

/* ---------- Paramètres ---------- */

const companySchema = z.object({
  name: required(120, "Indiquez le nom de l’entreprise."),
  address: text(300),
  siren: text(20),
  vatNumber: text(30),
  legalMentions: text(600),
  craDeadlineDay: z.number().int().min(1).max(28),
  dayMinutes: z.number().int().min(60).max(720).refine((v) => v % 2 === 0, "Durée invalide."),
  retentionYears: z.number().int().min(1, "Un an au moins.").max(50, "50 ans au plus."),
});

export async function saveCompanyAction(input: z.input<typeof companySchema>): Promise<Result> {
  return run(async () => {
    const actor = actorOf(await requireAdmin());
    await settings.updateCompany(actor, companySchema.parse(input));
    refresh();
  });
}

export async function saveLogoAction(form: FormData): Promise<Result> {
  return run(async () => {
    const actor = actorOf(await requireAdmin());
    const upload = form.get("file");
    await settings.updateLogo(actor, upload instanceof File && upload.size > 0 ? upload : null);
    refresh();
  });
}

export async function holidayAction(
  action: { kind: "set"; date: string; off: boolean } | { kind: "add"; date: string; label: string } | { kind: "remove"; date: string },
): Promise<Result> {
  return run(async () => {
    const actor = actorOf(await requireAdmin());
    const date = isoDate.parse(action.date);
    if (action.kind === "set") await settings.setLegalHoliday(actor, date, action.off);
    else if (action.kind === "add") await settings.addHoliday(actor, date, required(80, "Donnez un nom à ce jour.").parse(action.label));
    else await settings.removeHoliday(actor, date);
    refresh();
  });
}

const leaveTypeSchema = z.object({
  label: required(60, "Donnez un nom à ce type."),
  code: required(6, "Donnez une abréviation.").transform((v) => v.toUpperCase()),
  countMode: z.enum(["scheduled", "ouvres"]),
  isAbsence: z.boolean(),
  tracksBalance: z.boolean(),
  active: z.boolean(),
});

export async function saveLeaveTypeAction(id: string | null, input: z.input<typeof leaveTypeSchema>): Promise<Result> {
  return run(async () => {
    const actor = actorOf(await requireAdmin());
    await settings.saveLeaveType(actor, id && uuid.parse(id), leaveTypeSchema.parse(input));
    refresh();
  });
}
