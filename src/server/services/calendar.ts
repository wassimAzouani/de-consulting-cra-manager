import { and, asc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import type { ISODate } from "@/domain/dates";
import { isAdmin, type Actor } from "../audit";
import { db } from "../db";
import { client, leaveRequest, leaveType, mission, missionAssignment, user } from "../db/schema";
import { getHolidays } from "./settings";

export interface CalendarBar {
  startDate: ISODate;
  startPm: boolean;
  endDate: ISODate;
  endAm: boolean;
  status: "pending" | "approved";
  isAbsence: boolean;
  /** Le type pour l'administrateur et l'intéressé, sinon « Absent ». */
  label: string;
}
export interface CalendarRow {
  userId: string;
  name: string;
  jobTitle: string | null;
  schedule: number[];
  bars: CalendarBar[];
}
export interface CalendarFilter {
  userId?: string;
  clientId?: string;
  missionId?: string;
  typeId?: string;
}

const assignedTo = (userId: string) =>
  db.select({ id: missionAssignment.missionId }).from(missionAssignment).where(eq(missionAssignment.userId, userId));

/**
 * Le motif ne quitte le serveur que pour l'administrateur ou l'intéressé. Le filtre par
 * type est ignoré pour un salarié : filtrer sur « Maladie » révélerait le motif.
 */
export async function getCalendar(actor: Actor, from: ISODate, to: ISODate, filter: CalendarFilter = {}) {
  const admin = isAdmin(actor);
  const typeId = admin ? filter.typeId : undefined;
  const holidays = await getHolidays(from, to);

  let memberIds: string[] | null = null;
  if (filter.clientId || filter.missionId) {
    const members = await db
      .selectDistinct({ userId: missionAssignment.userId })
      .from(missionAssignment)
      .innerJoin(mission, eq(mission.id, missionAssignment.missionId))
      .where(
        and(
          admin ? undefined : inArray(mission.id, assignedTo(actor.id)),
          filter.clientId ? eq(mission.clientId, filter.clientId) : undefined,
          filter.missionId ? eq(mission.id, filter.missionId) : undefined,
        ),
      );
    memberIds = members.map((r) => r.userId);
  }

  const people = await db
    .select({ userId: user.id, name: user.name, jobTitle: user.jobTitle, schedule: user.schedule })
    .from(user)
    .where(
      and(
        eq(user.isStaff, true),
        or(inArray(user.status, ["active", "invited"]), gte(user.exitDate, from)),
        or(isNull(user.hireDate), lte(user.hireDate, to)),
        filter.userId ? eq(user.id, filter.userId) : undefined,
        memberIds ? inArray(user.id, memberIds) : undefined,
      ),
    )
    .orderBy(asc(user.lastName), asc(user.firstName));

  const leaves = await db
    .select({ leave: leaveRequest, label: leaveType.label, isAbsence: leaveType.isAbsence })
    .from(leaveRequest)
    .innerJoin(leaveType, eq(leaveType.id, leaveRequest.typeId))
    .where(
      and(
        inArray(leaveRequest.status, ["pending", "approved"]),
        lte(leaveRequest.startDate, to),
        gte(leaveRequest.endDate, from),
        typeId ? eq(leaveRequest.typeId, typeId) : undefined,
      ),
    )
    .orderBy(asc(leaveRequest.startDate));

  const rows: CalendarRow[] = people.map((p) => ({
    ...p,
    bars: leaves
      .filter((l) => l.leave.userId === p.userId)
      .map(({ leave, label, isAbsence }) => ({
        startDate: leave.startDate,
        startPm: leave.startPm,
        endDate: leave.endDate,
        endAm: leave.endAm,
        status: leave.status as "pending" | "approved",
        isAbsence,
        label: admin || leave.userId === actor.id ? label : isAbsence ? "Absent" : "À distance",
      })),
  }));
  return {
    rows: typeId ? rows.filter((r) => r.bars.length) : rows,
    holidays: Object.fromEntries([...holidays].filter(([d]) => d >= from && d <= to)),
  };
}

/** Clients et missions proposés dans les filtres. */
export const missionOptions = (actor: Actor) =>
  db
    .select({ id: mission.id, name: mission.name, clientId: client.id, clientName: client.name })
    .from(mission)
    .innerJoin(client, eq(client.id, mission.clientId))
    .where(
      and(
        isNull(mission.archivedAt),
        isNull(client.archivedAt),
        isAdmin(actor) ? undefined : inArray(mission.id, assignedTo(actor.id)),
      ),
    )
    .orderBy(asc(client.name), asc(mission.name));
