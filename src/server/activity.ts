import { and, asc, desc, eq, gt, gte, lt, max } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { departments, loginEvents, staff } from '../db/schema.ts';
import { seesLogins, type Viewer } from '../lib/roles.ts';
import { addDays, fromLocalInput } from '../lib/time.ts';

export const MAX_EVENTS = 300;
/** A page reports every 60 seconds. One lost report must not show the person as offline. */
const ONLINE_MS = 150_000;

export const markOnline = (db: Db, staffId: string, now: Date) =>
  db.update(staff).set({ lastSeenAt: now, onlineUntil: new Date(now.getTime() + ONLINE_MS) }).where(eq(staff.id, staffId));

/** Ids of the people online now. null: this viewer may not know. */
export async function onlineNow(db: Db, viewer: Viewer, now: Date): Promise<Set<string> | null> {
  if (!seesLogins(viewer.role)) return null;
  const rows = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.active, true), gt(staff.onlineUntil, now)));
  return new Set(rows.map((r) => r.id));
}

/** Everyone's last login and when they last had the app open, and what happened on these days, newest first. Empty for anyone but Admin and CEO. */
export async function loadLogins(db: Db, viewer: Viewer, q: { from: string; to: string; staffId?: string }) {
  if (!seesLogins(viewer.role)) return { people: [], events: [] };
  const start = (day: string) => fromLocalInput(`${day}T00:00`);
  const [people, events] = await Promise.all([
    db.select({ id: staff.id, name: staff.name, role: staff.role, active: staff.active, departmentId: staff.departmentId, department: departments.name, lastSeenAt: staff.lastSeenAt, lastLogin: max(loginEvents.at) }).from(staff)
      .leftJoin(loginEvents, and(eq(loginEvents.staffId, staff.id), eq(loginEvents.kind, 'login')))
      .leftJoin(departments, eq(departments.id, staff.departmentId)).groupBy(staff.id, departments.id).orderBy(asc(staff.name)),
    db.select({ id: loginEvents.id, name: staff.name, kind: loginEvents.kind, device: loginEvents.device, at: loginEvents.at }).from(loginEvents)
      .innerJoin(staff, eq(staff.id, loginEvents.staffId))
      .where(and(gte(loginEvents.at, start(q.from)), lt(loginEvents.at, start(addDays(q.to, 1))), q.staffId ? eq(loginEvents.staffId, q.staffId) : undefined))
      .orderBy(desc(loginEvents.at)).limit(MAX_EVENTS),
  ]);
  return { people, events };
}
