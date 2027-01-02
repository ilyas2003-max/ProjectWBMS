import { asc, eq, sql } from 'drizzle-orm';
import { oneOf, type Db } from '../db/client.ts';
import { clients } from '../db/schema.ts';
import { MAX_CLIENT_NAME, sheetPhone, type SheetRow } from '../lib/client-sheet.ts';
import { worldPhone } from '../lib/countries.ts';
import type { Fail } from './reports.ts';

export type Client = { id: string; name: string };
/** Clients picked in a form: known ones, and optionally a new one with its phone number. */
export type ClientChoice = { ids: string[]; newName: string; newPhone?: string };
export const NO_CLIENTS: ClientChoice = { ids: [], newName: '' };

export const listClients = (db: Db): Promise<Client[]> =>
  db.select({ id: clients.id, name: clients.name }).from(clients).orderBy(asc(clients.name));

export type ClientInfo = typeof clients.$inferSelect;
export const findClient = async (db: Db, id: string): Promise<ClientInfo | null> => (await db.select().from(clients).where(eq(clients.id, id)))[0] ?? null;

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

/** wrongPhone: the number, when another country code may make it correct. */
export type SkippedRow = { row: number; name: string; reason: string; wrongPhone?: string };
export type ImportResult = { ok: true; added: { row: number; name: string; phone: string }[]; skipped: SkippedRow[] } | Fail;

/** Many clients from an Excel file, by the rules for a single one. Lines that cannot be added are left out and explained. save: false only checks. */
export async function importClients(db: Db, rows: SheetRow[], save: boolean): Promise<ImportResult> {
  const saved = await db.select({ name: clients.name, phone: clients.phone }).from(clients);
  const names = new Map<string, string>(saved.map((c) => [c.name.toLowerCase(), 'already a client']));
  const phones = new Map<string, string>(saved.flatMap((c) => (c.phone ? [[c.phone, `phone number already saved for ${c.name}`] as const] : [])));
  let added: { row: number; name: string; phone: string }[] = [];
  const skipped: SkippedRow[] = [];
  for (const r of rows) {
    const name = r.name.trim().replace(/\s+/g, ' ');
    const phone = worldPhone(sheetPhone(r.phone));
    const reason = !name ? 'no name'
      : name.length > MAX_CLIENT_NAME ? `name is longer than ${MAX_CLIENT_NAME} letters`
      : !r.phone.trim() ? 'no phone number'
      : !phone ? `phone number ${r.phone} is not correct. Check its country code`
      : names.get(name.toLowerCase()) ?? phones.get(phone);
    if (reason || !phone) { skipped.push({ row: r.row, name, reason: reason ?? '', ...(name && r.phone.trim() && !phone ? { wrongPhone: sheetPhone(r.phone) } : {}) }); continue; }
    names.set(name.toLowerCase(), `same name as row ${r.row}`);
    phones.set(phone, `same phone number as row ${r.row}`);
    added.push({ row: r.row, name, phone });
  }
  if (save && added.length) {
    const done = new Set((await db.insert(clients).values(added.map(({ name, phone }) => ({ name, phone }))).onConflictDoNothing().returning({ name: clients.name })).map((c) => c.name));
    skipped.push(...added.filter((a) => !done.has(a.name)).map(({ row, name }) => ({ row, name, reason: 'just added by someone else' })));
    added = added.filter((a) => done.has(a.name));
  }
  return { ok: true, added, skipped: skipped.sort((a, b) => a.row - b.row) };
}

export async function clientNames(db: Db): Promise<(ids: string[]) => string[]> {
  const names = new Map((await listClients(db)).map((c) => [c.id, c.name]));
  return (ids) => ids.flatMap((id) => names.get(id) ?? []);
}
