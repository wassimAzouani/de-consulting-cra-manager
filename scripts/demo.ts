import { count, eq } from "drizzle-orm";
import type { Entries } from "../src/domain/cra";
import { getMinutes, isExceptional, isLineOpen, setMinutes } from "../src/domain/cra";
import { addDays, addMonths, firstDay, isWeekend, lastDay, monthOf, today, type ISODate } from "../src/domain/dates";
import type { Actor } from "../src/server/audit";
import { closeDb, db } from "../src/server/db";
import { client, user } from "../src/server/db/schema";
import { writePassword } from "../src/server/services/access";
import { saveClient, saveMission } from "../src/server/services/clients";
import { approveSheet, getSheet, rejectSheet, saveSheet, submitSheet } from "../src/server/services/cra";
import { createEmployee } from "../src/server/services/employees";
import { approveLeave, createLeave, refuseLeave } from "../src/server/services/leave";
import { getHolidays, listLeaveTypes } from "../src/server/services/settings";

/**
 * Jeu de démonstration, entièrement fictif : dix salariés, quatre clients, six mois de CRA et de congés.
 * Sur une base vide, il crée aussi une administratrice. Si le premier compte administrateur existe déjà
 * (et rien d'autre : ni salarié, ni client), il s'ajoute autour de lui. Refusé dans tous les autres cas.
 */
export const DEMO_PASSWORD = "demonstration-cra";

if (process.env.NODE_ENV === "production") throw new Error("Interdit en production.");
const accounts = await db.select({ id: user.id, name: user.name, email: user.email, role: user.role, status: user.status }).from(user);
const [clients] = await db.select({ n: count() }).from(client);
if (accounts.some((a) => a.role !== "admin") || clients!.n > 0) {
  console.error("La base contient déjà des salariés ou des clients : rien n’a été ajouté.");
  await closeDb();
  process.exit(1);
}
const owner = accounts.find((a) => a.status === "active");

const system: Actor = { id: "systeme", name: "Démonstration", role: "admin" };
const now = today();
const month = monthOf(now);
const start = `${addMonths(month, -6)}-01`;
const types = Object.fromEntries((await listLeaveTypes()).map((t) => [t.code, t.id]));
const FULL = [1, 1, 1, 1, 1, 0, 0];

async function person(firstName: string, lastName: string, jobTitle: string, more: { role?: "admin"; schedule?: number[]; entryUnit?: "hour"; cp?: number; rtt?: number } = {}) {
  const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s/g, "");
  const id = await createEmployee(system, {
    firstName, lastName, email: `${plain(firstName)}.${plain(lastName)}@example.com`, role: more.role ?? "employee", jobTitle, phone: null, hireDate: more.role ? null : start,
    schedule: more.schedule ?? FULL, entryUnit: more.entryUnit ?? "day", isStaff: !more.role, tracksCra: !more.role,
    balances: more.role ? [] : [{ typeId: types.CP!, granted: more.cp ?? 18, asOf: start }, { typeId: types.RTT!, granted: more.rtt ?? 5, asOf: start }],
  });
  await db.transaction((tx) => writePassword(tx, id, DEMO_PASSWORD));
  // L'invitation est réputée acceptée, il y a six mois.
  await db.update(user).set({ status: "active", emailVerified: true, createdAt: new Date(`${start}T08:00:00Z`) }).where(eq(user.id, id));
  return { id, name: `${firstName} ${lastName}`, role: more.role ?? ("employee" as const) } satisfies Actor;
}

const admin: Actor = owner ? { id: owner.id, name: owner.name, role: "admin" } : await person("Nadia", "Ferrand", "Direction", { role: "admin" });
const lea = await person("Léa", "Marchetti", "Développeuse");
const tom = await person("Tom", "Beaurepaire", "Consultant data", { cp: 3 });
const ines = await person("Inès", "Kowalski", "Cheffe de projet", { schedule: [1, 1, 0.5, 1, 1, 0, 0] });
const paul = await person("Paul", "Vasseur", "Administrateur systèmes", { entryUnit: "hour" });
const sana = await person("Sana", "Le Guen", "Développeuse");
const marc = await person("Marc", "Oliveira", "Consultant sécurité", { cp: 22 });
const hugo = await person("Hugo", "Delmas", "Développeur");
const chloe = await person("Chloé", "Bernier", "Designer UX", { schedule: [1, 1, 1, 1, 0, 0, 0] });
const yanis = await person("Yanis", "Morel", "Consultant data", { cp: 12 });
const elise = await person("Élise", "Garnier", "Cheffe de projet", { rtt: 8 });
const team = [lea, tom, ines, paul, sana, marc, hugo, chloe, yanis, elise];

const noClient = { siret: null, address: null, reportEmail: null, notes: null, contacts: [] };
const contact = (name: string, jobTitle: string, email: string) => ({ name, jobTitle, email, phone: null });
const halle = await saveClient(system, null, {
  ...noClient, name: "Halles du Nord (exemple)", address: "Lille", reportEmail: "cra@halles.example.com", contacts: [contact("Camille Roux", "Responsable produit", "camille@halles.example.com")],
});
const port = await saveClient(system, null, { ...noClient, name: "Port Atlantique (exemple)", address: "Nantes", reportEmail: "achats@port.example.com", contacts: [contact("Noé Tanguy", "Directeur technique", "noe@port.example.com")] });
const clinique = await saveClient(system, null, { ...noClient, name: "Clinique des Tilleuls (exemple)", address: "Saint-Denis" });
const mutuelle = await saveClient(system, null, {
  ...noClient, name: "Mutuelle des Rives (exemple)", address: "Lyon", reportEmail: "projets@mutuelle.example.com", contacts: [contact("Jeanne Perrot", "Directrice du numérique", "jeanne@mutuelle.example.com")],
});
const missionBase = { startDate: start, endDate: null as string | null, purchaseOrder: null as string | null };
const boutique = await saveMission(system, halle, null, { ...missionBase, name: "Refonte de la boutique", dailyRateCents: 52000, purchaseOrder: "BC-4471", soldDays: 220, memberIds: [lea.id, ines.id, sana.id] });
const flux = await saveMission(system, port, null, { ...missionBase, name: "Tableau de bord des flux", dailyRateCents: 61000, purchaseOrder: "PA-2026-18", soldDays: 120, memberIds: [tom.id, lea.id, yanis.id] });
const infra = await saveMission(system, port, null, { ...missionBase, name: "Infogérance", dailyRateCents: 48000, soldDays: null, memberIds: [paul.id] });
const audit = await saveMission(system, clinique, null, { ...missionBase, name: "Audit de sécurité", dailyRateCents: 70000, soldDays: 60, endDate: `${addMonths(month, 2)}-15`, memberIds: [marc.id] });
const espace = await saveMission(system, mutuelle, null, { ...missionBase, name: "Espace adhérents", dailyRateCents: 56000, purchaseOrder: "MR-0312", soldDays: 300, memberIds: [hugo.id, chloe.id, elise.id] });
const missions: Record<string, string[]> = {
  [lea.id]: [boutique, flux], [tom.id]: [flux], [ines.id]: [boutique], [paul.id]: [infra], [sana.id]: [boutique], [marc.id]: [audit],
  [hugo.id]: [espace], [chloe.id]: [espace], [yanis.id]: [flux], [elise.id]: [espace],
};

/* ---------- Congés ---------- */
const holidays = await getHolidays(start, lastDay(addMonths(month, 3)));
const workday = (d: ISODate) => {
  while (isWeekend(d) || holidays.has(d)) d = addDays(d, 1);
  return d;
};
const leave = async (who: Actor, code: string, from: ISODate, length: number, more: { startPm?: boolean; endAm?: boolean; comment?: string; decide?: "approve" | "refuse" } = {}) => {
  const startDate = workday(from);
  let endDate = startDate;
  for (let i = 1; i < length; i++) endDate = workday(addDays(endDate, 1));
  const id = await createLeave(who, who.id, { typeId: types[code]!, startDate, endDate, startPm: more.startPm ?? false, endAm: more.endAm ?? false, comment: more.comment ?? null }, null);
  if (more.decide === "approve") await approveLeave(admin, id);
  if (more.decide === "refuse") await refuseLeave(admin, id, "Échéance importante chez le client cette semaine-là.");
};
const past = (n: number, day: string) => `${addMonths(month, -n)}-${day}`;
await leave(lea, "CP", past(4, "10"), 5, { decide: "approve" });
await leave(tom, "CP", past(3, "04"), 3, { decide: "approve" });
await leave(sana, "MAL", past(1, "12"), 2, { decide: "approve" });
await leave(marc, "CP", past(2, "20"), 4, { decide: "approve" });
await leave(paul, "RTT", past(1, "20"), 1, { decide: "approve" });
await leave(ines, "EF", `${month}-03`, 1, { decide: "approve" });
await leave(lea, "RTT", `${month}-09`, 1, { startPm: true, decide: "approve" });
await leave(marc, "CP", addDays(now, -2), 5, { decide: "approve" });
await leave(sana, "CP", addDays(now, 5), 4, { decide: "approve" });
await leave(lea, "CP", addDays(now, 16), 5, { comment: "Les billets sont réservables jusqu’à vendredi." });
await leave(tom, "CP", addDays(now, 9), 5, { comment: "Déménagement." });
await leave(paul, "RTT", addDays(now, 25), 1, { endAm: true });
await leave(tom, "RTT", past(1, "24"), 1, { decide: "refuse" });
await leave(hugo, "CP", past(5, "14"), 5, { decide: "approve" });
await leave(chloe, "RTT", past(2, "06"), 2, { decide: "approve" });
await leave(yanis, "CP", past(3, "18"), 4, { decide: "approve" });
await leave(elise, "MAL", past(4, "22"), 3, { decide: "approve" });
await leave(elise, "CP", addDays(now, -1), 3, { decide: "approve" });
await leave(chloe, "CP", addDays(now, 12), 3, { decide: "approve" });
await leave(hugo, "CP", addDays(now, 20), 4, { comment: "Vacances d’hiver, dates souples si besoin." });
await leave(yanis, "RTT", addDays(now, 7), 1, { startPm: true });

/* ---------- CRA ---------- */
async function writeCra(who: Actor, m: string, until: ISODate, skip: ISODate[] = []) {
  const sheet = (await getSheet(who, who.id, m))!;
  const keys = missions[who.id]!.map((id) => `m:${id}`);
  let entries: Entries = sheet.entries;
  for (const day of sheet.days) {
    if (day.date > until || isExceptional(day) || skip.includes(day.date)) continue;
    const room = day.expected - day.leaveMinutes;
    if (room <= 0) continue;
    // Léa partage sa semaine : la seconde mission le vendredi.
    const key = keys[1] && new Date(`${day.date}T12:00:00Z`).getUTCDay() === 5 ? keys[1] : keys[0]!;
    const line = sheet.lines.find((l) => l.key === key)!;
    if (isLineOpen(line, day.date) && !getMinutes(entries, key, day.date)) entries = setMinutes(entries, key, day.date, room);
  }
  return saveSheet(who, who.id, m, { version: sheet.version, entries, notes: {}, comment: "" });
}
const submit = (who: Actor, id: string, acceptIncomplete = false) => submitSheet(who, id, { signature: who.name, acceptIncomplete, userAgent: "Démonstration" });
for (let n = 6; n >= 2; n--) {
  const m = addMonths(month, -n);
  for (const who of team) {
    const { id } = await writeCra(who, m, lastDay(m));
    await submit(who, id);
    await approveSheet(admin, id);
  }
}
const last = addMonths(month, -1);
for (const who of [ines, paul, hugo]) {
  const { id } = await writeCra(who, last, lastDay(last));
  await submit(who, id);
  await approveSheet(admin, id);
}
for (const who of [sana, marc, chloe]) {
  const { id } = await writeCra(who, last, lastDay(last));
  await submit(who, id);
}
{
  const { id } = await writeCra(tom, last, lastDay(last), [workday(`${last}-16`), workday(`${last}-17`)]);
  await submit(tom, id, true);
  await rejectSheet(admin, id, "Il manque deux jours en milieu de mois. Étiez-vous en formation ?");
}
{
  const { id } = await writeCra(lea, last, lastDay(last));
  await submit(lea, id);
  await approveSheet(admin, id);
}
// Deux brouillons du mois dernier jamais envoyés : l'un presque complet, l'autre à peine commencé.
await writeCra(yanis, last, `${last}-24`);
await writeCra(elise, last, `${last}-09`);
for (const who of [lea, ines, sana, marc, hugo, chloe, yanis]) await writeCra(who, month, addDays(now < firstDay(month) ? firstDay(month) : now, -3));

await closeDb();
console.log(`Démonstration prête. Mot de passe commun des comptes fictifs : ${DEMO_PASSWORD}
${owner ? `Administrateur : votre compte (${owner.email}), avec son propre mot de passe` : "Administratrice : nadia.ferrand@example.com"}
Salariée : lea.marchetti@example.com`);
