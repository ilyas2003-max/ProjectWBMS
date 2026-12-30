import 'server-only';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { drizzle } from 'drizzle-orm/d1';
import journal from '../../drizzle/meta/_journal.json';
import type { Db } from './client.ts';
import * as schema from './schema.ts';

/** The part of Cloudflare's D1 and KV used here. The names are set in wrangler.jsonc. */
type Online = {
  DB: Parameters<typeof drizzle>[0];
  FILES: { put(k: string, v: Uint8Array): Promise<void>; get(k: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>; delete(k: string): Promise<void> };
};
function onCloudflare(): Db | null {
  let env: Online;
  try { env = getCloudflareContext().env as unknown as Online; } catch { return null; } // on this computer
  return Object.assign(drizzle(env.DB, { schema }), {
    files: {
      put: (id: string, data: Uint8Array) => env.FILES.put(id, data),
      get: async (id: string) => { const d = await env.FILES.get(id, 'arrayBuffer'); return d && new Uint8Array(d); },
      remove: (id: string) => env.FILES.delete(id),
    },
  }) as unknown as Db;
}

// Kept on globalThis so a code change in development does not open the database twice.
const store = globalThis as unknown as { dwmsLocal?: { version: number; db: Promise<Db> } };

/** On this computer new tables are added by themselves. Online that is done by "npm run deploy". */
async function onThisComputer(): Promise<Db> {
  const version = journal.entries.length;
  if (store.dwmsLocal?.version !== version) {
    const db = (async () => {
      const { openLocal } = await import('./local.ts');
      const local = openLocal();
      await local.migrate();
      return local.db;
    })();
    store.dwmsLocal = { version, db };
    db.catch(() => { store.dwmsLocal = undefined; });
  }
  return store.dwmsLocal!.db;
}

export const getDb = async (): Promise<Db> => onCloudflare() ?? onThisComputer();
