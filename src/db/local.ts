import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Db, FileStore } from './client.ts';
import * as schema from './schema.ts';

export const LOCAL_DATA = '.data';

/**
 * The database on this computer, used while DATABASE_URL is empty: PostgreSQL inside the app, and a folder for uploads.
 * Only one program can open it at a time. folder null: only in memory, for the tests.
 */
export function openLocal(folder: string | null = LOCAL_DATA) {
  if (folder) mkdirSync(`${folder}/files`, { recursive: true });
  const client = new PGlite(folder ? `${folder}/postgres` : 'memory://');
  const db = drizzle(client, { schema });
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
    migrate: () => migrate(db, { migrationsFolder: 'drizzle' }),
    close: () => client.close(),
  };
}
