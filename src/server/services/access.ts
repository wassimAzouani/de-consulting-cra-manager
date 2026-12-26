import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, exists, gt, isNull, lte, ne, notExists, or, sql } from "drizzle-orm";
import { APP_NAME } from "@/assets/logo";
import { PASSWORD_MIN } from "@/domain/password";
import { auth } from "../auth";
import { audit, type Actor } from "../audit";
import { db, type Db } from "../db";
import { accessToken, account, session, user } from "../db/schema";
import { UserError } from "../errors";
import { sendMail } from "../mail";
import { lockUser } from "./leave-days";

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
const INVITE_DAYS = 7;
const RESET_MINUTES = 60;
const VERIFY_HOURS = 24;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const baseUrl = () => process.env.APP_URL ?? "http://localhost:3000";

type TokenKind = "invite" | "reset" | "verify";
const LIFETIME: Record<TokenKind, number> = { invite: INVITE_DAYS * 86_400_000, reset: RESET_MINUTES * 60_000, verify: VERIFY_HOURS * 3_600_000 };

async function createToken(database: Db, userId: string, kind: TokenKind) {
  const token = randomBytes(32).toString("base64url");
  // Un seul lien valable à la fois.
  await database.delete(accessToken).where(and(eq(accessToken.userId, userId), isNull(accessToken.usedAt)));
  await database.insert(accessToken).values({
    tokenHash: hash(token),
    userId,
    kind,
    expiresAt: new Date(Date.now() + LIFETIME[kind]),
  });
  return `${baseUrl()}/${kind === "verify" ? "validation" : "mot-de-passe"}/${token}`;
}

export async function sendInvitation(userId: string): Promise<void> {
  const [u] = await db.select().from(user).where(eq(user.id, userId));
  if (!u || u.status !== "invited") throw new UserError("Ce compte est déjà activé.");
  const url = await createToken(db, u.id, "invite");
  await sendMail({
    to: u.email,
    subject: `Votre accès à ${APP_NAME}`,
    title: `Bienvenue ${u.firstName}`,
    paragraphs: ["Votre espace est prêt. Vous y saisirez vos comptes rendus d’activité et vos demandes de congé."],
    action: { label: "Choisir mon mot de passe", url },
    footnote: `Ce lien est personnel et valable ${INVITE_DAYS} jours.`,
  });
}

/** Ne révèle jamais si l'adresse existe. */
export async function requestReset(email: string): Promise<void> {
  const [u] = await db.select().from(user).where(eq(user.email, email.trim().toLowerCase()));
  if (!u || u.status !== "active") return;
  const [recent] = await db
    .select({ at: accessToken.createdAt })
    .from(accessToken)
    .where(and(eq(accessToken.userId, u.id), gt(accessToken.createdAt, new Date(Date.now() - 60_000))));
  if (recent) return;
  const url = await createToken(db, u.id, "reset");
  await sendMail({
    to: u.email,
    subject: "Réinitialiser votre mot de passe",
    title: "Nouveau mot de passe",
    paragraphs: [`Vous avez demandé à changer le mot de passe de votre compte ${APP_NAME}.`],
    action: { label: "Choisir un nouveau mot de passe", url },
    footnote: `Lien valable ${RESET_MINUTES} minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.`,
  });
}

/** Un lien encore valable. Sans `verify` : ceux qui servent à choisir un mot de passe ; avec : celui qui valide un compte. */
export async function readToken(token: string, verify = false) {
  const [row] = await db
    .select({ kind: accessToken.kind, userId: user.id, firstName: user.firstName, email: user.email })
    .from(accessToken)
    .innerJoin(user, eq(user.id, accessToken.userId))
    .where(and(
      eq(accessToken.tokenHash, hash(token)), isNull(accessToken.usedAt), gt(accessToken.expiresAt, new Date()),
      verify ? eq(accessToken.kind, "verify") : ne(accessToken.kind, "verify"),
    ));
  return row ?? null;
}

export function checkPassword(password: string, email: string): void {
  if (password.length < PASSWORD_MIN) throw new UserError(`Le mot de passe doit contenir au moins ${PASSWORD_MIN} caractères.`, "password");
  if (password.length > 128) throw new UserError("Le mot de passe ne peut pas dépasser 128 caractères.", "password");
  const name = email.split("@")[0]!.toLowerCase();
  if (new Set(password).size < 6 || (name.length > 3 && password.toLowerCase().includes(name)))
    throw new UserError("Ce mot de passe est trop facile à deviner. Une phrase de plusieurs mots convient bien.", "password");
}

export async function writePassword(database: Db, userId: string, password: string) {
  const ctx = await auth.$context;
  const hashed = await ctx.password.hash(password);
  const updated = await database
    .update(account)
    .set({ password: hashed, updatedAt: new Date() })
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .returning({ id: account.id });
  if (updated.length === 0)
    await database.insert(account).values({
      id: randomBytes(16).toString("hex"),
      accountId: userId,
      providerId: "credential",
      userId,
      password: hashed,
    });
}

export async function setPasswordWithToken(token: string, password: string, ip: string | null) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(accessToken)
      .set({ usedAt: new Date() })
      .where(and(eq(accessToken.tokenHash, hash(token)), isNull(accessToken.usedAt), gt(accessToken.expiresAt, new Date()), ne(accessToken.kind, "verify")))
      .returning();
    if (!row) throw new UserError("Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.");
    const [u] = await tx.select().from(user).where(eq(user.id, row.userId));
    if (!u || u.status === "left") throw new UserError("Ce compte n’est plus actif.");
    checkPassword(password, u.email);
    await writePassword(tx, u.id, password);
    await tx
      .update(user)
      .set({ status: "active", emailVerified: true, failedLogins: 0, lockedUntil: null, updatedAt: new Date() })
      .where(eq(user.id, u.id));
    await tx.delete(session).where(eq(session.userId, u.id));
    const actor: Actor = { id: u.id, name: u.name, role: u.role, ip };
    await audit(tx, actor, row.kind === "invite" ? "compte.active" : "mot_de_passe.reinitialise", "user", u.id);
    return { email: u.email };
  });
}

/* ---------- Première utilisation ---------- */

/** Le lien `verify` d'un compte : seul un premier compte créé à l'écran en porte un. */
const verifyLink = (d: Db) => d.select({ one: sql`1` }).from(accessToken).where(and(eq(accessToken.userId, user.id), eq(accessToken.kind, "verify")));

/**
 * Vrai tant que l'application n'a aucun compte établi : aucun compte du tout, ou seulement un premier compte
 * jamais validé (adresse mal saisie, e-mail perdu), que l'on peut alors recommencer.
 * Un compte invité par un administrateur, actif ou parti ferme l'inscription.
 */
export async function isFirstRun(d: Db = db): Promise<boolean> {
  const [settled] = await d.select({ id: user.id }).from(user).where(or(ne(user.status, "invited"), notExists(verifyLink(d)))).limit(1);
  return !settled;
}

/** Vrai si un premier compte attend sa validation par e-mail. */
export async function hasPendingFirstAccount(): Promise<boolean> {
  return (await db.select({ id: user.id }).from(user).where(and(eq(user.status, "invited"), exists(verifyLink(db)))).limit(1)).length > 0;
}

/**
 * Inscription du premier administrateur : le compte reste en attente jusqu'à la validation du lien reçu par e-mail.
 * Recommencer remplace un premier compte jamais validé. Se ferme d'elle-même dès qu'un compte est établi.
 */
export async function createFirstAdmin(input: { firstName: string; lastName: string; email: string; password: string }, ip: string | null) {
  const { password, ...fields } = input;
  checkPassword(password, fields.email);
  const url = await db.transaction(async (tx) => {
    // Deux inscriptions simultanées passent l'une après l'autre : la seconde est refusée.
    await lockUser(tx, "premier-compte");
    if (!(await isFirstRun(tx))) throw new UserError("Un compte existe déjà. Demandez une invitation à votre administrateur.");
    // Ne restent ici que des premiers comptes jamais validés : le nouveau les remplace.
    await tx.delete(user).where(eq(user.status, "invited"));
    const id = randomUUID();
    const name = `${fields.firstName} ${fields.lastName}`;
    await tx.insert(user).values({ ...fields, id, name, role: "admin", status: "invited", isStaff: false, tracksCra: false });
    await writePassword(tx, id, password);
    await audit(tx, { id, name, role: "admin", ip }, "compte.premier", "user", id, { after: fields });
    return createToken(tx, id, "verify");
  });
  try {
    await sendMail({
      to: fields.email,
      subject: `Validez votre compte ${APP_NAME}`,
      title: `Bienvenue ${fields.firstName}`,
      paragraphs: [`Votre compte administrateur ${APP_NAME} est créé. Validez-le pour entrer dans l’application et ajouter vos salariés.`],
      action: { label: "Valider mon compte", url },
      footnote: `Lien valable ${VERIFY_HOURS} heures. Si vous n’êtes pas à l’origine de cette inscription, ignorez ce message.`,
    });
  } catch (error) {
    console.error("Validation non envoyée", error);
    throw new UserError("L’e-mail de validation n’a pas pu partir. Vérifiez l’adresse, puis recommencez. Si le problème continue, l’envoi des e-mails est mal réglé sur le serveur.");
  }
}

/** Valide le compte à partir du lien reçu par e-mail. Rend l'adresse, pour la connexion qui suit. */
export async function verifyAccount(token: string, ip: string | null): Promise<{ email: string }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(accessToken)
      .set({ usedAt: new Date() })
      .where(and(eq(accessToken.tokenHash, hash(token)), isNull(accessToken.usedAt), gt(accessToken.expiresAt, new Date()), eq(accessToken.kind, "verify")))
      .returning();
    if (!row) throw new UserError("Ce lien a expiré ou a déjà servi.");
    const [u] = await tx.select().from(user).where(eq(user.id, row.userId));
    if (!u || u.status !== "invited") throw new UserError("Ce compte est déjà validé. Connectez-vous.");
    await tx.update(user).set({ status: "active", emailVerified: true, updatedAt: new Date() }).where(eq(user.id, u.id));
    await audit(tx, { id: u.id, name: u.name, role: u.role, ip }, "compte.valide", "user", u.id);
    return { email: u.email };
  });
}

const BAD_LOGIN = "Adresse e-mail ou mot de passe incorrect.";

/** Connexion avec blocage du compte après plusieurs échecs. */
export async function signIn(email: string, password: string, headers: Headers, ip: string | null) {
  const address = email.trim().toLowerCase();
  const ctx = await auth.$context;
  const [u] = await db.select().from(user).where(eq(user.email, address));
  if (!u || u.status !== "active") {
    // Même durée de réponse que pour un compte existant.
    await ctx.password.hash(password);
    throw new UserError(BAD_LOGIN);
  }
  // L'essai est compté avant de vérifier le mot de passe : des requêtes simultanées ne contournent pas la limite.
  const [attempt] = await db
    .update(user)
    .set({
      failedLogins: sql`case when ${user.failedLogins} + 1 >= ${MAX_FAILURES} then 0 else ${user.failedLogins} + 1 end`,
      lockedUntil: sql`case when ${user.failedLogins} + 1 >= ${MAX_FAILURES} then now() + make_interval(mins => ${LOCK_MINUTES}) else null end`,
    })
    .where(and(eq(user.id, u.id), or(isNull(user.lockedUntil), lte(user.lockedUntil, sql`now()`))))
    .returning({ lockedUntil: user.lockedUntil });
  if (!attempt) {
    const [now] = await db.select({ until: user.lockedUntil }).from(user).where(eq(user.id, u.id));
    const minutes = Math.max(1, Math.ceil(((now?.until?.getTime() ?? 0) - Date.now()) / 60_000));
    throw new UserError(
      `Trop d’essais. Réessayez dans ${minutes} minute${minutes > 1 ? "s" : ""} ou réinitialisez votre mot de passe.`,
    );
  }
  const actor: Actor = { id: u.id, name: u.name, role: u.role, ip };
  const restore = (values: { failedLogins: number; lockedUntil: Date | null }) =>
    db.update(user).set(values).where(eq(user.id, u.id));
  try {
    const result = await auth.api.signInEmail({ body: { email: address, password }, headers });
    await restore({ failedLogins: 0, lockedUntil: null });
    const needsCode = "twoFactorRedirect" in result;
    if (!needsCode) await audit(db, actor, "connexion", "user", u.id);
    return { needsCode };
  } catch (error) {
    if ((error as { status?: string }).status !== "UNAUTHORIZED") {
      // Panne, pas un mauvais mot de passe : l'essai ne compte pas.
      await restore({ failedLogins: u.failedLogins, lockedUntil: null });
      throw error;
    }
    await audit(db, actor, attempt.lockedUntil ? "connexion.bloquee" : "connexion.echec", "user", u.id);
    throw new UserError(BAD_LOGIN);
  }
}
