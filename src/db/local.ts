import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { migrate } from 'drizzle-orm/sqlite-proxy/migrator';
import type { Db, FileStore } from './client.ts';
import * as schema from './schema.ts';

export const LOCAL_DATA = '.data';

/** The database on this computer: one SQLite file and a folder for uploads. folder null: only in memory, for the tests. */
export function openLocal(folder: string | null = LOCAL_DATA) {
  if (folder) mkdirSync(`${folder}/files`, { recursive: true });
  // Not an import, so that the Cloudflare build does not look for it.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const file = new DatabaseSync(folder ? `${folder}/dwms.db` : ':memory:', { timeout: 5000 });
  if (folder) file.exec('pragma journal_mode = wal');

  type Query = { sql: string; params: unknown[]; method: 'run' | 'all' | 'values' | 'get' };
  const run = ({ sql, params, method }: Query) => {
    const statement = file.prepare(sql);
    const values = params as import('node:sqlite').SQLInputValue[];
    if (method === 'run') { statement.run(...values); return { rows: [] }; }
    statement.setReturnArrays(true);
    return { rows: (method === 'get' ? statement.get(...values) : statement.all(...values)) as unknown as unknown[] };
  };
  const all = <T>(work: () => T): T => {
    file.exec('begin immediate');
    try { const r = work(); file.exec('commit'); return r; } catch (e) { file.exec('rollback'); throw e; }
  };
  const db = drizzle(async (sql, params, method) => run({ sql, params, method }), async (queries) => all(() => queries.map(run)), { schema });

  const memory = new Map<string, Uint8Array>();
  const files: FileStore = folder ? {
    put: async (id, data) => writeFileSync(`${folder}/files/${id}`, data),
    get: async (id) => (existsSync(`${folder}/files/${id}`) ? new Uint8Array(readFileSync(`${folder}/files/${id}`)) : null),
    remove: async (id) => rmSync(`${folder}/files/${id}`, { force: true }),
  } : {
    put: async (id, data) => { memory.set(id, data); },
    get: async (id) => memory.get(id) ?? null,
    remove: async (id) => { memory.delete(id); },
  };
  return {
    db: Object.assign(db, { files }) as unknown as Db,
    migrate: () => migrate(db, async (queries) => all(() => queries.forEach((q) => file.exec(q))), { migrationsFolder: 'drizzle' }),
    close: () => file.close(),
  };
}
