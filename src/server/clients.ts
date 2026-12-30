import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { clients } from '../db/schema.ts';

export type Client = { id: string; name: string };
/** Clients picked in a form: known ones, and optionally the name of a new one. */
export type ClientChoice = { ids: string[]; newName: string };
export const NO_CLIENTS: ClientChoice = { ids: [], newName: '' };

export const listClients = (db: Db): Promise<Client[]> =>
  db.select({ id: clients.id, name: clients.name }).from(clients).orderBy(asc(clients.name));

export async function resolveClients(db: Db, c: ClientChoice): Promise<string[]> {
  const ids = c.ids.length ? (await db.select({ id: clients.id }).from(clients).where(inArray(clients.id, c.ids))).map((x) => x.id) : [];
  const name = c.newName.trim().replace(/\s+/g, ' ');
  if (name) {
    const same = () => db.select({ id: clients.id }).from(clients).where(eq(sql`lower(${clients.name})`, name.toLowerCase()));
    const [found] = await same();
    const [added] = found ? [found] : await db.insert(clients).values({ name }).onConflictDoNothing().returning({ id: clients.id });
    ids.push((added ?? (await same())[0]).id);
  }
  return [...new Set(ids)];
}

export async function clientNames(db: Db): Promise<(ids: string[]) => string[]> {
  const names = new Map((await listClients(db)).map((c) => [c.id, c.name]));
  return (ids) => ids.flatMap((id) => names.get(id) ?? []);
}
