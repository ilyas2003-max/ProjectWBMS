import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { oneOf, together } from '../src/db/client.ts';
import { openLocal } from '../src/db/local.ts';
import { departments, expenses, files, settings, staff } from '../src/db/schema.ts';
import type { Viewer } from '../src/lib/roles.ts';
import { readFile, saveFile } from '../src/server/files.ts';
import { deleteExpense, listExpenses, saveExpense } from '../src/server/money.ts';
import { savePerson } from '../src/server/people.ts';

const { db, migrate, close } = openLocal(null);
const now = new Date('2026-12-30T06:00:00Z');
let me: Viewer;
beforeAll(async () => {
  await migrate();
  await db.insert(settings).values({ goLive: '2026-12-01' });
  const [p] = await db.insert(staff).values({ name: 'Asha', phone: '9000000001', pinHash: 'x', role: 'admin' }).returning();
  me = { id: p.id, name: p.name, role: p.role, departmentId: null };
});
afterAll(close);

const upload = async (byte: number, at = now) => {
  const r = await saveFile(db, me, { name: 'bill.png', mime: 'image/png', data: new Uint8Array([byte]) }, at);
  if (!r.ok) throw new Error(r.error);
  return r.file.id;
};
const spend = (id: string | null, billId?: string) => saveExpense(db, me, id, { details: 'Tea', amountPaise: 100, category: 'office', type: 'food', clients: { ids: [], newName: '' }, billId }, now);

test('a list of ids is one value, whatever its length', async () => {
  const ids = Array.from({ length: 1000 }, () => crypto.randomUUID());
  const query = db.select().from(staff).where(oneOf(staff.id, [...ids, me.id]));
  expect(query.toSQL().params).toHaveLength(1);
  expect(await query).toHaveLength(1);
});

test('when one step fails, none is saved', async () => {
  await expect(together(db, [
    db.insert(departments).values({ name: 'Factory' }),
    db.insert(expenses).values({ staffId: 'nobody', day: '2026-12-30', details: 'x', amountPaise: 1, category: 'office', type: 'food', createdAt: now }),
  ])).rejects.toThrow();
  expect(await db.select().from(departments)).toEqual([]);
});

test('the content of a bill goes when it is replaced or its expense is deleted', async () => {
  const first = await upload(1);
  await spend(null, first);
  const [e] = await listExpenses(db, me, { from: '2026-12-30', to: '2026-12-30' });
  expect((await readFile(db, me, first))?.data).toEqual(new Uint8Array([1]));

  const second = await upload(2);
  await spend(e.id, second);
  expect([await db.files.get(first), await db.files.get(second)]).toEqual([null, new Uint8Array([2])]);
  await spend(e.id);
  expect((await listExpenses(db, me, { from: '2026-12-30', to: '2026-12-30' }))[0].bill?.id).toBe(second);

  expect(await deleteExpense(db, { ...me, role: 'staff' }, e.id, now)).toEqual({ ok: true });
  expect(await db.files.get(second)).toBeNull();
  expect(await db.select().from(files)).toEqual([]);
});

test('an expense keeps one before and one after photo beside its bill; a new one replaces only its own kind', async () => {
  const range = { from: '2026-12-30', to: '2026-12-30' };
  const base = { details: 'Repair', amountPaise: 100, category: 'office' as const, type: 'maintenance' as const, clients: { ids: [], newName: '' } };
  const [billId, beforeId, afterId] = [await upload(1), await upload(2), await upload(3)];
  expect(await saveExpense(db, me, null, { ...base, billId, beforeId }, now)).toEqual({ ok: true });
  const [e] = await listExpenses(db, me, range);
  expect([e.bill?.id, e.before?.id, e.after]).toEqual([billId, beforeId, null]);

  await saveExpense(db, me, e.id, { ...base, afterId }, now);
  const newer = await upload(4);
  await saveExpense(db, me, e.id, { ...base, beforeId: newer }, now);
  const [edited] = await listExpenses(db, me, range);
  expect([edited.bill?.id, edited.before?.id, edited.after?.id]).toEqual([billId, newer, afterId]);
  expect(await db.files.get(beforeId)).toBeNull();

  const pdf = await saveFile(db, me, { name: 'a.pdf', mime: 'application/pdf', data: new Uint8Array([1]) }, now);
  expect(pdf.ok && (await saveExpense(db, me, e.id, { ...base, afterId: pdf.file.id }, now)).ok).toBe(false);

  await deleteExpense(db, { ...me, role: 'staff' }, e.id, now);
  expect(await Promise.all([billId, newer, afterId].map((id) => db.files.get(id)))).toEqual([null, null, null]);
  await db.delete(files);
});

test('files that were never sent are removed after a day', async () => {
  const old = await upload(1, new Date(now.getTime() - 2 * 86_400_000));
  const recent = await upload(2);
  expect([await db.files.get(old), (await db.files.get(recent))?.length]).toEqual([null, 1]);
  expect(await db.select({ id: files.id }).from(files).where(eq(files.id, old))).toEqual([]);
});

test('the same phone number twice is refused with a clear message', async () => {
  const r = await savePerson(db, me, null, { name: 'Binu', phone: '9000000001', pin: '4821', role: 'staff', departmentId: null, active: true } as Parameters<typeof savePerson>[3]);
  expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/phone/i) });
});
