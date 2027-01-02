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
import { accounts, readMonths } from '../src/server/accounts.ts';
import { spending } from '../src/server/spending.ts';
import { loadDays, saveSettings, submitReport } from '../src/server/reports.ts';
import { departmentHeads, headNames } from '../src/server/people.ts';
import { buildTables, loadReport, overview, REPORT_TABS } from '../src/server/summary.ts';
import { deletePerson } from '../src/server/people.ts';
import { deleteRecord, RECORDS } from '../src/server/delete.ts';
import { completedForMe, markCompletedSeen, markUpdatesSeen, taskUpdates } from '../src/server/updates.ts';
import { addNote, createTask, deleteTask, listTasks, searchTasks, setTaskStatus, type TaskInput, type TaskTab, workloads } from '../src/server/tasks.ts';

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
  it('the overview counts what each person has to do, with titles only of tasks the viewer may see', async () => {
    await give('ceo', to('omar'), { title: 'Secret', dueDay: DAY });
    const shared = await give('zeba', to('omar'), { title: 'Shared', targets: [to('omar'), to('zeba')] });
    await setTaskStatus(db, who.zeba, shared, 'completed', NOW);
    const later = ist('11:00', '2026-12-31');
    const of = async (v: string, name: string, now = NOW) => (await workloads(db, who[v], now)).find((w) => w.id === who[name].id)!;
    expect(await of('ceo', 'omar')).toMatchObject({ open: 2, overdue: 0, completedToday: 0, tasks: [{ title: 'Secret' }, { title: 'Shared' }] });
    expect(await of('zeba', 'omar')).toMatchObject({ open: 2, hidden: 1, tasks: [{ title: 'Shared', status: 'pending', completedBy: ['zeba'] }] });
    expect(JSON.stringify(await workloads(db, who.zeba, NOW))).not.toContain('Secret');
    expect(await of('zeba', 'zeba')).toMatchObject({ open: 0, completedToday: 1, tasks: [{ title: 'Shared', status: 'completed', completedBy: ['zeba'] }] });
    expect(await of('ceo', 'omar', later)).toMatchObject({ open: 2, overdue: 1 });
    expect(await of('zeba', 'zeba', later)).toMatchObject({ open: 0, completedToday: 0, tasks: [] });
  });
  it('reaches a person, a department, or everyone', async () => {
    await give('zeba', to('omar'), { title: 'person' });
    await give('ceo', { kind: 'department', id: sales }, { title: 'dept' });
    await give('manager', { kind: 'everyone' }, { title: 'all' });
    expect((await titles('zeba')).sort()).toEqual(['all', 'dept']);
    expect((await titles('omar')).sort()).toEqual(['all', 'person']);
    expect(await titles('zeba', 'given')).toEqual(['person']);
    await db.update(staff).set({ role: 'coo' }).where(eq(staff.id, who.finance.id));
    await give('finance', to('zeba'), { title: 'from coo' });
    expect(await titles('zeba')).toContain('from coo');
    expect(await titles('zeba', 'top')).toEqual(['dept']); // the CEO only, not the COO
  });
  it('goes to several people and departments at once, whoever assigns it', async () => {
    const both = [to('omar'), { kind: 'department' as const, id: sales }];
    for (const v of ['manager', 'zeba']) expect(await createTask(db, who[v], { title: 'many', priority: 'low', targets: both }, NOW)).toMatchObject({ ok: true });
    expect(await titles('omar')).toEqual(['many', 'many']);
    await db.delete(tables.tasks);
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
  it('keeps a status for each person, and is completed when all have completed it', async () => {
    const id = await give('ceo', to('zeba'), { targets: [to('zeba'), to('omar')] });
    const later = ist('11:00', '2026-12-31');
    const own = async (v: string, now = NOW) => (await listTasks(db, who[v], 'mine', now)).map((t) => t.status);
    const whole = async () => (await listTasks(db, who.ceo, 'given', NOW)).map((t) => [t.status, ...t.people.map((p) => `${p.name} ${p.status}`)])[0];
    expect((await setTaskStatus(db, who.zeba, id, 'completed', NOW)).ok).toBe(true);
    expect([await own('zeba'), await own('omar')]).toEqual([['completed'], ['pending']]);
    expect(await whole()).toEqual(['in_progress', 'omar pending', 'zeba completed']);
    expect([await own('zeba', later), await own('omar', later)]).toEqual([[], ['pending']]); // done for zeba, still open for omar
    const done = async () => Object.fromEntries(overview(await loadReport(db, who.ceo, Q, NOW)).rows.filter((r) => r.tasks).map((r) => [r.name, r.done]));
    expect(await done()).toEqual({ omar: 0, zeba: 1 });
    expect(overview(await loadReport(db, who.ceo, Q, NOW)).totals).toMatchObject({ done: 0, tasks: 1 });
    expect(overview(await loadReport(db, who.zeba, { ...Q, staffId: who.zeba.id }, NOW)).totals).toMatchObject({ done: 1, tasks: 1 });
    expect((await setTaskStatus(db, who.zeba, id, 'pending', NOW, true)).ok).toBe(false); // not for the others
    await setTaskStatus(db, who.omar, id, 'completed', NOW);
    expect(await whole()).toEqual(['completed', 'omar completed', 'zeba completed']);
    expect(await listTasks(db, who.ceo, 'given', later)).toEqual([]);
    await setTaskStatus(db, who.omar, id, 'blocked', later); // reopened
    expect([await own('zeba', later), await own('omar', later)]).toEqual([[], ['blocked']]);
    expect((await setTaskStatus(db, who.ceo, id, 'completed', NOW, true)).ok).toBe(true);
    expect(await whole()).toEqual(['completed', 'omar completed', 'zeba completed']);
  });
  it('does not wait for people who joined later or were switched off', async () => {
    await give('zeba', { kind: 'department', id: sales });
    const [t] = await listTasks(db, who.zeba, 'mine', NOW);
    await setTaskStatus(db, who.zeba, t.id, 'completed', NOW);
    await db.update(staff).set({ active: false }).where(eq(staff.id, who.manager.id));
    await db.insert(staff).values({ name: 'new', phone: '9111111111', role: 'staff', departmentId: sales, pinHash: 'x:y', createdAt: ist('12:00') });
    expect((await listTasks(db, who.zeba, 'given', NOW))[0].status).toBe('completed');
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
  it('takes voice notes only from the CEO, and refuses past dates', async () => {
    const data = new Uint8Array([1]);
    const coo = { ...who.admin, role: 'coo' as const };
    for (const v of [coo, who.admin, who.finance, who.manager, who.zeba]) {
      for (const f of [{ name: 'Voice note.webm', mime: 'audio/webm' }, { name: 'song.MP3', mime: '' }]) expect(await saveFile(db, v, { ...f, data }, NOW)).toMatchObject({ ok: false, error: 'Only the CEO can send a voice note.' });
      expect(await createTask(db, v, { title: 'x', priority: 'low', targets: [to('omar')], voiceId: crypto.randomUUID() }, NOW)).toMatchObject({ ok: false, error: 'Only the CEO can add a voice note.' });
    }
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
  it('are seen by the person, the CEO, Admin and Finance, and by nobody else', async () => {
    const billId = await upload('zeba');
    expect((await saveExpense(db, who.zeba, null, { ...lunch, billId }, NOW)).ok).toBe(true);
    expect(await Promise.all(['zeba', 'finance', 'ceo', 'admin', 'manager', 'omar'].map(seen))).toEqual([1, 1, 1, 1, 0, 0]);
    const coo = { ...who.manager, role: 'coo' as const };
    for (const v of [coo, who.manager, who.omar]) {
      expect(await listExpenses(db, v, { ...Q, staffId: who.zeba.id })).toEqual([]);
      expect(await readFile(db, v, billId)).toBeNull();
      expect(await buildTables(db, v, 'expenses', Q, NOW)).toEqual([]);
      for (const tab of ['overview', 'reports', 'clients'] as const) expect(JSON.stringify(await buildTables(db, v, tab, Q, NOW))).not.toContain('₹');
    }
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
    expect((await forClient('Dubai Hotel', '+971 50 123 4567')).ok).toBe(true);
    expect(await forClient('Dubai Hotel 2', '+971 0501234567')).toMatchObject({ ok: false, error: expect.stringContaining('already saved for Dubai Hotel') });
    expect(await listClients(db)).toHaveLength(2);
  });
  it('advances are decided once, never by yourself, and hidden from managers and the COO; Admin only sees them', async () => {
    await requestAdvance(db, who.zeba, { kind: 'salary', amountPaise: 100, reason: 'Rent' }, NOW);
    await requestAdvance(db, who.finance, { kind: 'visit', amountPaise: 100, reason: 'Trip' }, NOW);
    expect((await advancesToDecide(db, who.finance)).map((a) => a.staff)).toEqual(['zeba']);
    const [own] = (await listAdvances(db, who.finance, Q)).filter((a) => a.staff === 'finance');
    const [zeba] = await listAdvances(db, who.zeba, Q);
    const coo = { ...who.manager, role: 'coo' as const };
    expect([await listAdvances(db, coo, Q), await advancesToDecide(db, coo)]).toEqual([[], []]);
    expect((await decideAdvance(db, coo, zeba.id, true, NOW)).ok).toBe(false);
    for (const v of ['manager', 'admin']) {
      expect(await listAdvances(db, who[v], Q)).toHaveLength(v === 'admin' ? 2 : 0);
      expect(await advancesToDecide(db, who[v])).toEqual([]);
      expect((await decideAdvance(db, who[v], zeba.id, true, NOW)).ok).toBe(false);
    }
    expect((await decideAdvance(db, who.finance, own.id, true, NOW)).ok).toBe(false);
    expect((await decideAdvance(db, who.finance, zeba.id, true, NOW)).ok).toBe(true);
    expect((await decideAdvance(db, who.ceo, zeba.id, false, NOW)).ok).toBe(false);
  });
  it('the dashboard counts the expenses and advances of the chosen days', async () => {
    const spend = (name: string, more: object, now = NOW) => saveExpense(db, who[name], null, { ...lunch, ...more }, now);
    await spend('zeba', { amountPaise: 30000, billId: await upload('zeba') });
    await spend('zeba', { amountPaise: 10000, type: 'fuel', category: 'client', clients: { ids: [], newName: 'Acme', newPhone: '9123456780' } });
    await spend('omar', { amountPaise: 20000 }, ist('11:00', '2026-12-28'));
    await spend('omar', { amountPaise: 99900 }, ist('11:00', '2026-12-01'));
    await requestAdvance(db, who.zeba, { kind: 'salary', amountPaise: 5000, reason: 'a' }, NOW);
    await requestAdvance(db, who.zeba, { kind: 'visit', amountPaise: 7000, reason: 'b' }, NOW);
    const [one] = (await listAdvances(db, who.ceo, Q)).filter((a) => a.reason === 'a');
    await decideAdvance(db, who.ceo, one.id, true, NOW);
    const q = { from: '2026-12-28', to: DAY };
    const d = spending(await listExpenses(db, who.admin, q), await listAdvances(db, who.admin, q), q.from, q.to);
    expect(d).toMatchObject({ total: 60000, count: 3, noBill: 2, noBillPaise: 30000, approved: 5000, waiting: 1, waitingPaise: 7000 });
    expect(d.advances.approved).toMatchObject([{ staff: 'zeba', reason: 'a', decidedByName: 'ceo', phone: expect.any(String) }]);
    expect(d.advances.pending).toMatchObject([{ staff: 'zeba', reason: 'b', decidedByName: null }]);
    expect(d.advances.rejected).toEqual([]);
    expect(d.days.map((x) => [x.day, x.paise, x.count])).toEqual([['2026-12-28', 20000, 1], ['2026-12-29', 0, 0], ['2026-12-30', 40000, 2]]);
    expect(d.staff.map((x) => [x.name, x.paise])).toEqual([['zeba', 40000], ['omar', 20000]]);
    expect(d.types.map((x) => [x.name, x.paise])).toEqual([['Food', 50000], ['Travel', 10000]]);
    expect(d.categories.map((x) => x.name)).toEqual(['Office related', 'Client related']);
    expect(d.clients.map((x) => [x.name, x.paise])).toEqual([['Acme', 10000]]);
  });
  it('the accounts set approved advances against expenses, for each person and month', async () => {
    const spend = (name: string, more: object, now = NOW) => saveExpense(db, who[name], null, { ...lunch, ...more }, now);
    await spend('zeba', { amountPaise: 30000, billId: await upload('zeba') });
    await spend('omar', { amountPaise: 20000 });
    await spend('omar', { amountPaise: 99900 }, ist('11:00', '2026-11-30'));
    for (const [kind, amountPaise, reason] of [['salary', 50000, 'yes'], ['visit', 7000, 'yes too'], ['visit', 1000, 'waiting'], ['visit', 900, 'no']] as const) await requestAdvance(db, who.zeba, { kind, amountPaise, reason }, NOW);
    for (const a of await listAdvances(db, who.ceo, Q)) if (a.reason !== 'waiting') await decideAdvance(db, who.ceo, a.id, a.reason !== 'no', NOW);
    const d = await accounts(db, who.finance, Q, readMonths({}, DAY).list);
    expect(d).toMatchObject({ advance: 57000, salary: 50000, other: 7000, spent: 50000, count: 2, balance: 7000, noBill: 1, noBillPaise: 20000 });
    expect(d.people.map((p) => [p.name, p.department, p.advance, p.spent, p.noBill, p.balance])).toEqual([['omar', 'Factory', 0, 20000, 1, -20000], ['zeba', 'Sales', 57000, 30000, 0, 27000]]);
    expect(d.months.map((m) => [m.month, m.advance, m.spent])).toEqual([['2026-07', 0, 0], ['2026-08', 0, 0], ['2026-09', 0, 0], ['2026-10', 0, 0], ['2026-11', 0, 99900], ['2026-12', 57000, 50000]]);
    expect(d.departments.map((x) => [x.name, x.paise])).toEqual([['Sales', 30000], ['Factory', 20000]]);
    expect(d.entries.map((e) => e.paise).sort()).toEqual([20000, 30000, 50000, 7000]);
    const chosen = (q: object, day = DAY) => readMonths({ ...q }, day).list;
    expect((await accounts(db, who.ceo, Q, chosen({ months: 'custom', mfrom: '2026-11', mto: '2026-11' }))).months).toEqual([{ month: '2026-11', advance: 0, spent: 99900 }]);
    expect(chosen({}, '2027-02-10')).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
    expect([chosen({ months: '3' }), chosen({ months: 'custom', mfrom: '2026-12', mto: '2026-11' })]).toEqual([['2026-10', '2026-11', '2026-12'], ['2026-11', '2026-12']]);
    expect([chosen({ months: '12' }).length, chosen({ months: 'x' }).length, chosen({ months: 'custom', mfrom: 'x', mto: '1999-01' }).length]).toEqual([12, 6, 6]);
  });
  it('reads and shows amounts', () => {
    expect(['1,250.50', '₹ 5', '0', '-4', '1.234', 'abc', ''].map(parseAmount)).toEqual([125050, 500, null, null, null, null, null]);
    expect(formatMoney(12345678)).toBe('₹1,23,456.78');
  });
});

it('searching tasks also finds old completed ones, never those of others', async () => {
  const old = ist('11:00', '2026-12-10');
  const id = await give('ceo', to('zeba'), { title: 'Paint the gate' }, old);
  await setTaskStatus(db, who.zeba, id, 'completed', old);
  await addNote(db, who.zeba, id, { text: 'blue colour', visibleTo: [who.ceo.id] }, old);
  await give('manager', to('omar'), { title: 'Paint the wall' });
  const find = async (v: string, tab: TaskTab, text: string) => (await searchTasks(db, who[v], tab, text, NOW)).map((t) => t.title);
  expect(await titles('zeba')).toEqual([]);
  expect(await Promise.all([find('zeba', 'mine', 'PAINT'), find('zeba', 'top', 'gate completed'), find('zeba', 'mine', 'wall')])).toEqual([['Paint the gate'], ['Paint the gate'], []]);
  const on = async (v: string, tab: TaskTab, from: string, to: string) => (await searchTasks(db, who[v], tab, '', NOW, { from, to })).map((t) => t.title);
  expect(await Promise.all([on('zeba', 'mine', '2026-12-10', '2026-12-10'), on('zeba', 'mine', '2026-12-11', DAY), on('ceo', 'given', '2026-12-01', DAY), on('manager', 'given', DAY, DAY), on('manager', 'given', '2026-12-01', '2026-12-29')]))
    .toEqual([['Paint the gate'], [], ['Paint the gate'], ['Paint the wall'], []]);
  expect(await Promise.all([find('ceo', 'given', 'blue'), find('omar', 'mine', 'blue'), find('manager', 'given', 'paint')])).toEqual([['Paint the gate'], [], ['Paint the wall']]);
});

describe('task updates', () => {
  const seen = async (v: string, now = NOW) => (await taskUpdates(db, who[v], now))?.map((u) => [u.who, u.task, u.status, u.forAll, u.isNew]);
  it('tell only the CEO and Admin who changed a status, until marked as read', async () => {
    const id = await give('manager', to('zeba'), { title: 'Door', targets: [to('zeba'), to('omar')] });
    await setTaskStatus(db, who.zeba, id, 'in_progress', ist('11:01'));
    await setTaskStatus(db, who.zeba, id, 'in_progress', ist('11:02')); // not a change
    await setTaskStatus(db, who.zeba, id, 'completed', ist('11:03'));
    const late = ist('12:00');
    const both = [['zeba', 'Door', 'completed', false, true], ['zeba', 'Door', 'in_progress', false, true]];
    expect([await seen('ceo', late), await seen('admin', late)]).toEqual([both, both]);
    for (const v of ['finance', 'manager', 'zeba']) expect(await seen(v, late)).toBeUndefined();
    expect(await taskUpdates(db, { ...who.ceo, role: 'coo' }, late)).toBeNull();

    await setTaskStatus(db, who.manager, id, 'completed', ist('11:05'), true); // arrives while the list is being read
    await markUpdatesSeen(db, who.ceo, ist('11:03'), late);
    expect((await seen('ceo', late))!.map((u) => [u[0], u[3], u[4]])).toEqual([['manager', true, true], ['zeba', false, false], ['zeba', false, false]]);
    expect((await seen('admin', late))!.every((u) => u[4])).toBe(true);

    await setTaskStatus(db, who.ceo, id, 'blocked', ist('11:06'), true);
    expect(await seen('ceo', late)).toHaveLength(3); // not your own
    expect(await seen('admin', late)).toHaveLength(4);
    expect(await seen('admin', ist('12:00', '2027-01-10'))).toEqual([]);
    await deleteTask(db, who.ceo, id);
    expect(await seen('admin', late)).toEqual([]);
  });
});

it('the one who gave a task and the CEO are told when others complete it, until closed', async () => {
  const id = await give('manager', to('zeba'), { title: 'Door', targets: [to('zeba'), to('omar')] });
  const late = ist('12:00');
  const told = async (v: string) => (await completedForMe(db, who[v], late)).map((c) => [c.who, c.task]);
  await setTaskStatus(db, who.zeba, id, 'in_progress', ist('11:01'));
  expect(await told('manager')).toEqual([]);
  await setTaskStatus(db, who.zeba, id, 'completed', ist('11:02'));
  expect(await told('manager')).toEqual([['zeba', 'Door']]);
  for (const v of ['admin', 'zeba', 'omar']) expect(await told(v)).toEqual([]);
  expect((await completedForMe(db, who.ceo, late)).map((c) => [c.who, c.task, c.by])).toEqual([['zeba', 'Door', 'manager']]);
  expect((await completedForMe(db, who.manager, late))[0].by).toBeNull();
  await setTaskStatus(db, who.zeba, id, 'in_progress', ist('11:03')); // not done after all
  expect(await told('manager')).toEqual([]);
  await setTaskStatus(db, who.zeba, id, 'completed', ist('11:04'));
  await setTaskStatus(db, who.omar, id, 'completed', ist('11:05'));
  expect(await told('manager')).toEqual([['omar', 'Door'], ['zeba', 'Door']]);
  await markCompletedSeen(db, who.manager, ist('11:04'), late);
  expect(await told('manager')).toEqual([['omar', 'Door']]);
  await markCompletedSeen(db, who.manager, ist('11:05'), late);
  expect(await told('manager')).toEqual([]);
  expect(await told('ceo')).toEqual([['omar', 'Door'], ['zeba', 'Door']]); // closing it is only for oneself
  const mine = await give('manager', to('manager'), { title: 'Own' });
  await setTaskStatus(db, who.manager, mine, 'completed', ist('11:06'));
  expect(await told('manager')).toEqual([]);
});

describe('deleting', () => {
  const office = { lat: 10.976, lng: 76.2254 };
  const report = async (name: string, slot: 'morning' | 'afternoon', at: string, more = {}) => {
    const r = await submitReport(db, who[name], { slot, text: 'Work', location: office, ...more }, ist(at), async () => 'Office');
    if (!r.ok) throw new Error('not sent');
  };
  /** One of everything, sent by zeba. */
  const fill = async () => {
    const [photo, bill, doc, noteFile] = [await upload('zeba'), await upload('zeba'), await upload('zeba'), await upload('zeba')];
    await report('zeba', 'morning', '09:00', { photoIds: [photo], clients: { ids: [], newName: 'Acme', newPhone: '9123456780' } });
    await report('zeba', 'afternoon', '12:00');
    const [client] = await listClients(db);
    await saveExpense(db, who.zeba, null, { details: 'Cab', amountPaise: 100, category: 'client', type: 'food', clients: { ids: [client.id], newName: '' }, billId: bill }, NOW);
    await requestAdvance(db, who.zeba, { kind: 'salary', amountPaise: 100, reason: 'Rent' }, NOW);
    const task = await give('zeba', to('omar'), { title: 'From zeba', fileIds: [doc], clients: { ids: [client.id], newName: '' } });
    await addNote(db, who.zeba, task, { text: 'hello', visibleTo: null, fileIds: [noteFile] }, NOW);
    const [reports, [expense], [advance], [note]] = [
      await db.select().from(tables.dailyReports), await db.select().from(tables.expenses), await db.select().from(tables.advances), await db.select().from(tables.taskNotes)];
    return { ids: { report: reports.find((r) => r.slot === 'morning')!.id, task, note: note.id, expense: expense.id, advance: advance.id, client: client.id }, files: { photo, bill, doc, noteFile } };
  };

  it('of every kind is only for the CEO, and takes the files along', async () => {
    const { ids, files } = await fill();
    for (const v of [who.admin, { ...who.ceo, role: 'coo' as const }, who.finance, who.manager, who.zeba]) {
      for (const kind of RECORDS) expect((await deleteRecord(db, v, kind, ids[kind], NOW)).ok).toBe(false);
    }
    expect(await db.select().from(tables.files)).toHaveLength(4);

    expect(await deleteRecord(db, who.ceo, 'client', ids.client, NOW)).toEqual({ ok: true });
    expect(await listClients(db)).toEqual([]);
    expect((await db.select().from(tables.expenses))[0].clientId).toBeNull();
    expect((await db.select().from(tables.tasks))[0].clientIds).toEqual([]);
    expect((await db.select().from(tables.dailyReports)).flatMap((r) => r.clientIds)).toEqual([]);

    const nextMonth = ist('10:00', '2027-01-30');
    for (const kind of ['note', 'task', 'expense', 'advance', 'report'] as const) expect(await deleteRecord(db, who.ceo, kind, ids[kind], nextMonth)).toEqual({ ok: true });
    for (const t of [tables.taskNotes, tables.tasks, tables.expenses, tables.advances, tables.files]) expect(await db.select().from(t)).toEqual([]);
    expect(await Promise.all(Object.values(files).map((f) => db.files.get(f)))).toEqual([null, null, null, null]);
    expect((await db.select().from(tables.dailyReports)).map((r) => r.slot)).toEqual(['afternoon']);
    expect((await db.select().from(tables.attendance))[0]).toMatchObject({ status: 'absent' }); // the morning report is gone
  });
  it('Admin does not delete own tasks and expenses, others still do', async () => {
    for (const [name, ok] of [['admin', false], ['zeba', true]] as const) {
      const id = await give(name, to('omar'));
      expect((await listTasks(db, who[name], 'given', NOW))[0].mayDelete).toBe(ok);
      expect((await deleteTask(db, who[name], id)).ok).toBe(ok);
      await saveExpense(db, who[name], null, { details: 'Tea', amountPaise: 100, category: 'office', type: 'food', clients: NO_CLIENTS }, NOW);
      const [e] = await listExpenses(db, who[name], { ...Q, staffId: who[name].id });
      expect((await deleteExpense(db, who[name], e.id, NOW)).ok).toBe(ok);
    }
  });
  it('of an account with records works only for the CEO, and leaves the work of others', async () => {
    await fill();
    await give('ceo', to('zeba'), { title: 'Only zeba' });
    const both = await give('ceo', to('zeba'), { title: 'Both', targets: [to('zeba'), to('omar')] });
    await setTaskStatus(db, who.zeba, both, 'completed', NOW);
    await addNote(db, who.omar, both, { text: 'omar', visibleTo: [who.zeba.id] }, NOW);
    await report('omar', 'morning', '09:00');
    expect((await deletePerson(db, who.admin, who.zeba.id)).ok).toBe(false);
    expect(await deletePerson(db, who.ceo, who.zeba.id)).toEqual({ ok: true });

    expect((await db.select().from(staff)).some((p) => p.id === who.zeba.id)).toBe(false);
    expect((await db.select().from(tables.tasks)).map((t) => [t.title, t.assigneeIds])).toEqual([['Both', [who.omar.id]]]);
    expect((await db.select().from(tables.taskNotes)).map((n) => [n.text, n.visibleTo])).toEqual([['omar', []]]);
    expect((await db.select().from(tables.dailyReports)).map((r) => r.staffId)).toEqual([who.omar.id]);
    for (const t of [tables.expenses, tables.advances, tables.files, tables.taskProgress]) expect(await db.select().from(t)).toEqual([]);
    expect((await deletePerson(db, who.ceo, who.ceo.id)).ok).toBe(false);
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
    await db.insert(tables.clients).values({ name: 'Zenith', phone: '9123456799' });
    expect((await buildTables(db, who.ceo, 'clients', Q, NOW))[0].rows.map((r) => r.cells)).toEqual([['Acme', 1, '0 of 0', 0], ['Zenith', 0, '0 of 0', 0]]); // without work too
  });
  it('shows the note in a report only to its writer, the CEO and Admin', async () => {
    const send = (note?: string) => submitReport(db, who.zeba, { slot: 'morning', text: 'Plan', note, location: office }, ist('09:00'), async () => 'Office');
    const noteFor = async (name: string) => (await loadDays(db, who[name], { ...Q, staffId: who.zeba.id }, NOW)).at(-1)?.reports[0].note;
    await send(' Need a word about the site ');
    for (const name of ['zeba', 'ceo', 'admin']) expect(await noteFor(name)).toBe('Need a word about the site');
    for (const v of [{ ...who.finance, role: 'coo' as const }, who.finance, who.manager]) {
      const seen = JSON.stringify(await loadDays(db, v, Q, NOW));
      expect(seen).toContain('"text":"Plan"');
      expect(seen).not.toContain('Need a word');
    }
    await send();
    expect(await noteFor('ceo')).toBe('Need a word about the site');
    await send('');
    expect(await noteFor('ceo')).toBe('');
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
    const t = { attendanceCutoff: 630, morningCloses: 780, afternoonDeadline: 1080, closingDeadline: 1080, closingCloses: 1320, lateGrace: 10 };
    expect((await saveSettings(db, who.finance, t)).ok).toBe(false);
    expect((await saveSettings(db, who.ceo, { ...t, closingDeadline: 1000 })).ok).toBe(false);
    expect((await saveSettings(db, who.ceo, { ...t, closingCloses: 1085 })).ok).toBe(false);
    expect((await saveSettings(db, who.ceo, { ...t, morningCloses: 600 })).ok).toBe(false);
    expect((await saveSettings(db, who.ceo, t)).ok).toBe(true);
  });
});
