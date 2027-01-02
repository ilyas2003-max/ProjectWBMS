import 'server-only';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import journal from '../../drizzle/meta/_journal.json';
import { connect, type Db } from './client.ts';

// Kept on globalThis so a code change in development does not open the database twice.
const store = globalThis as unknown as { dwmsPg?: { key: string; db: Promise<Db> } };
/** On Cloudflare a connection may only be used by the request that opened it, so each request gets its own. */
const perRequest = new WeakMap<object, Promise<Db>>();

type OnCloudflare = { ctx: object; env: { HYPERDRIVE?: { connectionString: string } } };
function request(): OnCloudflare | null {
  try { return getCloudflareContext() as unknown as OnCloudflare; } catch { return null; } // on this computer
}

/** DATABASE_URL set: Supabase. Otherwise the database on this computer, where new tables are added by themselves. */
async function open(url: string | undefined, viaHyperdrive = false): Promise<Db> {
  if (url) return (await connect(url, undefined, viaHyperdrive)).db;
  const { openLocal } = await import('./local.ts');
  const local = openLocal();
  await local.migrate();
  return local.db;
}

export function getDb(): Promise<Db> {
  const live = request();
  if (live) {
    const { ctx, env } = live;
    // Cloudflare's connector to Supabase. Workers cannot connect directly: they do not accept Supabase's own certificate.
    const url = env.HYPERDRIVE?.connectionString;
    if (!url) throw new Error('The HYPERDRIVE binding is missing in wrangler.jsonc.');
    const db = perRequest.get(ctx) ?? open(url, true);
    perRequest.set(ctx, db);
    return db;
  }
  const url = process.env.DATABASE_URL;
  const key = url ?? `local ${journal.entries.length}`;
  if (store.dwmsPg?.key !== key) {
    const before = store.dwmsPg?.db;
    // The local database can be open only once: close it before opening it again for new tables.
    const db = (async () => {
      const old = await before?.catch(() => null) as (Db & { $client?: { close?(): Promise<void>; end?(): Promise<void> } }) | null | undefined;
      await (old?.$client?.close?.() ?? old?.$client?.end?.());
      return open(url);
    })();
    store.dwmsPg = { key, db };
    db.catch(() => { if (store.dwmsPg?.db === db) store.dwmsPg = undefined; });
  }
  return store.dwmsPg!.db;
}
