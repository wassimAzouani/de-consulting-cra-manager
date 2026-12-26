import "server-only";
import { desc, inArray, like, or } from "drizzle-orm";
import { formatMonthTitle, isISOMonth } from "@/domain/dates";
import { db } from "../db";
import { auditLog, client, cra, leaveRequest, leaveType, mission, user } from "../db/schema";

/** Ce que dit chaque trace, en clair. Une trace inconnue garde son code, lisible. */
const LABELS: Record<string, string> = {
  "connexion": "Connexion",
  "connexion.echec": "Échec de connexion",
  "connexion.bloquee": "Compte bloqué après plusieurs échecs",
  "compte.premier": "Création du premier compte",
  "compte.active": "Activation du compte",
  "compte.valide": "Compte validé par e-mail",
  "invitation.envoyee": "Invitation envoyée",
  "mot_de_passe.modifie": "Mot de passe modifié",
  "mot_de_passe.reinitialise": "Mot de passe réinitialisé",
  "2fa.activee": "Double authentification activée",
  "2fa.desactivee": "Double authentification désactivée",
  "2fa.effacee": "Double authentification effacée par un administrateur",
  "sessions.fermees": "Autres appareils déconnectés",
  "cra.cree": "CRA commencé",
  "cra.modifie": "CRA modifié",
  "cra.soumis": "CRA envoyé",
  "cra.repris": "CRA repris avant validation",
  "cra.valide": "CRA validé",
  "cra.rejete": "CRA renvoyé pour correction",
  "cra.renvoye": "CRA renvoyé au client",
  "cra.deverrouille": "CRA déverrouillé",
  "cra.temps_retire": "Temps retiré d’un CRA",
  "cra.supprime": "CRA supprimé",
  "conge.demande": "Congé demandé",
  "conge.saisi": "Absence saisie par un administrateur",
  "conge.modifie": "Congé modifié",
  "conge.valide": "Congé validé",
  "conge.refuse": "Congé refusé",
  "conge.annule": "Congé annulé",
  "solde.modifie": "Solde de congés modifié",
  "salarie.cree": "Salarié créé",
  "salarie.modifie": "Salarié modifié",
  "salarie.desactive": "Salarié désactivé",
  "salarie.reactive": "Salarié réactivé",
  "salarie.supprime": "Salarié supprimé",
  "salarie.efface": "Données d’un salarié effacées",
  "donnees.exportees": "Données personnelles exportées",
  "client.cree": "Client créé",
  "client.modifie": "Client modifié",
  "client.archive": "Client archivé",
  "client.restaure": "Client restauré",
  "client.supprime": "Client supprimé",
  "mission.creee": "Mission créée",
  "mission.modifiee": "Mission modifiée",
  "mission.archivee": "Mission archivée",
  "mission.restauree": "Mission restaurée",
  "mission.supprimee": "Mission supprimée",
  "entreprise.modifiee": "Paramètres de l’entreprise modifiés",
  "logo.modifie": "Logo modifié",
  "ferie.ajoute": "Jour férié ajouté",
  "ferie.retire": "Jour férié retiré",
  "ferie.retabli": "Jour férié rétabli",
  "ferie.travaille": "Jour férié passé en jour travaillé",
  "type_absence.cree": "Type d’absence créé",
  "type_absence.modifie": "Type d’absence modifié",
};

/** Familles du filtre : chacune réunit les traces dont le code commence par l'un de ces préfixes. */
export const JOURNAL_KINDS = {
  acces: { label: "Connexions et accès", prefixes: ["connexion", "compte.", "invitation.", "mot_de_passe.", "2fa.", "sessions."] },
  cra: { label: "CRA", prefixes: ["cra."] },
  conges: { label: "Congés", prefixes: ["conge.", "solde."] },
  salaries: { label: "Salariés", prefixes: ["salarie.", "donnees."] },
  clients: { label: "Clients et missions", prefixes: ["client.", "mission."] },
  reglages: { label: "Réglages", prefixes: ["entreprise.", "logo.", "ferie.", "type_absence."] },
} as const;
export type JournalKind = keyof typeof JOURNAL_KINDS;

export interface JournalRow { id: string; at: string; who: string; what: string; about: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Les dernières traces, les plus récentes d'abord, avec ce sur quoi elles portent quand il existe encore. */
export async function listJournal(kind: JournalKind | undefined, limit: number): Promise<{ rows: JournalRow[]; more: boolean }> {
  const logs = await db
    .select({ id: auditLog.id, at: auditLog.at, actorId: auditLog.actorId, actorName: auditLog.actorName, action: auditLog.action, entity: auditLog.entity, entityId: auditLog.entityId })
    .from(auditLog)
    .where(kind ? or(...JOURNAL_KINDS[kind].prefixes.map((p) => like(auditLog.action, `${p}%`))) : undefined)
    .orderBy(desc(auditLog.at))
    .limit(limit + 1);
  const shown = logs.slice(0, limit);
  const ids = (entity: string, uuid = true) => [...new Set(shown.filter((l) => l.entity === entity && (!uuid || UUID.test(l.entityId))).map((l) => l.entityId))];
  const [users, clients, missions, types, sheets, leaves] = await Promise.all([
    ids("user", false).length ? db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, ids("user", false))) : [],
    ids("client").length ? db.select({ id: client.id, name: client.name }).from(client).where(inArray(client.id, ids("client"))) : [],
    ids("mission").length ? db.select({ id: mission.id, name: mission.name }).from(mission).where(inArray(mission.id, ids("mission"))) : [],
    ids("leave_type").length ? db.select({ id: leaveType.id, name: leaveType.label }).from(leaveType).where(inArray(leaveType.id, ids("leave_type"))) : [],
    ids("cra").length ? db.select({ id: cra.id, userId: cra.userId, month: cra.month }).from(cra).where(inArray(cra.id, ids("cra"))) : [],
    ids("leave").length ? db.select({ id: leaveRequest.id, userId: leaveRequest.userId }).from(leaveRequest).where(inArray(leaveRequest.id, ids("leave"))) : [],
  ]);
  // Les CRA et les congés portent sur une personne : son nom vient d'une seconde lecture.
  const owners = [...new Set([...sheets, ...leaves].map((r) => r.userId))].filter((id) => !users.some((u) => u.id === id));
  const people = new Map([...users, ...(owners.length ? await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, owners)) : [])].map((u) => [u.id, u.name]));
  const names = new Map<string, string>([...clients, ...missions, ...types].map((r) => [r.id, r.name]));
  for (const s of sheets) names.set(s.id, [people.get(s.userId), isISOMonth(s.month) ? formatMonthTitle(s.month).toLowerCase() : null].filter(Boolean).join(", "));
  for (const l of leaves) names.set(l.id, people.get(l.userId) ?? "");
  return {
    more: logs.length > limit,
    rows: shown.map((l) => {
      const about = l.entity === "user" ? (l.entityId === l.actorId ? null : people.get(l.entityId)) : names.get(l.entityId);
      return { id: l.id, at: l.at.toISOString(), who: l.actorName, what: LABELS[l.action] ?? l.action.replace(/[._]/g, " "), about: about || null };
    }),
  };
}
