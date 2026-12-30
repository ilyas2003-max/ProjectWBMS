import 'server-only';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import journal from '../../drizzle/meta/_journal.json';
import { connect, type Db } from './client.ts';

// Kept on globalThis so a code change in development does not open the database twice.
const store = globalThis as unknown as { dwmsDb?: Promise<Db>; dwmsTables?: { version: number; done: Promise<void> } };

/** On this computer new tables are added by themselves. Online that is done by "npm run db:setup". */
function updateTables(db: Db): Promise<void> {
  const version = journal.entries.length;
  if (store.dwmsTables?.version !== version) {
    const done = migrate(db as unknown as PgliteDatabase, { migrationsFolder: 'drizzle' });
    store.dwmsTables = { version, done };
    done.catch(() => { store.dwmsTables = undefined; });
  }
  return store.dwmsTables!.done;
}

/** On Cloudflare a connection may only be used by the request that opened it, so each request gets its own. */
const perRequest = new WeakMap<object, Promise<Db>>();
function cloudflareDb(): Promise<Db> | null {
  let found: { env: object; ctx: object };
  try { found = getCloudflareContext(); } catch { return null; } // not on Cloudflare
  const url = (found.env as { HYPERDRIVE?: { connectionString: string } }).HYPERDRIVE?.connectionString;
  if (!url) return null;
  const db = perRequest.get(found.ctx) ?? connect(url).then((c) => c.db);
  perRequest.set(found.ctx, db);
  return db;
}

export async function getDb(): Promise<Db> {
  const online = cloudflareDb();
  if (online) return online;
  if (!process.env.DATABASE_URL && process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL is not set.');
  }
  store.dwmsDb ??= connect().then((c) => c.db).catch((e) => {
    store.dwmsDb = undefined;
    throw e;
  });
  const db = await store.dwmsDb;
  if (!process.env.DATABASE_URL) await updateTables(db);
  return db;
}
