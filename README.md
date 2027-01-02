# DWMS

Daily Work Management System. Staff work their tasks, send three timed reports a day with their location, and add expenses and
advance requests. CEO, COO, Admin, Finance and managers read it all under Overview,
and can download it as Excel or PDF. Other people's expenses and advances are shown only to the CEO, Admin and Finance.
Only the CEO can send voice notes.

## Start on this computer

    npm install
    npm run db:setup -- --demo    # sample staff, PIN 1234 (the phone numbers are printed)
    npm run dev                   # http://localhost:5180

For real use run `npm run db:setup` without `--demo`: it asks for the Admin's name, phone and PIN. The Admin adds everyone else,
the first CEO included, and sets departments and report times on the Staff page. Once there is a CEO, only a CEO can change a CEO's
account or make someone CEO. If the CEO forgets the PIN, run `npm run ceo:pin` on this computer. The CEO can delete
anything, also an account with all its records. Admin can delete only accounts that have no records yet (otherwise switch them off).
Everyone else deletes only the tasks they gave and their own expenses of today. The data is kept in the folder `.data` on this computer
(`postgres/` and `files/`), separate from the live site, and new tables are added by themselves when the app starts. Only one program
can open it, so stop `npm run dev` before `npm run db:setup`.

If the Supabase values are filled in in `.env`, the app on this computer uses Supabase instead: the same data as the live site.

## Online (Supabase and Cloudflare)

The data is in a Supabase PostgreSQL database and uploads are in a private Supabase Storage bucket. The app itself runs on
Cloudflare Workers (`wrangler.jsonc`). Copy `.env.example` to `.env` and fill in the Supabase values, then:

- `npm run db:setup` makes the tables, the bucket and the first Admin of an empty database.
- `npm run deploy` adds new tables from `drizzle/` to Supabase, then puts the current version online. The keys go to Cloudflare as
  encrypted secrets, not in the code.
  `npm run deploy -- --preview` only uploads it, to try on Cloudflare at its own address with the live data.
- The site reaches the database through Cloudflare Hyperdrive (`hyperdrive` in `wrangler.jsonc`), which keeps its own copy of the
  database password. After changing the password in Supabase, also run `npx wrangler hyperdrive update <id> --origin-password <new>`.
- `npm run db:move -- online` copies the data from before Supabase (Cloudflare D1 and KV), once, into an empty Supabase database.

Every table has row level security without rules, so Supabase's public web address for tables shows nothing. Keep it on for new
tables (`.enableRLS()` in `src/db/schema.ts`). Supabase pauses free projects that are not used for about a week.

## Where things are

| Folder | What |
| --- | --- |
| `src/lib/rules.ts` | Deadlines, late/missed. Attendance is still recorded from the reports but not shown on any screen |
| `src/lib/work.ts` | Task, expense and advance choices, and amounts |
| `src/lib/geo.ts` | Usual place and the 2 km check |
| `src/lib/roles.ts` | Who may see and do what |
| `src/server/` | Everything that reads or changes data. Each function takes the signed-in person and checks their role |
| `src/server/summary.ts` | The report tables. Screen, Excel and PDF all use the same ones |
| `src/app/` | Screens. `actions.ts` is the only way screens change data, except uploads (`files/route.ts`) |
| `src/db/schema.ts` | Tables. After a change: `npm run db:generate` |

Uploads (photos, bills, voice notes, at most 8 MB each) are kept in the file store (`src/db/client.ts`), and are only served to people who may see
what they belong to.

Times use the clock of the server in `Asia/Kolkata` (`src/lib/time.ts`), never the phone's. Checks: `npm test`, `npm run typecheck`.
