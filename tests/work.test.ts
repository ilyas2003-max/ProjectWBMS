import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.ts';
import { openLocal } from '../src/db/local.ts';
import * as tables from '../src/db/schema.ts';
import { departments, settings, staff } from '../src/db/schema.ts';
import type { Role, Viewer } from '../src/lib/roles.ts';
import { formatMoney, parseAmount } from '../src/lib/work.ts';
import { listClients, NO_CLIENTS } from '../src/server/clients.ts';
import { toExcel } from '../src/server/excel.ts';
import { readFile, saveFile } from '../src/server/files.ts';
import { readFilter } from '../src/server/filter.ts';
import { advancesToDecide, decideAdvance, deleteExpense, listAdvances, listExpenses, requestAdvance, saveExpense } from '../src/server/money.ts';
import { loadDays, saveSettings, submitReport } from '../src/server/reports.ts';
import { departmentHeads, headNames } from '../src/server/people.ts';
import { buildTables, loadReport, overview, REPORT_TABS } from '../src/server/summary.ts';
import { addNote, createTask, deleteTask, listTasks, setTaskStatus, type TaskInput, type TaskTab } from '../src/server/tasks.ts';

const DAY = '2026-12-30';
const ist = (hm: string, day = DAY) => new Date(`${day}T${hm}+05:30`);
const NOW = ist('11:00');
const Q = { from: DAY, to: DAY };
let conn: ReturnType<typeof openLocal>;
let db: Db;
const who: Record<string, Viewer> = {};
let sales: string;

const clear = async () => {
  const { loginEvents, sessions, attendanceComments, attendance, dailyReports, files, taskNotes, tasks, expenses, advances, clients, staff, departments, settings } = tables;
  for (const t of [loginEvents, sessions, attendanceComments, attendance, dailyReports, files, taskNotes, tasks, expenses, advances, clients, staff, departments, settings]) await db.delete(t);
};
beforeAll(async () => { conn = openLocal(null); db = conn.db; await conn.migrate(); });
afterAll(() => conn.close());
beforeEach(async () => {
  await clear();
  await db.insert(settings).values({ goLive: '2026-12-01' });
  const [a, b] = await db.insert(departments).values([{ name: 'Sales' }, { name: 'Factory' }]).returning();
  sales = a.id;
  const list: [string, Role, string | null][] = [['ceo', 'ceo', null], ['admin', 'admin', null], ['finance', 'finance', null],
    ['manager', 'manager', a.id], ['zeba', 'staff', a.id], ['omar', 'staff', b.id]];
  for (const [i, [name, role, departmentId]] of list.entries()) {
    const [p] = await db.insert(staff).values({ name, phone: `900000000${i}`, role, departmentId, pinHash: 'x:y', createdAt: ist('00:00', '2026-12-01') }).returning();
    who[name] = { id: p.id, name, role, departmentId };
  }
});
const upload = async (v: string, mime = 'image/png') => {
  const r = await saveFile(db, who[v], { name: 'f', mime, data: new Uint8Array([1, 2, 3]) }, NOW);
  if (!r.ok) throw new Error(r.error);
  return r.file.id;
};
const give = async (by: string, target: TaskInput['targets'][number], o: Partial<TaskInput> = {}, now = NOW) => {
  const r = await createTask(db, who[by], { title: 'Job', priority: 'medium', targets: [target], ...o }, now);
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const to = (name: string) => ({ kind: 'person' as const, id: who[name].id });
const titles = async (v: string, tab: TaskTab = 'mine', now = NOW) => (await listTasks(db, who[v], tab, now)).map((t) => t.title);

describe('tasks', () => {
  it('reaches a person, a department, or everyone', async () => {
    await give('zeba', to('omar'), { title: 'person' });
    await give('ceo', { kind: 'department', id: sales }, { title: 'dept' });
    await give('manager', { kind: 'everyone' }, { title: 'all' });
    expect((await titles('zeba')).sort()).toEqual(['all', 'dept']);
    expect((await titles('omar')).sort()).toEqual(['all', 'person']);
    expect(await titles('zeba', 'given')).toEqual(['person']);
    expect(await titles('zeba', 'top')).toEqual(['dept']);
  });
  it('goes to several people and departments at once, from the CEO and Admin only', async () => {
    const both = [to('omar'), { kind: 'department' as const, id: sales }];
    expect(await createTask(db, who.manager, { title: 'x', priority: 'low', targets: both }, NOW)).toMatchObject({ ok: false });
    await give('ceo', to('omar'), { title: 'many', targets: both });
    await give('admin', to('omar'), { title: 'pair', targets: [to('zeba'), to('omar')] });
    for (const name of ['zeba', 'manager', 'omar']) expect(await titles(name)).toContain('many');
    expect(await titles('finance')).toEqual([]);
    expect((await titles('zeba')).sort()).toEqual(['many', 'pair']);
    const [t] = await listTasks(db, who.ceo, 'given', NOW);
    expect(t.target).toBe('Sales department, omar');
  });
  it('keeps older open tasks, drops older completed ones, pins reminders', async () => {
    const old = ist('09:00', '2026-12-28');
    const a = await give('ceo', to('zeba'), { title: 'old done', priority: 'high' }, old);
    await setTaskStatus(db, who.zeba, a, 'completed', old);
    await give('ceo', to('zeba'), { title: 'old open', priority: 'high' }, old);
    await give('ceo', to('zeba'), { title: 'reminder', priority: 'low', remindAt: ist('15:00') });
    expect(await titles('zeba')).toEqual(['reminder', 'old open']);
  });
  it('is changed only by those involved, deleted only by its creator', async () => {
    const id = await give('ceo', to('zeba'));
    for (const v of ['omar', 'finance', 'manager']) expect((await setTaskStatus(db, who[v], id, 'blocked', NOW)).ok).toBe(false);
    expect((await setTaskStatus(db, who.zeba, id, 'blocked', NOW)).ok).toBe(true);
    expect((await deleteTask(db, who.zeba, id)).ok).toBe(false);
    expect((await deleteTask(db, who.ceo, id)).ok).toBe(true);
  });
  it('shows a private note and its file only to the author and the chosen', async () => {
    const id = await give('ceo', { kind: 'everyone' });
    const file = await upload('zeba');
    expect((await addNote(db, who.zeba, id, { text: 'secret', visibleTo: [who.omar.id], fileIds: [file] }, NOW)).ok).toBe(true);
    const sees = async (v: string) => [(await listTasks(db, who[v], 'mine', NOW))[0].notes.length, (await readFile(db, who[v], file)) !== null];
    expect(await sees('zeba')).toEqual([1, true]);
    expect(await sees('omar')).toEqual([1, true]);
    for (const v of ['ceo', 'manager']) expect(await sees(v)).toEqual([0, false]);
  });
  it('takes voice notes only from CEO and COO, and refuses past dates', async () => {
    const voiceId = await upload('zeba', 'audio/webm');
    expect(await createTask(db, who.zeba, { title: 'x', priority: 'low', targets: [to('omar')], voiceId }, NOW)).toMatchObject({ ok: false });
    await give('ceo', to('zeba'), { voiceId: await upload('ceo', 'audio/webm;codecs=opus') });
    expect((await listTasks(db, who.zeba, 'mine', NOW))[0].voice).toHaveLength(1);
    expect(await createTask(db, who.ceo, { title: 'x', priority: 'low', targets: [to('omar')], dueDay: '2026-12-29' }, NOW)).toMatchObject({ ok: false });
  });
});

describe('files', () => {
  it('cannot be taken by someone else or used twice', async () => {
    const file = await upload('zeba');
    expect(await readFile(db, who.ceo, file)).toBeNull();
    expect(await createTask(db, who.omar, { title: 'x', priority: 'low', targets: [to('omar')], fileIds: [file] }, NOW)).toMatchObject({ ok: false });
    await give('zeba', to('omar'), { fileIds: [file] });
    expect(await readFile(db, who.omar, file)).not.toBeNull();
    expect(await readFile(db, who.manager, file)).toBeNull();
    expect(await createTask(db, who.zeba, { title: 'x', priority: 'low', targets: [to('zeba')], fileIds: [file] }, NOW)).toMatchObject({ ok: false });
  });
});

describe('expenses and advances', () => {
  const lunch = { details: 'Lunch', amountPaise: 12000, category: 'office' as const, type: 'food' as const, clients: NO_CLIENTS };
  const seen = async (v: string) => (await listExpenses(db, who[v], Q)).length;
  it('are seen by the person, their manager, Finance and the top', async () => {
    const billId = await upload('zeba');
    expect((await saveExpense(db, who.zeba, null, { ...lunch, billId }, NOW)).ok).toBe(true);
    expect(await Promise.all(['zeba', 'manager', 'finance', 'ceo', 'admin', 'omar'].map(seen))).toEqual([1, 1, 1, 1, 1, 0]);
    expect(await readFile(db, who.finance, billId)).not.toBeNull();
    expect(await readFile(db, who.omar, billId)).toBeNull();
  });
  it('can be changed only today and only by their owner', async () => {
    await saveExpense(db, who.zeba, null, lunch, NOW);
    const [e] = await listExpenses(db, who.zeba, Q);
    const tomorrow = ist('00:01', '2026-12-31');
    expect((await saveExpense(db, who.finance, e.id, lunch, NOW)).ok).toBe(false);
    expect((await saveExpense(db, who.zeba, e.id, lunch, tomorrow)).ok).toBe(false);
    expect((await deleteExpense(db, who.zeba, e.id, tomorrow)).ok).toBe(false);
    expect((await saveExpense(db, who.zeba, e.id, { ...lunch, amountPaise: 500 }, NOW)).ok).toBe(true);
    expect((await deleteExpense(db, who.zeba, e.id, NOW)).ok).toBe(true);
    expect(await seen('zeba')).toBe(0);
  });
  it('need a client in the client category; a new client needs a phone number, and no name or number twice', async () => {
    const forClient = (newName: string, newPhone = '') => saveExpense(db, who.zeba, null, { ...lunch, category: 'client', clients: { ids: [], newName, newPhone } }, NOW);
    expect((await forClient(' ')).ok).toBe(false);
    expect((await forClient('Hotel Marina')).ok).toBe(false);
    expect((await forClient('Hotel Marina', '98765 43210')).ok).toBe(true);
    expect(await forClient(' hotel  marina ', '9000011111')).toMatchObject({ ok: false, error: expect.stringContaining('already a client') });
    expect(await forClient('Marina Hotels', '+91 9876543210')).toMatchObject({ ok: false, error: expect.stringContaining('already saved for Hotel Marina') });
    expect(await listClients(db)).toHaveLength(1);
  });
  it('advances are decided once, never by yourself, and hidden from managers; Admin only sees them', async () => {
    await requestAdvance(db, who.zeba, { kind: 'salary', amountPaise: 100, reason: 'Rent' }, NOW);
    await requestAdvance(db, who.finance, { kind: 'visit', amountPaise: 100, reason: 'Trip' }, NOW);
    expect((await advancesToDecide(db, who.finance)).map((a) => a.staff)).toEqual(['zeba']);
    const [own] = (await listAdvances(db, who.finance, Q)).filter((a) => a.staff === 'finance');
    const [zeba] = await listAdvances(db, who.zeba, Q);
    for (const v of ['manager', 'admin']) {
      expect(await listAdvances(db, who[v], Q)).toHaveLength(v === 'admin' ? 2 : 0);
      expect(await advancesToDecide(db, who[v])).toEqual([]);
      expect((await decideAdvance(db, who[v], zeba.id, true, NOW)).ok).toBe(false);
    }
    expect((await decideAdvance(db, who.finance, own.id, true, NOW)).ok).toBe(false);
    expect((await decideAdvance(db, who.finance, zeba.id, true, NOW)).ok).toBe(true);
    expect((await decideAdvance(db, who.ceo, zeba.id, false, NOW)).ok).toBe(false);
  });
  it('reads and shows amounts', () => {
    expect(['1,250.50', '₹ 5', '0', '-4', '1.234', 'abc', ''].map(parseAmount)).toEqual([125050, 500, null, null, null, null, null]);
    expect(formatMoney(12345678)).toBe('₹1,23,456.78');
  });
});

describe('reports screen', () => {
  const office = { lat: 10.976, lng: 76.2254 };
  it('saves photos and clients with a report, and an edit keeps them', async () => {
    const photo = await upload('zeba');
    const base = { slot: 'morning' as const, text: 'Plan' };
    await submitReport(db, who.zeba, { ...base, location: office, photoIds: [photo], clients: { ids: [], newName: 'Acme', newPhone: '9123456780' } }, ist('09:00'), async () => 'Office');
    await submitReport(db, who.zeba, { ...base, text: 'Plan 2' }, ist('09:30'), async () => 'Office');
    const [row] = await loadDays(db, who.manager, { ...Q, staffId: who.zeba.id }, NOW);
    expect(row.reports[0]).toMatchObject({ text: 'Plan 2', clients: ['Acme'], photos: [{ id: photo }] });
    expect((await buildTables(db, who.ceo, 'clients', Q, NOW))[0].rows[0].cells[0]).toBe('Acme');
  });
  it('stays inside the viewer\'s scope in every tab, whatever the filter asks', async () => {
    await give('omar', to('omar'), { title: 'factory job' });
    await saveExpense(db, who.omar, null, { details: 'Bolt', amountPaise: 100, category: 'factory', type: 'purchase', clients: NO_CLIENTS }, NOW);
    for (const tab of REPORT_TABS) {
      for (const q of [Q, { ...Q, staffId: who.omar.id }]) {
        expect(JSON.stringify(await buildTables(db, who.manager, tab, q, NOW))).not.toMatch(/omar|factory job|Bolt/);
      }
    }
    expect((await buildTables(db, who.finance, 'expenses', Q, NOW))[0].rows).toHaveLength(1);
    const names = (t: Awaited<ReturnType<typeof buildTables>>) => t[0].columns.map((c) => c.name);
    expect(names(await buildTables(db, who.finance, 'overview', Q, NOW))).toContain('Advance ₹');
    expect(names(await buildTables(db, who.admin, 'overview', Q, NOW))).toContain('Advance ₹');
    expect(names(await buildTables(db, who.manager, 'overview', Q, NOW))).not.toContain('Advance ₹');
  });
  it('adds up the overview, and sets people with nothing in the dates apart', async () => {
    await submitReport(db, who.zeba, { slot: 'morning', text: 'Plan', location: office }, ist('09:00'), async () => 'Office');
    await saveExpense(db, who.zeba, null, { details: 'Tea', amountPaise: 2500, category: 'office', type: 'food', clients: NO_CLIENTS }, NOW);
    await setTaskStatus(db, who.zeba, await give('ceo', to('zeba')), 'completed', NOW);
    const { totals, rows } = overview(await loadReport(db, who.admin, Q, NOW));
    expect(rows.find((r) => r.name === 'zeba')).toMatchObject({ idle: false, onTime: 1, done: 1, tasks: 1, spent: 2500, noBill: 1 });
    expect(rows.filter((r) => r.idle).map((r) => r.name)).toEqual(['admin', 'ceo']);
    expect(totals).toMatchObject({ onTime: 1, done: 1, tasks: 1, spent: 2500 });
  });
  it('names the active manager as Head of Department', async () => {
    expect(headNames(await departmentHeads(db), sales)).toBe('manager');
    expect(headNames(await departmentHeads(db), who.omar.departmentId)).toBe('');
    expect(headNames(await departmentHeads(db), null)).toBe('');
    await db.update(staff).set({ active: false }).where(eq(staff.id, who.manager.id));
    expect(headNames(await departmentHeads(db), sales)).toBe('');
  });
  it('shows messages only to people who may read them', async () => {
    const id = await give('ceo', to('zeba'));
    await addNote(db, who.zeba, id, { text: 'open note', visibleTo: null }, NOW);
    await addNote(db, who.zeba, id, { text: 'secret note', visibleTo: [who.ceo.id] }, NOW);
    const read = async (v: string, q = Q) => (await buildTables(db, who[v], 'communication', q, NOW))[0].rows.map((r) => r.cells[4]).sort();
    expect(await read('ceo')).toEqual(['open note', 'secret note']);
    expect(await read('finance')).toEqual(['open note']);
    expect(await read('admin')).toEqual(['open note']);
    expect(await read('manager')).toEqual(['open note']);
    expect(await read('ceo', { from: '2026-12-29', to: '2026-12-29' })).toEqual([]);
  });
  it('makes an Excel file', async () => {
    const file = await toExcel(await buildTables(db, who.ceo, 'expenses', Q, NOW), 'Today');
    expect(file.subarray(0, 2).toString()).toBe('PK');
  });
  it('reads the filter', () => {
    expect(readFilter({ range: 'last_month' }, '2027-01-05')).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    expect(readFilter({ range: 'custom', from: '2020-01-01', to: '2099-01-01' }, DAY)).toMatchObject({ from: '2026-09-30', to: DAY, cut: true });
    expect(readFilter({ range: 'week' }, DAY)).toMatchObject({ from: '2026-12-28', to: DAY });
    expect(readFilter({ range: 'week' }, '2027-01-03')).toMatchObject({ from: '2026-12-28' });
    expect(readFilter({ range: 'toString', tab: 'x' }, DAY)).toMatchObject({ preset: 'month', tab: 'overview' });
  });
  it('lets only the top change the times, in order', async () => {
    const t = { attendanceCutoff: 570, morningDeadline: 780, afternoonDeadline: 1080, closingDeadline: 1320, lateGrace: 10 };
    expect((await saveSettings(db, who.finance, t)).ok).toBe(false);
    expect((await saveSettings(db, who.ceo, { ...t, closingDeadline: 1000 })).ok).toBe(false);
    expect((await saveSettings(db, who.ceo, t)).ok).toBe(true);
  });
});
