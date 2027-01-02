import { asc, eq, sql } from 'drizzle-orm';
import { oneOf, type Db } from '../db/client.ts';
import { clients } from '../db/schema.ts';
import { worldPhone } from '../lib/countries.ts';
import type { Fail } from './reports.ts';

export type Client = { id: string; name: string };
/** Clients picked in a form: known ones, and optionally a new one with its phone number. */
export type ClientChoice = { ids: string[]; newName: string; newPhone?: string };
export const NO_CLIENTS: ClientChoice = { ids: [], newName: '' };

export const listClients = (db: Db): Promise<Client[]> =>
  db.select({ id: clients.id, name: clients.name }).from(clients).orderBy(asc(clients.name));

/** The ids of the chosen clients. A new client needs a phone number, and neither its name nor its number may be on the list already. */
export async function resolveClients(db: Db, c: ClientChoice): Promise<string[] | Fail> {
  const ids = c.ids.length ? (await db.select({ id: clients.id }).from(clients).where(oneOf(clients.id, c.ids))).map((x) => x.id) : [];
  const name = c.newName.trim().replace(/\s+/g, ' ');
  if (name) {
    const phone = worldPhone(c.newPhone ?? '');
    if (!phone) return { ok: false, error: `Enter a correct phone number for ${name}, and check the country code. Indian numbers have 10 digits.` };
    const [byPhone] = await db.select({ name: clients.name }).from(clients).where(eq(clients.phone, phone));
    if (byPhone) return { ok: false, error: `This phone number is already saved for ${byPhone.name}. Choose ${byPhone.name} from the list.` };
    const [byName] = await db.select({ name: clients.name }).from(clients).where(eq(sql`lower(${clients.name})`, sql`lower(${name})`));
    if (byName) return { ok: false, error: `${byName.name} is already a client. Choose it from the list.` };
    const [added] = await db.insert(clients).values({ name, phone }).onConflictDoNothing().returning({ id: clients.id });
    if (!added) return { ok: false, error: 'This client was just added by someone else. Choose it from the list.' };
    ids.push(added.id);
  }
  return [...new Set(ids)];
}

export async function clientNames(db: Db): Promise<(ids: string[]) => string[]> {
  const names = new Map((await listClients(db)).map((c) => [c.id, c.name]));
  return (ids) => ids.flatMap((id) => names.get(id) ?? []);
}
