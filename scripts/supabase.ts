import { existsSync } from 'node:fs';
import { connect, supabaseFiles } from '../src/db/client.ts';

if (existsSync('.env')) process.loadEnvFile('.env');

const NEEDED = ['DATABASE_URL', 'DIRECT_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY'] as const;

/** The Supabase values from .env. Says which are missing, never what they contain. */
export function supabaseValues(): Record<(typeof NEEDED)[number], string> {
  const missing = NEEDED.filter((k) => !process.env[k] || /YOUR-/.test(process.env[k]!));
  if (missing.length) {
    console.error(`Not started: fill in ${missing.join(', ')} in the file .env. The file .env.example says where to find them.`);
    process.exit(1);
  }
  return Object.fromEntries(NEEDED.map((k) => [k, process.env[k]!])) as Record<(typeof NEEDED)[number], string>;
}

/** Supabase with its tables and the private bucket up to date. DIRECT_URL, because tables cannot be changed safely through the transaction pooler. */
export async function openSupabase() {
  const files = supabaseFiles();
  await files.prepare();
  const opened = await connect(supabaseValues().DIRECT_URL, files);
  await opened.migrate();
  return opened;
}
