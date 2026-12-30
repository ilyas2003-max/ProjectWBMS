import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import { together, type Db } from '../db/client.ts';
import { departments, sessions, staff } from '../db/schema.ts';
import { checkPin, hashPin } from '../lib/pin.ts';
import { managesStaff, ROLES, type Role, type Viewer } from '../lib/roles.ts';
import type { Fail } from './reports.ts';

export type PersonInput = { name: string; phone: string; role: Role; departmentId: string | null; active: boolean; pin?: string };
const NO: Fail = { ok: false, error: 'You are not allowed to do this.' };

const isDuplicate = (e: unknown): boolean => {
  const x = e as { message?: string; cause?: unknown };
  return Boolean(x?.message?.includes('UNIQUE constraint failed')) || (x?.cause !== undefined && isDuplicate(x.cause));
};

export async function savePerson(db: Db, viewer: Viewer, id: string | null, input: PersonInput): Promise<{ ok: true } | Fail> {
  if (!managesStaff(viewer.role)) return NO;
  if (input.role === 'manager' && !input.departmentId) return { ok: false, error: 'Choose the department this manager looks after.' };
  const { pin, ...fields } = input;
  try {
    if (!id) {
      if (!pin) return { ok: false, error: 'Set a 4-digit PIN.' };
      await db.insert(staff).values({ ...fields, pinHash: await hashPin(pin) });
      return { ok: true };
    }
    const [before] = await db.select({ id: staff.id }).from(staff).where(eq(staff.id, id));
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

export async function addDepartment(db: Db, viewer: Viewer, name: string): Promise<{ ok: true } | Fail> {
  if (!managesStaff(viewer.role)) return NO;
  const [same] = await db.select({ id: departments.id }).from(departments)
    .where(eq(sql`lower(${departments.name})`, sql`lower(${name})`));
  if (same) return { ok: false, error: 'This department already exists.' };
  await db.insert(departments).values({ name });
  return { ok: true };
}

export async function changeOwnPin(db: Db, viewer: Viewer, current: string, next: string): Promise<{ ok: true } | Fail> {
  const [me] = await db.select({ pinHash: staff.pinHash }).from(staff).where(eq(staff.id, viewer.id));
  if (!me || !(await checkPin(current, me.pinHash))) return { ok: false, error: 'Your current PIN is not correct.' };
  await db.update(staff).set({ pinHash: await hashPin(next) }).where(eq(staff.id, viewer.id));
  return { ok: true };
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
    id: staff.id, name: staff.name, phone: staff.phone, role: staff.role, active: staff.active,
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
