import { sql, type Column, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema.ts';

/** Where the content of uploaded files is kept: Supabase Storage, or a folder on this computer. */
export type FileStore = {
  put(id: string, data: Uint8Array): Promise<void>;
  get(id: string): Promise<Uint8Array | null>;
  remove(id: string): Promise<void>;
};
export type Db = PgDatabase<PgQueryResultHKT, typeof schema> & { files: FileStore };

/** All of these are saved, or none. */
export const together = (db: Db, queries: SQLWrapper[]) => db.transaction(async (tx) => { for (const q of queries) await tx.execute(q); });

/** Like inArray, but the whole list is one value, whatever its length. */
export const oneOf = (column: Column, ids: string[]): SQL => sql`${column} in (select jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb))`;

/** The Supabase database. viaHyperdrive: the address is Cloudflare's connector. */
export async function connect(url: string, files: FileStore = supabaseFiles(), viaHyperdrive = false) {
  const { default: postgres } = await import('postgres');
  const { drizzle } = await import('drizzle-orm/postgres-js');
  // Always encrypted, except to a database on this computer and to Hyperdrive, which is inside Cloudflare and encrypts the rest of the way. prepare: false is needed by Supabase's transaction pooler.
  const here = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const client = postgres(url, { prepare: false, max: 5, connect_timeout: 15, onnotice: () => {}, ssl: here || viaHyperdrive ? false : 'require' });
  const db = drizzle(client, { schema });
  return {
    db: Object.assign(db, { files }) as unknown as Db,
    migrate: async () => {
      const { migrate } = await import('drizzle-orm/postgres-js/migrator');
      await migrate(db, { migrationsFolder: 'drizzle' });
    },
    close: () => client.end(),
  };
}

/** Supabase Storage. The secret key opens the private bucket, so this only ever runs on the server. */
export function supabaseFiles(env: Record<string, string | undefined> = process.env): FileStore & { prepare(): Promise<void> } {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, SUPABASE_BUCKET: bucket = 'dwms-files' } = env;
  const call = async (path: string, init: RequestInit = {}) => {
    if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are not set.');
    return fetch(`${url.replace(/\/+$/, '')}/storage/v1/${path}`, { ...init, cache: 'no-store', headers: { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }), ...init.headers } }); // the older keys are needed in both
  };
  const json = { 'Content-Type': 'application/json' };
  const failed = async (what: string, r: Response) => new Error(`Supabase Storage could not ${what} (${r.status}): ${(await r.text()).slice(0, 200)}`);
  /** Storage answers 400 with "statusCode": "404" for a file that is not there. */
  const missing = async (r: Response) => r.status === 404 || (r.status === 400 && /"404"|not.?found/i.test(await r.clone().text()));
  const store: FileStore = {
    async put(id, data) {
      const r = await call(`object/${bucket}/${id}`, { method: 'POST', body: data as BodyInit, headers: { 'Content-Type': 'application/octet-stream' } });
      if (!r.ok) throw await failed('save the file', r);
    },
    async get(id) {
      const r = await call(`object/${bucket}/${id}`);
      if (r.ok) return new Uint8Array(await r.arrayBuffer());
      if (await missing(r)) return null;
      throw await failed('open the file', r);
    },
    async remove(id) {
      const r = await call(`object/${bucket}`, { method: 'DELETE', body: JSON.stringify({ prefixes: [id] }), headers: json });
      if (!r.ok && !(await missing(r))) throw await failed('delete the file', r);
    },
  };
  return {
    ...store,
    /** Makes the private bucket if it is not there yet, and tries it with a small file. */
    async prepare() {
      const found = await call(`bucket/${bucket}`);
      if (found.ok) {
        if (((await found.json()) as { public: boolean }).public) throw new Error(`The bucket "${bucket}" is public, so anyone could open the uploads. Make it private in Supabase > Storage.`);
      } else {
        if (!(await missing(found))) throw await failed('look for the bucket', found);
        const r = await call('bucket', { method: 'POST', body: JSON.stringify({ id: bucket, name: bucket, public: false }), headers: json });
        if (!r.ok) throw await failed('make the bucket', r);
      }
      const id = `test-${crypto.randomUUID()}`;
      await store.put(id, new Uint8Array([1, 2, 3]));
      const back = await store.get(id);
      await store.remove(id);
      if (back?.join() !== '1,2,3' || await store.get(id)) throw new Error('Supabase Storage did not save, open and delete a test file correctly.');
    },
  };
}
