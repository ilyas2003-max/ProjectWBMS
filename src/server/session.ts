import 'server-only';
import { asc, eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getDb } from '../db/index.ts';
import { staff } from '../db/schema.ts';
import type { Viewer } from '../lib/roles.ts';
import { SESSION_DAYS, viewerFor } from './login.ts';

const COOKIE = 'dwms_session';

/**
 * TEMPORARY: no login page, anyone can act as anyone. Only with DWMS_SKIP_LOGIN=1, and never online:
 * it is ignored in a production build and whenever a real database (DATABASE_URL) is used.
 */
export const loginOff = () =>
  process.env.DWMS_SKIP_LOGIN === '1' && process.env.NODE_ENV === 'development' && !process.env.DATABASE_URL;
const VIEW_AS = 'dwms_view_as';

/** Everyone you can view the app as while login is off. The CEO comes first (roles sort in that order). */
export async function viewAsList(): Promise<Viewer[]> {
  if (!loginOff()) return [];
  return (await getDb()).select({ id: staff.id, name: staff.name, role: staff.role, departmentId: staff.departmentId })
    .from(staff).where(eq(staff.active, true)).orderBy(asc(staff.role), asc(staff.name));
}
export async function setViewAs(id: string) {
  if (loginOff()) (await cookies()).set(VIEW_AS, id, { httpOnly: true, sameSite: 'lax', path: '/' });
}

export const getToken = async () => (await cookies()).get(COOKIE)?.value;

export async function setToken(token: string) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: SESSION_DAYS * 86_400,
  });
}
export const clearToken = async () => { (await cookies()).delete(COOKIE); };

export const getViewer = cache(async (): Promise<Viewer | null> => {
  if (loginOff()) {
    const chosen = (await cookies()).get(VIEW_AS)?.value;
    const list = await viewAsList();
    return list.find((p) => p.id === chosen) ?? list[0] ?? null;
  }
  const token = await getToken();
  return token ? viewerFor(await getDb(), token, new Date()) : null;
});

/** Every page and every action starts with this. */
export async function requireViewer(): Promise<Viewer> {
  return (await getViewer()) ?? redirect('/login');
}
