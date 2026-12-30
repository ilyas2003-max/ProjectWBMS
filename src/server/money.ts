import { and, asc, desc, eq, gte, inArray, lte, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client.ts';
import { advances, clients, expenses, files, staff } from '../db/schema.ts';
import { canDecideAdvance, seesAdvances, type Viewer } from '../lib/roles.ts';
import { localTime } from '../lib/time.ts';
import type { ADVANCE_KINDS, CATEGORIES, EXPENSE_TYPES, FileRef } from '../lib/work.ts';
import { resolveClients, type ClientChoice } from './clients.ts';
import { attach, checkFiles, filesOf } from './files.ts';
import { staffScope, type Fail } from './reports.ts';

export type Range = { from: string; to: string; staffId?: string; departmentId?: string };
export type ExpenseInput = {
  details: string; amountPaise: number; category: (typeof CATEGORIES)[number]; type: (typeof EXPENSE_TYPES)[number];
  clients: ClientChoice; billId?: string | null;
};
const BILL = /^(image\/|application\/pdf$)/;
const LOCKED: Fail = { ok: false, error: "Only today's own expenses can be changed." };

/** id null adds a new one. Anything older than today is locked, for everyone. */
export async function saveExpense(db: Db, viewer: Viewer, id: string | null, input: ExpenseInput, now: Date): Promise<{ ok: true } | Fail> {
  const { day } = localTime(now);
  const { clients: choice, billId, ...fields } = input;
  const bills = billId ? [billId] : [];
  const bad = await checkFiles(db, viewer, bills, BILL);
  if (bad) return bad;
  const isClient = input.category === 'client';
  if (isClient && !choice.ids.length && !choice.newName.trim()) return { ok: false, error: 'Choose the client this expense is for.' };
  const [clientId = null] = isClient ? await resolveClients(db, choice) : [];
  return db.transaction(async (tx): Promise<{ ok: true } | Fail> => {
    const values = { ...fields, clientId };
    const [saved] = id
      ? await tx.update(expenses).set(values).where(own(viewer, id, day)).returning({ id: expenses.id })
      : await tx.insert(expenses).values({ ...values, staffId: viewer.id, day, createdAt: now }).returning({ id: expenses.id });
    if (!saved) return LOCKED;
    if (billId) {
      await tx.delete(files).where(and(eq(files.kind, 'expense'), eq(files.refId, saved.id)));
      await attach(tx, viewer, bills, 'expense', saved.id);
    }
    return { ok: true };
  });
}
const own = (v: Viewer, id: string, day: string) => and(eq(expenses.id, id), eq(expenses.staffId, v.id), eq(expenses.day, day));

export async function deleteExpense(db: Db, viewer: Viewer, id: string, now: Date): Promise<{ ok: true } | Fail> {
  return db.transaction(async (tx): Promise<{ ok: true } | Fail> => {
    const gone = await tx.delete(expenses).where(own(viewer, id, localTime(now).day)).returning({ id: expenses.id });
    if (!gone.length) return LOCKED;
    await tx.delete(files).where(and(eq(files.kind, 'expense'), eq(files.refId, id)));
    return { ok: true };
  });
}

const inRange = (viewer: Viewer, t: typeof expenses | typeof advances, q: Range) => and(
  staffScope(viewer), gte(t.day, q.from), lte(t.day, q.to),
  q.staffId ? eq(t.staffId, q.staffId) : undefined, q.departmentId ? eq(staff.departmentId, q.departmentId) : undefined,
);

export type ExpenseView = typeof expenses.$inferSelect & { staff: string; client: string | null; bill: FileRef | null };
export async function listExpenses(db: Db, viewer: Viewer, q: Range): Promise<ExpenseView[]> {
  const rows = await db.select({ e: expenses, staff: staff.name, client: clients.name }).from(expenses)
    .innerJoin(staff, eq(staff.id, expenses.staffId)).leftJoin(clients, eq(clients.id, expenses.clientId))
    .where(inRange(viewer, expenses, q)).orderBy(desc(expenses.day), asc(staff.name), asc(expenses.createdAt));
  const bills = await filesOf(db, 'expense', rows.map((r) => r.e.id));
  return rows.map(({ e, ...r }) => ({ ...e, ...r, bill: bills.get(e.id)?.[0] ?? null }));
}

export async function requestAdvance(
  db: Db, viewer: Viewer, input: { kind: (typeof ADVANCE_KINDS)[number]; amountPaise: number; reason: string }, now: Date,
): Promise<{ ok: true } | Fail> {
  await db.insert(advances).values({ ...input, staffId: viewer.id, day: localTime(now).day, createdAt: now });
  return { ok: true };
}

export async function decideAdvance(db: Db, viewer: Viewer, id: string, approve: boolean, now: Date): Promise<{ ok: true } | Fail> {
  const [a] = await db.select({ staffId: advances.staffId }).from(advances).where(eq(advances.id, id));
  if (!a || !canDecideAdvance(viewer, a.staffId)) return { ok: false, error: 'You cannot decide this request.' };
  const done = await db.update(advances).set({ status: approve ? 'approved' : 'rejected', decidedBy: viewer.id, decidedAt: now })
    .where(and(eq(advances.id, id), eq(advances.status, 'pending'))).returning({ id: advances.id });
  return done.length ? { ok: true } : { ok: false, error: 'Someone has already decided this request.' };
}

const decider = alias(staff, 'decider');
const advanceRows = (db: Db) => db.select({ a: advances, staff: staff.name, decidedByName: decider.name }).from(advances)
  .innerJoin(staff, eq(staff.id, advances.staffId)).leftJoin(decider, eq(decider.id, advances.decidedBy));
export type AdvanceView = typeof advances.$inferSelect & { staff: string; decidedByName: string | null };

/** Managers see only their own advances. */
export async function listAdvances(db: Db, viewer: Viewer, q: Range): Promise<AdvanceView[]> {
  const rows = await advanceRows(db)
    .where(and(inRange(viewer, advances, q), seesAdvances(viewer.role) ? undefined : eq(advances.staffId, viewer.id)))
    .orderBy(desc(advances.createdAt));
  return rows.map(({ a, ...r }) => ({ ...a, ...r }));
}
export async function advancesToDecide(db: Db, viewer: Viewer): Promise<AdvanceView[]> {
  if (!seesAdvances(viewer.role)) return [];
  const rows = await advanceRows(db).where(eq(advances.status, 'pending')).orderBy(asc(advances.createdAt));
  return rows.map(({ a, ...r }) => ({ ...a, ...r })).filter((a) => canDecideAdvance(viewer, a.staffId));
}
/** Own requests: everything still waiting, and the ones from the last days. */
export async function myAdvances(db: Db, viewer: Viewer, since: string): Promise<AdvanceView[]> {
  const rows = await advanceRows(db)
    .where(and(eq(advances.staffId, viewer.id), or(gte(advances.day, since), inArray(advances.status, ['pending']))))
    .orderBy(desc(advances.createdAt));
  return rows.map(({ a, ...r }) => ({ ...a, ...r }));
}
