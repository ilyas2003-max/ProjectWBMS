// One-time copy of the data from before Supabase. Only reads the old data, and only fills an empty database.
//   npm run db:move -- online   the live site: Cloudflare D1 and KV  ->  Supabase
//   npm run db:move -- local    this computer: .data/dwms.db         ->  .data/postgres (stop "npm run dev" first)
// Every row and file is read back and compared; if anything differs, no rows are kept.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual, promisify } from 'node:util';
import { getTableColumns, is, sql, type InferInsertModel } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { openLocal } from '../src/db/local.ts';
import * as schema from '../src/db/schema.ts';
import { openSupabase, supabaseValues } from './supabase.ts';

type Row = Record<string, unknown>;
const FILES_KV = '679858ab81414032bbb574bfd02262be';
const wrangler = (...args: string[]) => execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e9 });

const from = process.argv[2];
if (from !== 'online' && from !== 'local') {
  console.error('Say which data: npm run db:move -- online   or   npm run db:move -- local');
  process.exit(1);
}
const old = from === 'online' ? {
  rows: (table: string): Row[] => JSON.parse(wrangler('d1', 'execute', 'dwms', '--remote', '--json', '--command', `select * from "${table}"`).toString())[0].results,
  file: async (id: string) => new Uint8Array((await promisify(execFile)(process.execPath,
    ['node_modules/wrangler/bin/wrangler.js', 'kv', 'key', 'get', id, '--namespace-id', FILES_KV, '--remote'], { encoding: 'buffer', maxBuffer: 1e9 })).stdout),
} : openOldLocal();

function openOldLocal() {
  if (!existsSync('.data/dwms.db')) throw new Error('.data/dwms.db was not found.');
  const db = new DatabaseSync('.data/dwms.db', { readOnly: true });
  return { rows: (table: string) => db.prepare(`select * from "${table}"`).all() as Row[], file: async (id: string) => new Uint8Array(readFileSync(`.data/files/${id}`)) };
}

/** A table comes after the ones it points to. */
const tables: PgTable[] = [];
const add = (t: PgTable) => {
  if (tables.includes(t)) return;
  for (const f of getTableConfig(t).foreignKeys) if (f.reference().foreignTable !== t) add(f.reference().foreignTable);
  tables.push(t);
};
for (const t of Object.values(schema)) if (is(t, PgTable) && t !== schema.taskProgress && t !== schema.taskEvents) add(t); // these two are newer than the old data

/** SQLite kept times as milliseconds, yes/no as 1/0 and lists as text. */
function convert(table: PgTable, row: Row): Row {
  const columns = Object.entries(getTableColumns(table));
  // The report times were different then, so only the start day is copied.
  if (table === schema.settings) return Object.fromEntries(columns.map(([key, c]) => [key, key === 'id' || key === 'goLive' ? row[c.name] : c.default]));
  const unknown = Object.keys(row).filter((k) => !columns.some(([, c]) => c.name === k));
  if (unknown.length) throw new Error(`${getTableConfig(table).name} has columns this version does not know: ${unknown.join(', ')}`);
  return Object.fromEntries(columns.map(([key, c]) => {
    const v = row[c.name] ?? null;
    if (v === null) return [key, null];
    if (c.columnType === 'PgTimestamp') return [key, new Date(v as number)];
    if (c.columnType === 'PgBoolean') return [key, Boolean(v)];
    if (c.columnType === 'PgJsonb') return [key, JSON.parse(v as string)];
    return [key, v];
  }));
}
const sorted = (rows: Row[]) => rows.map((r) => [JSON.stringify(r, Object.keys(r).sort()), r] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, r]) => ({ ...r }));

// All of it is read before the new database is opened: waiting for Wrangler would make the connection time out.
if (from === 'online') supabaseValues();
const data = tables.map((table) => ({ table, name: getTableConfig(table).name, rows: old.rows(getTableConfig(table).name).map((r) => convert(table, r)) }));
const fileIds = data.find((d) => d.table === schema.files)!.rows.map((r) => r.id as string);
const uploads: { id: string; content: Uint8Array }[] = [];
for (let i = 0; i < fileIds.length; i += 4) uploads.push(...await Promise.all(fileIds.slice(i, i + 4).map(async (id) => ({ id, content: await old.file(id) }))));

const target = from === 'online' ? await openSupabase() : openLocal();
const { db, close } = target;
try {
  if (from === 'local') await target.migrate();
  if ((await db.select({ id: schema.staff.id }).from(schema.staff).limit(1)).length) throw new Error('The new database already has accounts, so nothing was copied.');
  for (const { id, content } of uploads) {
    if (from === 'online') {
      await db.files.remove(id); // left by an earlier try
      await db.files.put(id, content);
    }
    if (!Buffer.from(await db.files.get(id) ?? []).equals(content)) throw new Error(`The file ${id} is not the same after copying.`);
  }

  await db.transaction(async (tx) => {
    // Supabase sends numbers back rounded to 15 digits. They are stored exactly, and must be compared exactly.
    await tx.execute(sql`set local extra_float_digits = 1`);
    for (const { table, name, rows } of data) {
      await tx.delete(table); // only the settings row that an unfinished setup can leave
      for (let i = 0; i < rows.length; i += 200) await tx.insert(table).values(rows.slice(i, i + 200) as InferInsertModel<typeof table>[]);
      const back = await tx.select().from(table) as Row[];
      if (!isDeepStrictEqual(sorted(back), sorted(rows))) throw new Error(`${name} is not the same after copying, so no rows were kept.`);
      console.log(`${name}: ${rows.length} rows, all the same`);
    }
  });
  console.log(`Copied, with ${uploads.length} files, all the same. The old data was not changed.`);
} finally {
  await close();
}
