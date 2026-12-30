// Prepares the database: creates or updates the tables, then the first Admin account. The Admin adds everyone else.
//   npm run db:setup            asks for the Admin's name, phone and PIN
//   npm run db:setup -- --demo  sample staff and reports, only for the database on this computer
//   npm run db:setup:online     the same as the first, for the database of the live site
import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { openLocal } from '../src/db/local.ts';
import { departments, settings, staff } from '../src/db/schema.ts';
import { hashPin, isPin, normalPhone } from '../src/lib/pin.ts';
import type { Role, Viewer } from '../src/lib/roles.ts';
import { addDays, localTime } from '../src/lib/time.ts';
import { submitReport } from '../src/server/reports.ts';

const today = localTime(new Date()).day;
if (process.argv.includes('--online')) {
  await setUpOnline();
  process.exit();
}

const demo = process.argv.includes('--demo');
const { db, migrate, close } = openLocal();
try {
  await migrate();
  const people = await db.select({ id: staff.id }).from(staff).limit(1);
  await db.insert(settings).values({ goLive: demo ? addDays(today, -6) : today }).onConflictDoNothing();

  if (people.length) console.log('Tables are up to date. Accounts already exist, so nothing was added.');
  else if (demo) await addDemo();
  else {
    await db.insert(staff).values({ ...await askAdmin(), role: 'admin' });
    console.log('Ready. Start the app with: npm run dev');
  }
} finally {
  close();
}

async function askAdmin() {
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  const name = (await ask.question("Admin's name: ")).trim();
  const phone = normalPhone(await ask.question('Phone (10 digits): '));
  const pin = (await ask.question('4-digit PIN: ')).trim();
  ask.close();
  if (!name || !phone || !isPin(pin)) throw new Error('Not saved: a name, a 10-digit phone and a 4-digit PIN are needed.');
  return { name, phone, pinHash: await hashPin(pin) };
}

/** Through Wrangler, which is signed in to the Cloudflare account. Never touches a site that already has accounts. */
async function setUpOnline() {
  const wrangler = (...args: string[]) => execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const query = (command: string) => JSON.parse(wrangler('execute', 'dwms', '--remote', '--json', '--command', command))[0].results;
  wrangler('migrations', 'apply', 'dwms', '--remote');
  query(`insert into settings (go_live) values ('${today}') on conflict do nothing`);
  if (query('select 1 from staff limit 1').length) return console.log('Tables are up to date. Accounts already exist, so nothing was added.');
  const { name, phone, pinHash } = await askAdmin();
  query(`insert into staff (id, name, phone, pin_hash, role, created_at)
    values ('${crypto.randomUUID()}', '${name.replaceAll("'", "''")}', '${phone}', '${pinHash}', 'admin', ${Date.now()})`);
  console.log('Ready. This Admin can now log in to the live site.');
}

async function addDemo() {
  const [sales, factory] = await db.insert(departments).values([{ name: 'Sales' }, { name: 'Factory' }]).returning();
  const pinHash = await hashPin('1234');
  const start = new Date(`${addDays(today, -6)}T00:00:00+05:30`);
  const list: [string, string, Role, string | null][] = [
    ['Demo CEO', '9000000001', 'ceo', null], ['Demo Finance', '9000000002', 'finance', null],
    ['Demo Manager', '9000000003', 'manager', sales.id], ['Demo Staff A', '9000000004', 'staff', sales.id],
    ['Demo Staff B', '9000000005', 'staff', factory.id],
    ['Demo Admin', '9000000006', 'admin', null],
  ];
  const team: Viewer[] = [];
  for (const [name, phone, role, departmentId] of list) {
    const [p] = await db.insert(staff).values({ name, phone, role, departmentId, pinHash, createdAt: start }).returning();
    team.push({ id: p.id, name, role, departmentId });
  }
  const office = { lat: 10.976, lng: 76.2254 };
  const visit = { lat: 11.0168, lng: 76.2 };
  const place = async (p: { lat: number }) => (p.lat === office.lat ? 'Perinthalmanna, Malappuram, 679322' : 'Client site, Malappuram');
  const reporting = team.filter((v) => v.role !== 'ceo' && v.role !== 'admin');
  for (let back = 6; back >= 1; back--) {
    const day = addDays(today, -back);
    for (const [i, v] of reporting.entries()) {
      const away = back === 1 && i === 2;
      const morning = (back + i) % 5 === 0 ? '10:25' : '09:05';
      const send = (slot: 'morning' | 'afternoon' | 'closing', hm: string, text: string, at = office) => submitReport(
        db, v, { slot, text, location: at, reason: at === visit ? 'Client site visit' : undefined }, new Date(`${day}T${hm}:00+05:30`), place);
      if ((back + i) % 6 === 0) continue;
      await send('morning', morning, 'Plan for today: follow up open quotations and visit one client.');
      await send('afternoon', '17:20', 'Met the client and shared the revised quotation.', away ? visit : office);
      if ((back + i) % 3) await send('closing', '20:45', 'Two tasks finished. One quotation is pending for tomorrow.');
    }
  }
  console.log('Demo data added. Sign in with 9000000006 (Admin), 9000000001 (CEO), 9000000002 (Finance), 9000000003 (Manager) or 9000000004 (Staff). PIN 1234.');
}
