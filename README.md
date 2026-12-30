# DWMS

Daily Work Management System. Staff work their tasks, send three timed reports a day with their location, and add expenses and
advance requests. CEO, COO, Admin, Finance and managers read it all under Overview,
and can download it as Excel or PDF.

## Start on this computer

    npm install
    npm run db:setup -- --demo    # sample staff, PIN 1234 (the phone numbers are printed)
    npm run dev                   # http://localhost:5180

For real use run `npm run db:setup` without `--demo`: it asks for the Admin's name, phone and PIN. The Admin adds everyone else,
the CEO included, and sets departments and report times on the Staff page. Without `DATABASE_URL` the data is kept in `.data/pg` on this computer. Stop `npm run dev` before
running `db:setup`, because only one program can open that database. New tables are added to it by themselves when the app starts.

## Online (Cloudflare Workers)

The app runs on Cloudflare (`wrangler.jsonc`, `open-next.config.ts`) and its data is in an online PostgreSQL database, reached
through Cloudflare Hyperdrive. Query caching must stay off there, or people would see old data.

1. Put the database address in `.env.online` as `DATABASE_URL=...`. Git and the app on this computer both ignore that file.
2. `npm run db:setup:online` makes the tables and the first Admin. Run it again after each update that adds a file in `drizzle/`.
3. `npm run deploy` puts the current version online.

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

Uploads (photos, bills, voice notes, at most 8 MB each) are kept in the database, and are only served to people who may see
what they belong to.

Times use the clock of the server in `Asia/Kolkata` (`src/lib/time.ts`), never the phone's. Checks: `npm test`, `npm run typecheck`.
