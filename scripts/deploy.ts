// Builds the app, adds new tables to Supabase and puts the app on Cloudflare:  npm run deploy
//   npm run deploy -- --preview   only uploads it, to try at its own address on Cloudflare. The live site stays as it is, but the data is the live data.
// Wrangler is used directly: the adapter's own deploy command also starts Cloudflare's runtime on this computer, which is not
// needed here and fails on Windows when the Visual C++ files are old.
import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { staff } from '../src/db/schema.ts';
import { openSupabase, supabaseValues } from './supabase.ts';

const { SUPABASE_URL, SUPABASE_SECRET_KEY } = supabaseValues();
const run = (command: string) => execSync(command, { stdio: 'inherit', env: { ...process.env, OPEN_NEXT_DEPLOY: 'true' } });

run('npx opennextjs-cloudflare build');
// The build copies .env into the app's code. The keys must not be there: they go up below as encrypted secrets.
const copied = '.open-next/cloudflare/next-env.mjs';
if (!existsSync(copied)) throw new Error(`${copied} was not found. Check where this version of the adapter puts the values of .env before deploying.`);
writeFileSync(copied, 'export const production = {};\nexport const development = {};\nexport const test = {};\n');

const { db, close } = await openSupabase(); // new tables before the new version, which may need them
const people = await db.select({ id: staff.id }).from(staff).limit(1);
await close();
if (!people.length) {
  console.error('Not deployed: Supabase has no accounts yet, so nobody could log in. Run "npm run db:move -- online" (or "npm run db:setup") first.');
  process.exit(1);
}

const folder = mkdtempSync(join(tmpdir(), 'dwms-'));
try {
  const file = join(folder, 'secrets.json');
  writeFileSync(file, JSON.stringify({ SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_BUCKET: process.env.SUPABASE_BUCKET || 'dwms-files' }), { mode: 0o600 });
  run(`npx wrangler ${process.argv.includes('--preview') ? 'versions upload --preview-alias test' : 'deploy'} --secrets-file "${file}"`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
