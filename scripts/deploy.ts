// Builds the app, adds new tables to the online database and puts the app on Cloudflare:  npm run deploy
// Wrangler is used directly: the adapter's own deploy command also starts Cloudflare's runtime on this computer, which is not
// needed here and fails on Windows when the Visual C++ files are old.
import { execSync } from 'node:child_process';

const run = (command: string) => execSync(command, { stdio: 'inherit', env: { ...process.env, OPEN_NEXT_DEPLOY: 'true' } });
run('npx opennextjs-cloudflare build');
run('npx wrangler d1 migrations apply dwms --remote'); // before the new version, which may need them
run('npx wrangler deploy');
