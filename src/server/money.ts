import { and, asc, desc, eq, gte, inArray, lte, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { together, type Db } from '../db/client.ts';
import { advances, clients, departments, expenses, files, staff } from '../db/schema.ts';
import { canDecideAdvance, deletesOwn, seesMoney, type Viewer } from '../lib/roles.ts';
import { localTime } from '../lib/time.ts';
import type { ADVANCE_KINDS, CATEGORIES, EXPENSE_TYPES, FileRef } from '../lib/work.ts';
import { resolveClients, type ClientChoice } from './clients.ts';
import { attach, checkFiles, dropContent, filesOf } from './files.ts';
import type { Fail } from './reports.ts';

export type Range = { from: string; to: string; staffId?: string; departmentId?: string };
export type ExpenseInput = {
  details: string; amountPaise: number; category: (typeof CATEGORIES)[number]; type: (typeof EXPENSE_TYPES)[number];
  clients: ClientChoice;
  /** One file of each. Left out in an edit: the saved one stays. */
  billId?: string | null; beforeId?: string | null; afterId?: string | null;
};
const BILL = /^(image\/|application\/pdf$)/;
const PHOTO = /^image\//;
const KINDS = ['expense', 'before', 'after'] as const;
const LOCKED: Fail = { ok: false, error: "Only today's own expenses can be changed." };

/** id null adds a new one. Anything older than today is locked, for everyone. */
export async function saveExpense(db: Db, viewer: Viewer, id: string | null, input: ExpenseInput, now: Date): Promise<{ ok: true } | Fail> {
  const { day } = localTime(now);
  const { clients: choice, billId, beforeId, afterId, ...fields } = input;
  const sent = ([['expense', billId], ['before', beforeId], ['after', afterId]] as const).flatMap(([kind, file]) => (file ? [{ kind, file }] : []));
  const bad = await checkFiles(db, viewer, sent.filter((x) => x.kind === 'expense').map((x) => x.file), BILL)
    ?? await checkFiles(db, viewer, sent.filter((x) => x.kind !== 'expense').map((x) => x.file), PHOTO);
  if (bad) return bad;
  const isClient = input.category === 'client';
  if (isClient && !choice.ids.length && !choice.newName.trim()) return { ok: false, error: 'Choose the client this expense is for.' };
  const chosen = isClient ? await resolveClients(db, choice) : [];
  if (!Array.isArray(chosen)) return chosen;
  const [clientId = null] = chosen;
  const values = { ...fields, clientId };
  if (id && !(await isOwn(db, viewer, id, day))) return LOCKED;
  const saved = id ?? crypto.randomUUID();
  const replaced = filesFor(saved, sent.map((x) => x.kind));
  const old = id && sent.length ? await db.select({ id: files.id }).from(files).where(replaced) : [];
  await together(db, [
    id ? db.update(expenses).set(values).where(own(viewer, id, day))
      : db.insert(expenses).values({ ...values, id: saved, staffId: viewer.id, day, createdAt: now }),
    ...(old.length ? [db.delete(files).where(replaced)] : []),
    ...sent.flatMap((x) => attach(db, viewer, [x.file], x.kind, saved)),
  ]);
  await dropContent(db, old);
  return { ok: true };
}
const filesFor = (expenseId: string, kinds: readonly (typeof KINDS)[number][]) => and(inArray(files.kind, [...kinds]), eq(files.refId, expenseId));
const own = (v: Viewer, id: string, day: string) => and(eq(expenses.id, id), eq(expenses.staffId, v.id), eq(expenses.day, day));

const isOwn = async (db: Db, v: Viewer, id: string, day: string) =>
  (await db.select({ id: expenses.id }).from(expenses).where(own(v, id, day))).length > 0;

export async function deleteExpense(db: Db, viewer: Viewer, id: string, now: Date): Promise<{ ok: true } | Fail> {
  const { day } = localTime(now);
  if (!deletesOwn(viewer.role)) return { ok: false, error: 'Only the CEO can delete this.' };
  if (!(await isOwn(db, viewer, id, day))) return LOCKED;
  const attached = await db.select({ id: files.id }).from(files).where(filesFor(id, KINDS));
  await together(db, [db.delete(expenses).where(own(viewer, id, day)), db.delete(files).where(filesFor(id, KINDS))]);
  await dropContent(db, attached);
  return { ok: true };
}

/** Only your own, unless you may see everyone's. */
const inRange = (viewer: Viewer, t: typeof expenses | typeof advances, q: Range) => and(
  seesMoney(viewer.role) ? undefined : eq(t.staffId, viewer.id), gte(t.day, q.from), lte(t.day, q.to),
  q.staffId ? eq(t.staffId, q.staffId) : undefined, q.departmentId ? eq(staff.departmentId, q.departmentId) : undefined,
);

export type ExpenseView = typeof expenses.$inferSelect & { staff: string; client: string | null; bill: FileRef | null; before: FileRef | null; after: FileRef | null };
export async function listExpenses(db: Db, viewer: Viewer, q: Range): Promise<ExpenseView[]> {
  const rows = await db.select({ e: expenses, staff: staff.name, client: clients.name }).from(expenses)
    .innerJoin(staff, eq(staff.id, expenses.staffId)).leftJoin(clients, eq(clients.id, expenses.clientId))
    .where(inRange(viewer, expenses, q)).orderBy(desc(expenses.day), asc(staff.name), asc(expenses.createdAt));
  const [bills, before, after] = await Promise.all(KINDS.map((k) => filesOf(db, k, rows.map((r) => r.e.id))));
  return rows.map(({ e, ...r }) => ({ ...e, ...r, bill: bills.get(e.id)?.[0] ?? null, before: before.get(e.id)?.[0] ?? null, after: after.get(e.id)?.[0] ?? null }));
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
const advanceRows = (db: Db) => db.select({
  a: advances, staff: staff.name, phone: staff.phone, designation: staff.designation, department: departments.name, decidedByName: decider.name,
}).from(advances)
  .innerJoin(staff, eq(staff.id, advances.staffId)).leftJoin(departments, eq(departments.id, staff.departmentId)).leftJoin(decider, eq(decider.id, advances.decidedBy));
export type AdvanceView = typeof advances.$inferSelect & { staff: string; phone: string; designation: string | null; department: string | null; decidedByName: string | null };

export async function listAdvances(db: Db, viewer: Viewer, q: Range): Promise<AdvanceView[]> {
  const rows = await advanceRows(db)
    .where(inRange(viewer, advances, q))
    .orderBy(desc(advances.createdAt));
  return rows.map(({ a, ...r }) => ({ ...a, ...r }));
}
export async function advancesToDecide(db: Db, viewer: Viewer): Promise<AdvanceView[]> {
  if (!seesMoney(viewer.role)) return [];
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
