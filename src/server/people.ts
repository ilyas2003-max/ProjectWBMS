import { and, asc, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { together, type Db } from '../db/client.ts';
import { departments, files, sessions, staff, taskNotes, tasks } from '../db/schema.ts';
import { checkPin, hashPin } from '../lib/pin.ts';
import { deletesAnything, deletesStaff, managesStaff, ROLES, type Role, type Viewer } from '../lib/roles.ts';
import { erasePerson } from './delete.ts';
import { dropContent } from './files.ts';
import type { Fail } from './reports.ts';
import { countTry, hashToken } from './login.ts';
import { listHas } from './tasks.ts';

export type PersonInput = { name: string; phone: string; role: Role; designation?: string | null; departmentId: string | null; active: boolean; pin?: string };
const NO: Fail = { ok: false, error: 'You are not allowed to do this.' };

const hasCode = (e: unknown, code: string): boolean => {
  const x = e as { code?: string; cause?: unknown };
  return x?.code === code || (x?.cause !== undefined && hasCode(x.cause, code));
};
const isDuplicate = (e: unknown) => hasCode(e, '23505');
const isStillUsed = (e: unknown) => hasCode(e, '23503');

/** Only a CEO changes a CEO's account or makes someone CEO. While no CEO can log in, as in a new system, Admin and COO may, to add the first one. */
export async function mayManageCeo(db: Db, viewer: Viewer): Promise<boolean> {
  if (viewer.role === 'ceo') return true;
  if (!managesStaff(viewer.role)) return false;
  const [ceo] = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.role, 'ceo'), eq(staff.active, true))).limit(1);
  return !ceo;
}
const CEO_ONLY: Fail = { ok: false, error: "Only the CEO can change a CEO's account or make someone CEO." };

export async function savePerson(db: Db, viewer: Viewer, id: string | null, input: PersonInput): Promise<{ ok: true } | Fail> {
  if (!managesStaff(viewer.role)) return NO;
  if (input.role === 'manager' && !input.departmentId) return { ok: false, error: 'Choose the department this manager looks after.' };
  const { pin, ...fields } = input;
  const [before] = id ? await db.select({ role: staff.role }).from(staff).where(eq(staff.id, id)) : [];
  if ((input.role === 'ceo' || before?.role === 'ceo') && !(await mayManageCeo(db, viewer))) return CEO_ONLY;
  try {
    if (!id) {
      if (!pin) return { ok: false, error: 'Set a 4-digit PIN.' };
      await db.insert(staff).values({ ...fields, pinHash: await hashPin(pin) });
      return { ok: true };
    }
    if (!before) return NO;
    if (id === viewer.id && (!input.active || input.role !== viewer.role)) {
      return { ok: false, error: 'You cannot switch off your own account or change your own role.' };
    }
    const newPin = pin ? { pinHash: await hashPin(pin), failedAttempts: 0, lockedUntil: null } : {};
    const signOut = (pin && id !== viewer.id) || !input.active;
    await together(db, [
      db.update(staff).set({ ...fields, ...newPin }).where(eq(staff.id, id)),
      ...(signOut ? [db.delete(sessions).where(eq(sessions.staffId, id))] : []),
    ]);
    return { ok: true };
  } catch (e) {
    if (isDuplicate(e)) return { ok: false, error: 'Someone already uses this phone number.' };
    throw e;
  }
}

/** Admin: only an account without any work, because reports, tasks, expenses and the rest must keep the name of who did them. The CEO: with all of it. */
export async function deletePerson(db: Db, viewer: Viewer, id: string): Promise<{ ok: true } | Fail> {
  if (!deletesStaff(viewer.role)) return NO;
  if (id === viewer.id) return { ok: false, error: 'You cannot delete your own account.' };
  if (deletesAnything(viewer.role)) { await erasePerson(db, id); return { ok: true }; }
  const [who] = await db.select({ role: staff.role }).from(staff).where(eq(staff.id, id));
  if (who?.role === 'ceo' && !(await mayManageCeo(db, viewer))) return CEO_ONLY;
  const KEEP: Fail = { ok: false, error: 'This person has reports, tasks, expenses or other records, so the account cannot be deleted. Untick "Can log in" and save to switch it off instead.' };
  // These lists are not foreign keys, so the database does not check them by itself.
  const [[task], [note]] = await Promise.all([
    db.select({ id: tasks.id }).from(tasks).where(listHas(tasks.assigneeIds, id)).limit(1),
    db.select({ id: taskNotes.id }).from(taskNotes).where(listHas(taskNotes.visibleTo, id)).limit(1),
  ]);
  if (task || note) return KEEP;
  try {
    const unsent = await db.transaction(async (tx) => {
      const gone = await tx.delete(files).where(and(eq(files.ownerId, id), isNull(files.kind))).returning({ id: files.id });
      await tx.delete(staff).where(eq(staff.id, id)); // sessions and login history go with it
      return gone;
    });
    await dropContent(db, unsent);
    return { ok: true };
  } catch (e) {
    if (isStillUsed(e)) return KEEP;
    throw e;
  }
}

export async function addDepartment(db: Db, viewer: Viewer, name: string): Promise<{ ok: true } | Fail> {
  if (!managesStaff(viewer.role)) return NO;
  const [same] = await db.select({ id: departments.id, active: departments.active }).from(departments)
    .where(eq(sql`lower(${departments.name})`, sql`lower(${name})`));
  if (same?.active) return { ok: false, error: 'This department already exists.' };
  if (same) await db.update(departments).set({ name, active: true }).where(eq(departments.id, same.id)); // deleted before
  else await db.insert(departments).values({ name });
  return { ok: true };
}

/** The row stays, hidden, because older tasks show its name. Adding the same name again brings it back. The people in it stay, without a department. */
export async function deleteDepartment(db: Db, viewer: Viewer, id: string): Promise<{ ok: true } | Fail> {
  if (!deletesAnything(viewer.role)) return NO;
  await together(db, [
    db.update(staff).set({ departmentId: null }).where(eq(staff.departmentId, id)),
    db.update(departments).set({ active: false }).where(eq(departments.id, id)),
  ]);
  return { ok: true };
}

/** Wrong tries count like at login, so the PIN cannot be guessed here either. Other devices must log in again; token: the one that stays. */
export async function changeOwnPin(db: Db, viewer: Viewer, current: string, next: string, now: Date, token = ''): Promise<{ ok: true } | Fail> {
  const me = await countTry(db, eq(staff.id, viewer.id), now);
  if (!me) return { ok: false, error: 'Too many wrong tries. Try again later.' };
  if (!(await checkPin(current, me.pinHash))) return { ok: false, error: 'Your current PIN is not correct.' };
  await together(db, [
    db.update(staff).set({ pinHash: await hashPin(next), failedAttempts: 0, lockedUntil: null }).where(eq(staff.id, viewer.id)),
    db.delete(sessions).where(and(eq(sessions.staffId, viewer.id), ne(sessions.tokenHash, hashToken(token)))),
  ]);
  return { ok: true };
}

/** For scripts/ceo-pin.ts, run on the office computer, when a CEO forgot the PIN. Logs out all their devices. */
export async function resetCeoPin(db: Db, phone: string, pin: string): Promise<{ ok: true; name: string } | Fail> {
  const [ceo] = await db.update(staff).set({ pinHash: await hashPin(pin), failedAttempts: 0, lockedUntil: null })
    .where(and(eq(staff.phone, phone), eq(staff.role, 'ceo'), eq(staff.active, true))).returning({ id: staff.id, name: staff.name });
  if (!ceo) return { ok: false, error: 'No CEO who can log in has this phone number.' };
  await db.delete(sessions).where(eq(sessions.staffId, ceo.id));
  return { ok: true, name: ceo.name };
}

export const listDepartments = (db: Db) =>
  db.select({ id: departments.id, name: departments.name }).from(departments).where(eq(departments.active, true)).orderBy(asc(departments.name));

export type Heads = Map<string, { id: string; name: string }[]>;
/** The Head of Department is the manager who looks after it. A department can have more than one, or none. */
export async function departmentHeads(db: Db): Promise<Heads> {
  const rows = await db.select({ id: staff.id, name: staff.name, departmentId: staff.departmentId }).from(staff)
    .where(and(eq(staff.role, 'manager'), eq(staff.active, true), isNotNull(staff.departmentId))).orderBy(asc(staff.name));
  const heads: Heads = new Map();
  for (const { departmentId, ...p } of rows) heads.set(departmentId!, [...(heads.get(departmentId!) ?? []), p]);
  return heads;
}
export const headNames = (heads: Heads, departmentId: string | null) => (heads.get(departmentId ?? '') ?? []).map((h) => h.name).join(', ');

export async function listPeople(db: Db, viewer: Viewer) {
  if (!managesStaff(viewer.role)) return [];
  return db.select({
    id: staff.id, name: staff.name, phone: staff.phone, role: staff.role, designation: staff.designation, active: staff.active,
    departmentId: staff.departmentId, department: departments.name,
  }).from(staff).leftJoin(departments, eq(departments.id, staff.departmentId)).orderBy(asc(staff.name));
}

/** Departments by name, "No department" last. Inside each, the head first, then by role and name. */
export function byDepartment<T extends { name: string; role: Role; departmentId: string | null; department: string | null }>(list: T[]) {
  const groups = new Map<string | null, { id: string | null; name: string; people: T[] }>();
  for (const p of list) {
    if (!groups.has(p.departmentId)) groups.set(p.departmentId, { id: p.departmentId, name: p.department ?? 'No department', people: [] });
    groups.get(p.departmentId)!.people.push(p);
  }
  const rank = (p: T) => (p.departmentId && p.role === 'manager' ? -1 : ROLES.indexOf(p.role));
  for (const g of groups.values()) g.people.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  return [...groups.values()].sort((a, b) => Number(a.id === null) - Number(b.id === null) || a.name.localeCompare(b.name));
}
