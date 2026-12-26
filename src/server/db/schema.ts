import { sql } from "drizzle-orm";
import {
  boolean, check, customType, date, index, integer, jsonb, numeric, pgEnum, pgTable,
  primaryKey, text, timestamp, unique, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const days = (name: string) => numeric(name, { precision: 6, scale: 2, mode: "number" });

export const roleEnum = pgEnum("role", ["admin", "employee"]);
export const userStatusEnum = pgEnum("user_status", ["invited", "active", "left"]);
export const entryUnitEnum = pgEnum("entry_unit", ["day", "hour"]);
export const craStatusEnum = pgEnum("cra_status", ["draft", "submitted", "approved", "rejected"]);
export const leaveStatusEnum = pgEnum("leave_status", ["pending", "approved", "refused", "cancelled"]);
export const countModeEnum = pgEnum("count_mode", ["scheduled", "ouvres"]);
export const internalEnum = pgEnum("internal_activity", ["formation", "intercontrat", "avant_vente"]);

/* ---------- Comptes ---------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  twoFactorEnabled: boolean("two_factor_enabled").default(false),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),

  role: roleEnum("role").notNull().default("employee"),
  status: userStatusEnum("status").notNull().default("invited"),
  firstName: text("first_name").notNull().default(""),
  lastName: text("last_name").notNull().default(""),
  jobTitle: text("job_title"),
  phone: text("phone"),
  hireDate: date("hire_date"),
  exitDate: date("exit_date"),
  schedule: jsonb("schedule").$type<number[]>().notNull().default([1, 1, 1, 1, 1, 0, 0]),
  entryUnit: entryUnitEnum("entry_unit").notNull().default("day"),
  /** Faux pour un dirigeant : ni congés, ni CRA, ni place dans l'équipe. Un salarié l'est toujours. */
  isStaff: boolean("is_staff").notNull().default(true),
  /** Un salarié peut administrer sans produire de CRA. */
  tracksCra: boolean("tracks_cra").notNull().default(true),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: ts("locked_until"),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  lastActiveAt: ts("last_active_at").notNull().defaultNow(),
}, (t) => [index("session_user_idx").on(t.userId)]);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("account_user_idx").on(t.userId)]);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

export const twoFactor = pgTable("two_factor", {
  id: text("id").primaryKey(),
  secret: text("secret").notNull(),
  backupCodes: text("backup_codes").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  verified: boolean("verified").default(true),
  failedVerificationCount: integer("failed_verification_count").default(0),
  lockedUntil: ts("locked_until"),
}, (t) => [index("two_factor_user_idx").on(t.userId), index("two_factor_secret_idx").on(t.secret)]);

/** Liens d'invitation et de réinitialisation : seul le hachage du jeton est conservé. */
export const accessToken = pgTable("access_token", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  /** `verify` : validation par e-mail du compte créé à la première utilisation. */
  kind: text("kind", { enum: ["invite", "reset", "verify"] }).notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
}, (t) => [index("access_token_user_idx").on(t.userId)]);

/* ---------- Paramètres ---------- */

export const file = pgTable("file", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: text("owner_id").references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["logo", "leave_attachment", "cra_pdf"] }).notNull(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  sha256: text("sha256").notNull(),
  data: bytea("data").notNull(),
  createdAt: createdAt(),
});

export const company = pgTable("company", {
  id: integer("id").primaryKey().default(1),
  name: text("name").notNull().default("Mon entreprise"),
  address: text("address").notNull().default(""),
  siren: text("siren").notNull().default(""),
  vatNumber: text("vat_number").notNull().default(""),
  legalMentions: text("legal_mentions").notNull().default(""),
  logoFileId: uuid("logo_file_id").references(() => file.id, { onDelete: "set null" }),
  /** Jour du mois suivant auquel le CRA doit être soumis. */
  craDeadlineDay: integer("cra_deadline_day").notNull().default(3),
  dayMinutes: integer("day_minutes").notNull().default(420),
  /** Années de conservation après le départ d'un salarié. */
  retentionYears: integer("retention_years").notNull().default(5),
}, (t) => [check("company_singleton", sql`${t.id} = 1`)]);

export const holidayOverride = pgTable("holiday_override", {
  date: date("date").primaryKey(),
  label: text("label"),
});

export const leaveType = pgTable("leave_type", {
  id: uuid("id").primaryKey().defaultRandom(),
  label: text("label").notNull().unique(),
  code: text("code").notNull(),
  countMode: countModeEnum("count_mode").notNull().default("scheduled"),
  /** Faux pour le télétravail : visible au calendrier, sans bloquer le CRA. */
  isAbsence: boolean("is_absence").notNull().default(true),
  tracksBalance: boolean("tracks_balance").notNull().default(false),
  active: boolean("active").notNull().default(true),
  position: integer("position").notNull().default(0),
});

/* ---------- Clients et missions ---------- */

export const client = pgTable("client", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  siret: text("siret"),
  address: text("address"),
  reportEmail: text("report_email"),
  notes: text("notes"),
  archivedAt: ts("archived_at"),
  createdAt: createdAt(),
});

export const clientContact = pgTable("client_contact", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id").notNull().references(() => client.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  jobTitle: text("job_title"),
  email: text("email"),
  phone: text("phone"),
  position: integer("position").notNull().default(0),
}, (t) => [index("client_contact_client_idx").on(t.clientId)]);

export const mission = pgTable("mission", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id").notNull().references(() => client.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  startDate: date("start_date"),
  endDate: date("end_date"),
  dailyRateCents: integer("daily_rate_cents"),
  purchaseOrder: text("purchase_order"),
  soldDays: days("sold_days"),
  archivedAt: ts("archived_at"),
  createdAt: createdAt(),
}, (t) => [
  index("mission_client_idx").on(t.clientId),
  check("mission_dates", sql`${t.endDate} is null or ${t.startDate} is null or ${t.endDate} >= ${t.startDate}`),
]);

export const missionAssignment = pgTable("mission_assignment", {
  missionId: uuid("mission_id").notNull().references(() => mission.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.missionId, t.userId] }), index("assignment_user_idx").on(t.userId)]);

/* ---------- Congés ---------- */

export const leaveBalance = pgTable("leave_balance", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  typeId: uuid("type_id").notNull().references(() => leaveType.id, { onDelete: "cascade" }),
  /** Solde constaté à `asOf` ; les congés validés à partir de cette date en sont déduits. */
  granted: days("granted").notNull(),
  asOf: date("as_of").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.typeId] })]);

export const leaveRequest = pgTable("leave_request", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "restrict" }),
  typeId: uuid("type_id").notNull().references(() => leaveType.id, { onDelete: "restrict" }),
  startDate: date("start_date").notNull(),
  startPm: boolean("start_pm").notNull().default(false),
  endDate: date("end_date").notNull(),
  endAm: boolean("end_am").notNull().default(false),
  days: days("days").notNull(),
  comment: text("comment"),
  attachmentId: uuid("attachment_id").references(() => file.id, { onDelete: "set null" }),
  status: leaveStatusEnum("status").notNull().default("pending"),
  decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
  decidedAt: ts("decided_at"),
  decisionReason: text("decision_reason"),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [
  index("leave_user_idx").on(t.userId, t.startDate),
  index("leave_period_idx").on(t.startDate, t.endDate),
  check("leave_dates", sql`${t.endDate} >= ${t.startDate}`),
]);

/* ---------- CRA ---------- */

export const cra = pgTable("cra", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "restrict" }),
  /** « AAAA-MM » */
  month: text("month").notNull(),
  status: craStatusEnum("status").notNull().default("draft"),
  comment: text("comment").notNull().default(""),
  /** Figés à la création pour que l'historique ne bouge pas. */
  schedule: jsonb("schedule").$type<number[]>().notNull(),
  dayMinutes: integer("day_minutes").notNull(),
  /** Verrou optimiste : deux onglets ne s'écrasent pas. */
  version: integer("version").notNull().default(1),
  submittedAt: ts("submitted_at"),
  signedName: text("signed_name"),
  signedAt: ts("signed_at"),
  signatureHash: text("signature_hash"),
  signatureIp: text("signature_ip"),
  signatureAgent: text("signature_agent"),
  approvedAt: ts("approved_at"),
  approvedBy: text("approved_by").references(() => user.id, { onDelete: "set null" }),
  rejectedAt: ts("rejected_at"),
  rejectReason: text("reject_reason"),
  pdfFileId: uuid("pdf_file_id").references(() => file.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("cra_user_month_idx").on(t.userId, t.month),
  index("cra_month_idx").on(t.month, t.status),
  check("cra_month_format", sql`${t.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
]);

export const craEntry = pgTable("cra_entry", {
  id: uuid("id").primaryKey().defaultRandom(),
  craId: uuid("cra_id").notNull().references(() => cra.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  /** Restrict : une mission portant du temps saisi ne peut pas être supprimée. */
  missionId: uuid("mission_id").references(() => mission.id, { onDelete: "restrict" }),
  internal: internalEnum("internal"),
  minutes: integer("minutes").notNull(),
}, (t) => [
  unique("cra_entry_cell").on(t.craId, t.date, t.missionId, t.internal).nullsNotDistinct(),
  index("cra_entry_mission_idx").on(t.missionId),
  check("cra_entry_line", sql`num_nonnulls(${t.missionId}, ${t.internal}) = 1`),
  check("cra_entry_minutes", sql`${t.minutes} > 0 and ${t.minutes} <= 1440`),
]);

export const craDayNote = pgTable("cra_day_note", {
  craId: uuid("cra_id").notNull().references(() => cra.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  text: text("text").notNull(),
}, (t) => [primaryKey({ columns: [t.craId, t.date] })]);

/* ---------- Journal ---------- */

export const auditLog = pgTable("audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  at: ts("at").notNull().defaultNow(),
  /** Sans clé étrangère : la trace survit à tout. */
  actorId: text("actor_id"),
  actorName: text("actor_name").notNull(),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  ip: text("ip"),
}, (t) => [index("audit_entity_idx").on(t.entity, t.entityId, t.at), index("audit_at_idx").on(t.at)]);
