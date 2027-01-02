// Sets a new PIN for a CEO who forgot it:  npm run ceo:pin
// Nobody can do this inside the app, not even an Admin. Here it works, because this computer has the keys of the database.
// It is the database the app uses: Supabase when DATABASE_URL is set in .env, otherwise the one on this computer
// (then stop "npm run dev" first: only one program can open it).
import { createInterface } from 'node:readline/promises';
import { connect, supabaseFiles } from '../src/db/client.ts';
import { openLocal } from '../src/db/local.ts';
import { isPin, normalPhone } from '../src/lib/pin.ts';
import { resetCeoPin } from '../src/server/people.ts';
import { supabaseValues } from './supabase.ts';

const online = Boolean(process.env.DATABASE_URL); // .env is read by supabase.ts
console.log(online ? 'This changes the PIN on the LIVE site.' : 'This changes the PIN in the database on this computer.');
const ask = createInterface({ input: process.stdin, output: process.stdout });
const phone = normalPhone(await ask.question("CEO's phone (10 digits): "));
const pin = (await ask.question('New 4-digit PIN: ')).trim();
ask.close();
if (!phone || !isPin(pin)) {
  console.error('Not changed: a 10-digit phone and a 4-digit PIN are needed.');
  process.exit(1);
}
const { db, close } = online ? await connect(supabaseValues().DIRECT_URL, supabaseFiles()) : openLocal();
try {
  const r = await resetCeoPin(db, phone, pin);
  if (r.ok) console.log(`Done. ${r.name} can log in with the new PIN.`);
  else { console.error(`Not changed: ${r.error}`); process.exitCode = 1; }
} finally {
  await close();
}
