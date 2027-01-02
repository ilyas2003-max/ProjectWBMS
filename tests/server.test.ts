import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.ts';
import { openLocal } from '../src/db/local.ts';
import * as tables from '../src/db/schema.ts';
import { departments, settings, staff } from '../src/db/schema.ts';
import { hashPin } from '../src/lib/pin.ts';
import type { Role, Viewer } from '../src/lib/roles.ts';
import type { Slot } from '../src/lib/rules.ts';
import { deviceName } from '../src/lib/device.ts';
import { loadLogins, markOnline, onlineNow } from '../src/server/activity.ts';
import { login, logout, viewerFor } from '../src/server/login.ts';
import { addDepartment, byDepartment, changeOwnPin, deleteDepartment, deletePerson, listDepartments, listPeople, resetCeoPin, savePerson } from '../src/server/people.ts';
import { addComment, loadComments, loadDays, mayOpen, submitReport, verifyAttendance } from '../src/server/reports.ts';

const DAY = '2026-12-30';
const ist = (hm: string, day = DAY) => new Date(`${day}T${hm}+05:30`);
const OFFICE = { lat: 10.976, lng: 76.2254 };
const CALICUT = { lat: 11.2588, lng: 75.7804 };
const place = async (p: { lat: number }) => (p.lat === OFFICE.lat ? 'Office' : 'Calicut');

let conn: ReturnType<typeof openLocal>;
let db: Db;
let pinHash: string;
const people: Record<string, Viewer> = {};

const clear = async () => {
  const { loginEvents, sessions, attendanceComments, attendance, dailyReports, files, taskNotes, tasks, expenses, advances, clients, staff, departments, settings } = tables;
  for (const t of [loginEvents, sessions, attendanceComments, attendance, dailyReports, files, taskNotes, tasks, expenses, advances, clients, staff, departments, settings]) await db.delete(t);
};
beforeAll(async () => {
  conn = openLocal(null);
  db = conn.db;
  await conn.migrate();
  pinHash = await hashPin('1234');
});
afterAll(() => conn.close());

beforeEach(async () => {
  await clear();
  await db.insert(settings).values({ goLive: '2026-12-01' });
  const [sales, ops] = await db.insert(departments).values([{ name: 'Sales' }, { name: 'Operations' }]).returning();
  const add = async (key: string, role: Role, departmentId: string | null, n: number) => {
    const [p] = await db.insert(staff).values({
      name: key, phone: `900000000${n}`, role, departmentId, pinHash, createdAt: ist('00:00', '2026-12-01'),
    }).returning();
    people[key] = { id: p.id, name: p.name, role: p.role, departmentId: p.departmentId };
  };
  await add('ceo', 'ceo', null, 1);
  await add('finance', 'finance', null, 2);
  await add('manager', 'manager', sales.id, 3);
  await add('zeba', 'staff', sales.id, 4);
  await add('omar', 'staff', ops.id, 5);
  await add('admin', 'admin', null, 6);
});

const send = (who: string, slot: Slot, hm: string, o: { at?: typeof OFFICE | null; reason?: string; day?: string; text?: string } = {}) =>
  submitReport(db, people[who], {
    slot, text: o.text ?? 'Work done', reason: o.reason, location: o.at === null ? undefined : (o.at ?? OFFICE),
  }, ist(hm, o.day), place);
const dayOf = async (viewer: string, who: string, hm = '23:00') =>
  (await loadDays(db, people[viewer], { from: DAY, to: DAY, staffId: people[who].id }, ist(hm)))[0];

describe('login', () => {
  it('signs in, reads the session, and signs out', async () => {
    const r = await login(db, '+91 90000 00004', '1234', ist('09:00'));
    if (!r.ok) throw new Error(r.error);
    expect((await viewerFor(db, r.token, ist('09:01')))?.name).toBe('zeba');
    expect(await viewerFor(db, r.token, ist('09:00', '2027-01-30'))).toBeNull();
    await logout(db, r.token, ist('09:01'));
    expect(await viewerFor(db, r.token, ist('09:01'))).toBeNull();
  });
  it('locks after 5 wrong tries, even for the right PIN, then longer', async () => {
    for (let i = 0; i < 5; i++) expect((await login(db, '9000000004', '0000', ist('09:00'))).ok).toBe(false);
    expect(await login(db, '9000000004', '1234', ist('09:14'))).toMatchObject({ ok: false, error: expect.stringContaining('Too many') });
    expect((await login(db, '9000000004', '0000', ist('09:16'))).ok).toBe(false);
    expect((await login(db, '9000000004', '1234', ist('09:40'))).ok).toBe(false);
    expect((await login(db, '9000000004', '1234', ist('09:47'))).ok).toBe(true);
    const [p] = await db.select().from(staff).where(eq(staff.id, people.zeba.id));
    expect([p.failedAttempts, p.lockedUntil]).toEqual([0, null]);
  });
  it('counts guesses sent at the same time', async () => {
    const tries = await Promise.all(Array.from({ length: 12 }, () => login(db, '9000000004', '0000', ist('09:00'))));
    expect(tries.filter((t) => !t.ok && t.error.includes('Too many'))).toHaveLength(7);
  });
  it('records logins, logouts and wrong PINs, for Admin and CEO only', async () => {
    const r = await login(db, '9000000004', '1234', ist('09:00'), 'Chrome on Android');
    if (!r.ok) throw new Error(r.error);
    await logout(db, r.token, ist('09:30'));
    await logout(db, r.token, ist('09:31')); // already signed out: nothing more to record
    for (let i = 0; i < 7; i++) await login(db, '9000000005', '0000', ist(`10:0${i}`));
    await login(db, '9999999999', '0000', ist('10:10')); // no such account
    const day = { from: DAY, to: DAY };
    const { people: list, events } = await loadLogins(db, people.admin, day);
    expect(events.map((e) => `${e.name} ${e.kind}`)).toEqual(['omar locked', ...Array(4).fill('omar wrong_pin'), 'zeba logout', 'zeba login']);
    expect(events.at(-1)).toMatchObject({ device: 'Chrome on Android', at: ist('09:00') });
    expect(list.find((p) => p.name === 'zeba')?.lastLogin).toEqual(ist('09:00'));
    expect(list.find((p) => p.name === 'omar')?.lastLogin).toBeNull();
    expect((await loadLogins(db, people.ceo, { ...day, staffId: people.zeba.id })).events).toHaveLength(2);
    expect((await loadLogins(db, people.ceo, { from: '2026-12-29', to: '2026-12-29' })).events).toEqual([]);
    const coo: Viewer = { ...people.ceo, role: 'coo' };
    for (const v of [coo, people.finance, people.manager, people.zeba]) expect(await loadLogins(db, v, day)).toEqual({ people: [], events: [] });
  });
  it('shows who is online, until they log out or close the app', async () => {
    const r = await login(db, '9000000004', '1234', ist('09:00'));
    if (!r.ok) throw new Error(r.error);
    const online = async (hm: string, v = people.admin) => [...await onlineNow(db, v, ist(hm)) ?? ['hidden']];
    await markOnline(db, people.zeba.id, ist('09:00'));
    await markOnline(db, people.omar.id, ist('09:00'));
    expect((await online('09:02')).sort()).toEqual([people.zeba.id, people.omar.id].sort());
    await logout(db, r.token, ist('09:02'));
    expect(await online('09:02')).toEqual([people.omar.id]);
    expect(await online('09:03')).toEqual([]);
    for (const v of [people.finance, people.manager, people.zeba]) expect(await online('09:02', v)).toEqual(['hidden']);
  });
  it('names the device', () => {
    const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';
    expect(deviceName(`Mozilla/5.0 (Linux; Android 15) ${chrome}`)).toBe('Chrome on Android');
    expect(deviceName(`Mozilla/5.0 (Windows NT 10.0) ${chrome} Edg/140.0`)).toBe('Edge on Windows');
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari/604.1')).toBe('Safari on iPhone');
    expect(deviceName(null)).toBe('Unknown device');
  });
  it('drops the session when an account is switched off', async () => {
    const r = await login(db, '9000000004', '1234', ist('09:00'));
    if (!r.ok) throw new Error(r.error);
    await db.update(staff).set({ active: false }).where(eq(staff.id, people.zeba.id));
    expect(await viewerFor(db, r.token, ist('09:01'))).toBeNull();
    expect((await login(db, '9000000004', '1234', ist('09:01'))).ok).toBe(false);
  });
});

describe('reports and attendance', () => {
  it('goes half day, half day, full day', async () => {
    expect((await dayOf('zeba', 'zeba', '09:00')).attendance).toBeNull();
    for (const [slot, hm, status] of [['morning', '09:03', 'half'], ['afternoon', '17:20', 'half'], ['closing', '21:00', 'full']] as const) {
      expect(await send('zeba', slot, hm)).toEqual({ ok: true });
      expect((await dayOf('zeba', 'zeba')).attendance?.status).toBe(status);
    }
  });
  it('a late morning stays absent; the morning report closes at 1 PM and the closing report at 10 PM', async () => {
    await send('zeba', 'morning', '10:30');
    await send('zeba', 'afternoon', '17:00');
    await send('zeba', 'closing', '21:00');
    expect((await dayOf('zeba', 'zeba')).attendance?.status).toBe('absent');
    expect(await send('omar', 'morning', '13:00')).toMatchObject({ ok: false, error: expect.stringContaining('1:00 PM') });
    expect(await send('omar', 'morning', '12:59')).toEqual({ ok: true });
    expect((await dayOf('omar', 'omar')).reports[0].status).toBe('late');
    expect(await send('manager', 'closing', '18:00')).toEqual({ ok: true });
    expect(await send('finance', 'closing', '21:59')).toEqual({ ok: true });
    for (const p of ['manager', 'finance']) expect((await dayOf(p, p)).reports[2].status).toBe('late');
    expect(await send('omar', 'closing', '22:00')).toMatchObject({ ok: false, error: 'The closing report closed at 10:00 PM.' });
    expect(await send('zeba', 'closing', '22:30', { at: null, text: 'Corrected' })).toEqual({ ok: true }); // an edit is still fine
  });
  it('an edit keeps the first time and location', async () => {
    await send('zeba', 'morning', '09:00');
    expect(await send('zeba', 'morning', '15:00', { at: null, text: 'Corrected' })).toEqual({ ok: true });
    const [r] = (await dayOf('zeba', 'zeba')).reports;
    expect(r).toMatchObject({ text: 'Corrected', status: 'on_time', submittedAt: ist('09:00'), place: 'Office' });
  });
  it('needs a location for a new report', async () => {
    expect((await send('zeba', 'morning', '09:00', { at: null })).ok).toBe(false);
  });
  it('asks why when over 2 km from the usual place, and only CEO/COO/Admin see it', async () => {
    await send('zeba', 'morning', '09:00', { day: '2026-12-28', at: CALICUT }); // too little history: not asked
    await send('zeba', 'morning', '09:00', { day: '2026-12-29' });
    await send('zeba', 'afternoon', '17:00', { day: '2026-12-29' });
    expect(await send('zeba', 'morning', '09:00', { at: CALICUT }))
      .toMatchObject({ needsReason: true, distanceKm: expect.stringMatching(/^5\d\.\d$/), usualPlace: 'Office' });
    expect(await send('zeba', 'morning', '09:00', { at: CALICUT, reason: ' abc ' })).toMatchObject({ needsReason: true });
    expect(await send('zeba', 'morning', '09:00', { at: CALICUT, reason: 'Client visit' })).toEqual({ ok: true });
    for (const v of ['ceo', 'admin']) expect((await dayOf(v, 'zeba')).reports[0].flag?.reason).toBe('Client visit');
    for (const v of ['finance', 'manager', 'zeba']) expect((await dayOf(v, 'zeba')).reports[0].flag).toBeNull();
  });
  it('counts nothing before go-live', async () => {
    expect(await loadDays(db, people.zeba, { from: '2026-11-25', to: '2026-12-02' }, ist('23:00'))).toHaveLength(2);
  });
});

describe('who sees what', () => {
  const names = async (v: string) =>
    (await loadDays(db, people[v], { from: DAY, to: DAY }, ist('23:00'))).map((r) => r.staff.name).sort();
  it('limits rows by role', async () => {
    expect(await names('zeba')).toEqual(['zeba']);
    expect(await names('manager')).toEqual(['manager', 'zeba']);
    expect(await names('finance')).toEqual(['finance', 'manager', 'omar', 'zeba']);
    expect(await names('ceo')).toEqual(['finance', 'manager', 'omar', 'zeba']); // CEO is not listed as absent
    expect(await dayOf('ceo', 'ceo')).toBeUndefined(); // and sends no reports
    expect(await send('ceo', 'morning', '09:00')).toMatchObject({ ok: false });
    expect(await dayOf('admin', 'admin')).toBeDefined(); // Admin is not listed as absent, but can still send one
    await send('admin', 'morning', '09:00');
    expect(await names('finance')).toContain('admin');
    expect(await loadDays(db, people.zeba, { from: DAY, to: DAY, staffId: people.omar.id }, ist('23:00'))).toEqual([]);
    expect(await mayOpen(db, people.manager, people.omar.id)).toBe(false);
    expect(await mayOpen(db, people.zeba, people.zeba.id)).toBe(false);
  });
  it('verifying confirms without changing, never for yourself, and is cleared by a new status', async () => {
    await send('zeba', 'morning', '09:00');
    await send('zeba', 'afternoon', '17:00');
    await send('finance', 'morning', '09:00');
    const verify = (v: string, who: string) => verifyAttendance(db, people[v], people[who].id, DAY, ist('19:00'));
    for (const [v, who] of [['finance', 'finance'], ['manager', 'zeba'], ['admin', 'zeba']]) expect((await verify(v, who)).ok).toBe(false);
    expect((await verify('finance', 'zeba')).ok).toBe(true);
    expect((await dayOf('zeba', 'zeba')).attendance).toMatchObject({ status: 'half', verifiedBy: 'finance' });
    expect((await verify('ceo', 'omar')).ok).toBe(true); // absent, nothing stored before
    expect((await dayOf('omar', 'omar')).attendance).toMatchObject({ status: 'absent', verifiedBy: 'ceo' });
    await send('zeba', 'closing', '21:00');
    expect((await dayOf('zeba', 'zeba')).attendance).toMatchObject({ status: 'full', verifiedBy: null });
  });
  it('keeps comments between the person, Finance, CEO and COO', async () => {
    const say = (v: string, who: string) => addComment(db, people[v], people[who].id, DAY, 'Hello', ist('19:00'));
    expect((await say('zeba', 'zeba')).ok && (await say('finance', 'zeba')).ok).toBe(true);
    for (const v of ['manager', 'admin', 'omar']) {
      expect((await say(v, 'zeba')).ok).toBe(false);
      expect(await loadComments(db, people[v], people.zeba.id, DAY)).toBeNull();
    }
    expect(await loadComments(db, people.ceo, people.zeba.id, DAY)).toHaveLength(2);
  });
});

describe('staff accounts', () => {
  it('groups accounts by department, the head first', async () => {
    const groups = byDepartment(await listPeople(db, people.admin)).map((g) => [g.name, ...g.people.map((p) => p.name)]);
    expect(groups).toEqual([['Operations', 'omar'], ['Sales', 'manager', 'zeba'], ['No department', 'ceo', 'admin', 'finance']]);
  });
  const input = { name: 'New', phone: '9111111111', role: 'staff' as Role, departmentId: null, active: true, pin: '4321' };
  it('adds people, refuses a used phone, and lets the new person sign in', async () => {
    expect(await savePerson(db, people.admin, null, { ...input, designation: 'Site Engineer' })).toEqual({ ok: true });
    expect((await listPeople(db, people.admin)).find((p) => p.phone === input.phone)?.designation).toBe('Site Engineer');
    expect(await savePerson(db, people.admin, null, input)).toMatchObject({ error: expect.stringContaining('already') });
    expect((await login(db, input.phone, '4321', ist('09:00'))).ok).toBe(true);
  });
  it('stops staff managing accounts, and leaves the CEO account to a CEO', async () => {
    expect((await savePerson(db, people.zeba, null, input)).ok).toBe(false);
    expect((await savePerson(db, people.finance, null, input)).ok).toBe(false);
    const coo: Viewer = { ...people.ceo, id: people.zeba.id, role: 'coo' };
    const [ceo] = (await listPeople(db, people.admin)).filter((p) => p.id === people.ceo.id);
    const same = { name: ceo.name, phone: ceo.phone, role: ceo.role, departmentId: ceo.departmentId, active: true };
    const refused = { ok: false, error: expect.stringContaining('Only the CEO') };
    for (const [i, v] of [people.admin, people.ceo, coo].entries()) {
      const forCeo = v === people.ceo ? { ok: true } : refused;
      expect(await savePerson(db, v, people.ceo.id, same)).toEqual(forCeo);
      if (v !== people.ceo) {
        for (const change of [{ pin: '9999' }, { role: 'staff' as Role }, { active: false }]) expect(await savePerson(db, v, people.ceo.id, { ...same, ...change })).toEqual(refused);
        expect(await savePerson(db, v, people.zeba.id, { ...input, phone: '9000000004', role: 'ceo' })).toEqual(refused);
      }
      for (const [j, role] of (['ceo', 'coo', 'admin', 'staff'] as const).entries()) {
        expect(await savePerson(db, v, null, { ...input, phone: `92222222${i}${j}`, role })).toEqual(role === 'ceo' ? forCeo : { ok: true });
      }
    }
    expect(await deletePerson(db, people.admin, people.ceo.id)).toEqual(refused);
    expect((await savePerson(db, people.manager, null, input)).ok).toBe(false);
    // Nobody can lock themselves out, so an Admin always remains.
    expect((await savePerson(db, people.admin, people.admin.id, { ...input, phone: '9333333333' })).ok).toBe(false);
    expect(await listPeople(db, people.finance)).toEqual([]);
  });
  it('lets Admin add the first CEO, and no second one', async () => {
    await db.update(tables.staff).set({ active: false }).where(eq(tables.staff.id, people.ceo.id));
    expect(await savePerson(db, people.admin, null, { ...input, role: 'ceo' })).toEqual({ ok: true });
    expect((await savePerson(db, people.admin, null, { ...input, phone: '9111111112', role: 'ceo' })).ok).toBe(false);
  });
  it('resets a forgotten CEO PIN from the computer, only for a CEO, and ends the lock and old logins', async () => {
    const phone = (await listPeople(db, people.admin)).find((p) => p.id === people.ceo.id)!.phone;
    const old = await login(db, phone, '1234', ist('09:00'));
    if (!old.ok) throw new Error(old.error);
    for (let i = 0; i < 6; i++) await login(db, phone, '0000', ist('09:01'));
    expect((await login(db, phone, '1234', ist('09:02'))).ok).toBe(false);
    expect((await resetCeoPin(db, '9000000004', '7777')).ok).toBe(false);
    expect(await resetCeoPin(db, phone, '7777')).toEqual({ ok: true, name: 'ceo' });
    expect(await viewerFor(db, old.token, ist('09:03'))).toBeNull();
    expect((await login(db, phone, '7777', ist('09:03'))).ok).toBe(true);
  });
  it('a PIN reset signs the person out everywhere', async () => {
    const r = await login(db, '9000000004', '1234', ist('09:00'));
    if (!r.ok) throw new Error(r.error);
    await savePerson(db, people.ceo, people.zeba.id, { ...input, name: 'zeba', phone: '9000000004' });
    expect(await viewerFor(db, r.token, ist('09:01'))).toBeNull();
  });
  const ids = async () => (await listPeople(db, people.admin)).map((p) => p.id);
  it('lets only Admin and CEO delete an account, never their own', async () => {
    const coo: Viewer = { ...people.ceo, role: 'coo' };
    for (const v of [coo, people.finance, people.manager, people.omar]) expect((await deletePerson(db, v, people.zeba.id)).ok).toBe(false);
    expect((await deletePerson(db, people.admin, people.admin.id)).ok).toBe(false);
    expect(await ids()).toHaveLength(6);
    const r = await login(db, '9000000004', '1234', ist('09:00'));
    if (!r.ok) throw new Error(r.error);
    await db.files.put('unsent', new Uint8Array([1]));
    await db.insert(tables.files).values({ id: 'unsent', ownerId: people.zeba.id, name: 'a', mime: 'image/png', createdAt: ist('09:00') });
    expect(await deletePerson(db, people.admin, people.zeba.id)).toEqual({ ok: true });
    expect(await deletePerson(db, people.ceo, people.omar.id)).toEqual({ ok: true });
    expect(await ids()).toHaveLength(4);
    expect(await viewerFor(db, r.token, ist('09:01'))).toBeNull();
    expect(await db.files.get('unsent')).toBeNull();
  });
  it('keeps an account that has records', async () => {
    await send('zeba', 'morning', '09:00');
    await db.insert(tables.files).values({ id: 'unsent', ownerId: people.zeba.id, name: 'a', mime: 'image/png', createdAt: ist('09:00') });
    await db.insert(tables.tasks).values({ title: 'T', priority: 'low', day: DAY, assigneeIds: [people.omar.id], createdBy: people.ceo.id, createdAt: ist('09:00') });
    for (const who of ['zeba', 'omar']) {
      expect(await deletePerson(db, people.admin, people[who].id)).toMatchObject({ ok: false, error: expect.stringContaining('switch it off') });
    }
    expect(await ids()).toHaveLength(6);
    expect(await db.select().from(tables.files)).toHaveLength(1); // nothing is half deleted
  });
  it('lets only the CEO delete a department, its people stay, and adding it again brings it back', async () => {
    const id = people.omar.departmentId!;
    const names = async () => (await listDepartments(db)).map((d) => d.name);
    for (const v of [people.admin, { ...people.ceo, role: 'coo' as Role }, people.finance, people.manager]) expect((await deleteDepartment(db, v, id)).ok).toBe(false);
    expect(await names()).toEqual(['Operations', 'Sales']);
    expect(await deleteDepartment(db, people.ceo, id)).toEqual({ ok: true });
    expect(await names()).toEqual(['Sales']);
    expect((await listPeople(db, people.ceo)).find((p) => p.id === people.omar.id)).toMatchObject({ departmentId: null });
    expect(await addDepartment(db, people.admin, 'operations')).toEqual({ ok: true });
    expect((await listDepartments(db)).find((d) => d.id === id)?.name).toBe('operations');
  });
  it('changes your own PIN only with the current one', async () => {
    const now = ist('08:00');
    const [here, other] = [await login(db, '9000000004', '1234', now), await login(db, '9000000004', '1234', now)];
    if (!here.ok || !other.ok) throw new Error('no login');
    expect((await changeOwnPin(db, people.zeba, '9999', '5555', now, here.token)).ok).toBe(false);
    expect((await changeOwnPin(db, people.zeba, '1234', '5555', now, here.token)).ok).toBe(true);
    expect([await viewerFor(db, here.token, now), await viewerFor(db, other.token, now)]).toMatchObject([{ name: 'zeba' }, null]); // other devices are logged out
    expect((await login(db, '9000000004', '5555', ist('09:00'))).ok).toBe(true);
  });
  it('does not let the current PIN be guessed', async () => {
    for (let i = 0; i < 5; i++) expect((await changeOwnPin(db, people.zeba, '9999', '5555', ist('08:00'))).ok).toBe(false);
    expect(await changeOwnPin(db, people.zeba, '1234', '5555', ist('08:01'))).toMatchObject({ ok: false, error: expect.stringContaining('Too many') });
    expect((await changeOwnPin(db, people.zeba, '1234', '5555', ist('08:30'))).ok).toBe(true);
  });
});
