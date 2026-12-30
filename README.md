# DWMS

Daily Work Management System. Staff work their tasks, send three timed reports a day with their location, and add expenses and
advance requests. CEO, COO, Admin, Finance and managers read it all under Overview,
and can download it as Excel or PDF.

## Start on this computer

    npm install
    npm run db:setup -- --demo    # sample staff, PIN 1234 (the phone numbers are printed)
    npm run dev                   # http://localhost:5180

For real use run `npm run db:setup` without `--demo`: it asks for the Admin's name, phone and PIN. The Admin adds everyone else,
the CEO included, and sets departments and report times on the Staff page. The data is kept in the folder `.data` on this computer
(`dwms.db` and `files/`), separate from the live site. New tables are added by themselves when the app starts.

## Online (Cloudflare)

Everything runs on Cloudflare (`wrangler.jsonc`): the app on Workers, the data in the D1 database `dwms`, uploads in KV.

- `npm run deploy` puts the current version online. It first adds new tables from `drizzle/` to the online database.
- `npm run db:setup:online` makes the first Admin of an empty database.

In another Cloudflare account, first run `npx wrangler d1 create dwms` and `npx wrangler kv namespace create dwms-files`, and put
the two ids in `wrangler.jsonc`.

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
