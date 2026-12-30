import { mkdirSync } from 'node:fs';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema.ts';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const LOCAL_DATA = '.data/pg';

/** DATABASE_URL set: that PostgreSQL. Otherwise: PostgreSQL inside this app, for one computer only. */
export async function connect(url = process.env.DATABASE_URL, localPath = LOCAL_DATA) {
  if (url) {
    const { default: postgres } = await import('postgres');
    const { drizzle } = await import('drizzle-orm/postgres-js');
    // Over the internet always encrypted, unless the address says otherwise.
    const plain = /[?&]sslmode=/.test(url) || /@(localhost|127\.0\.0\.1|[^/]*\.hyperdrive\.local)[:/]/.test(url);
    // prepare: false is needed by Supabase's pooler
    const client = postgres(url, { prepare: false, max: 5, ...(plain ? {} : { ssl: 'require' as const }) });
    return {
      db: drizzle(client, { schema }) as unknown as Db,
      migrate: async () => {
        const { migrate } = await import('drizzle-orm/postgres-js/migrator');
        await migrate(drizzle(client), { migrationsFolder: 'drizzle' });
      },
      close: () => client.end(),
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  if (localPath !== 'memory://') mkdirSync(localPath, { recursive: true });
  const client = await PGlite.create(localPath);
  return {
    db: drizzle(client, { schema }) as unknown as Db,
    migrate: async () => {
      const { migrate } = await import('drizzle-orm/pglite/migrator');
      await migrate(drizzle(client), { migrationsFolder: 'drizzle' });
    },
    close: () => client.close(),
  };
}
