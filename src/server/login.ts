import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { together, type Db } from '../db/client.ts';
import { loginEvents, sessions, staff } from '../db/schema.ts';
import { checkPin, hashPin, isPin, normalPhone } from '../lib/pin.ts';
import type { Viewer } from '../lib/roles.ts';

export const SESSION_DAYS = 30;
const FREE_TRIES = 5;
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
let dummyHash: Promise<string> | undefined;

const WRONG = 'Phone number or PIN is not correct.';

export type LoginResult = { ok: true; token: string; role: Viewer['role'] } | { ok: false; error: string };

/** Counts a try before the PIN is checked. Nothing comes back while the account is locked. */
export async function countTry(db: Db, who: SQL | undefined, now: Date) {
  const lockMinutes = sql`least(240, 15 * power(2, least(10, ${staff.failedAttempts} + 1 - ${FREE_TRIES})))`;
  const [person] = await db.update(staff).set({
    failedAttempts: sql`${staff.failedAttempts} + 1`,
    lockedUntil: sql`case when ${staff.failedAttempts} + 1 >= ${FREE_TRIES}
      then ${now.toISOString()}::timestamptz + ${lockMinutes} * interval '1 minute' end`,
  }).where(and(who, eq(staff.active, true), or(isNull(staff.lockedUntil), lte(staff.lockedUntil, now)))).returning();
  return person;
}

/**
 * A 4-digit PIN has 10,000 combinations, so guessing must be slow: from the 5th wrong try the account locks for
 * 15 minutes, doubling up to 4 hours. The try is counted before the PIN is checked, in one statement, so many
 * guesses sent at the same moment cannot get past the limit.
 */
export async function login(db: Db, phoneInput: string, pin: string, now: Date, device = 'Unknown device'): Promise<LoginResult> {
  const phone = normalPhone(phoneInput);
  if (!phone || !isPin(pin)) return { ok: false, error: 'Enter your 10-digit phone number and 4-digit PIN.' };

  const person = await countTry(db, eq(staff.phone, phone), now);

  if (!person) {
    const [locked] = await db.select({ until: staff.lockedUntil }).from(staff)
      .where(and(eq(staff.phone, phone), eq(staff.active, true)));
    if (locked?.until && locked.until > now) {
      const min = Math.ceil((locked.until.getTime() - now.getTime()) / 60_000);
      return { ok: false, error: `Too many wrong tries. Try again in ${min} minutes, or ask your admin to reset the PIN.` };
    }
    // Same work as for a real account, so the reply time does not show which numbers exist.
    await checkPin(pin, await (dummyHash ??= hashPin('0000')));
    return { ok: false, error: WRONG };
  }
  if (!(await checkPin(pin, person.pinHash))) {
    await db.insert(loginEvents).values({ staffId: person.id, kind: person.lockedUntil ? 'locked' : 'wrong_pin', device, at: now });
    return { ok: false, error: WRONG };
  }

  const token = randomBytes(32).toString('base64url');
  await together(db, [
    db.update(staff).set({ failedAttempts: 0, lockedUntil: null }).where(eq(staff.id, person.id)),
    db.delete(sessions).where(and(eq(sessions.staffId, person.id), lte(sessions.expiresAt, now))),
    db.insert(sessions).values({
      tokenHash: hashToken(token), staffId: person.id, expiresAt: new Date(now.getTime() + SESSION_DAYS * 86_400_000),
    }),
    db.insert(loginEvents).values({ staffId: person.id, kind: 'login', device, at: now }),
  ]);
  return { ok: true, token, role: person.role };
}

/** Read from the database on every call, so a role change or a switched-off account works at once. */
export async function viewerFor(db: Db, token: string, now: Date): Promise<Viewer | null> {
  const [v] = await db.select({
    id: staff.id, name: staff.name, role: staff.role, departmentId: staff.departmentId,
  }).from(sessions).innerJoin(staff, eq(staff.id, sessions.staffId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, now), eq(staff.active, true)));
  return v ?? null;
}

export async function logout(db: Db, token: string, now: Date, device = 'Unknown device') {
  const [s] = await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token))).returning({ staffId: sessions.staffId });
  if (!s) return;
  await db.insert(loginEvents).values({ staffId: s.staffId, kind: 'logout', device, at: now });
  // Still open on another device: its next report shows them as online again.
  await db.update(staff).set({ onlineUntil: now }).where(eq(staff.id, s.staffId));
}
