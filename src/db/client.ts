import { sql, type Column, type SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type * as schema from './schema.ts';

/** Where the content of uploaded files is kept: Cloudflare KV online, a folder on this computer. */
export type FileStore = {
  put(id: string, data: Uint8Array): Promise<void>;
  get(id: string): Promise<Uint8Array | null>;
  remove(id: string): Promise<void>;
};
export type Db = DrizzleD1Database<typeof schema> & { files: FileStore };

/** All of these are saved, or none. */
export const together = (db: Db, queries: BatchItem<'sqlite'>[]) => db.batch(queries as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);

/** Like inArray, but for lists of any length: Cloudflare D1 takes at most 100 values in a query, and this is one. */
export const oneOf = (column: Column, ids: string[]): SQL => sql`${column} in (select value from json_each(${JSON.stringify(ids)}))`;
