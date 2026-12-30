import type { NextConfig } from 'next';

const noLocal = './src/db/no-local.ts';
const cloudflare = process.env.DWMS_CLOUDFLARE === '1';

const config: NextConfig = {
  // The embedded database loads its own files from disk, so it must not be bundled. On Cloudflare it is left out.
  serverExternalPackages: cloudflare ? [] : ['@electric-sql/pglite'],
  turbopack: {
    root: import.meta.dirname,
    resolveAlias: cloudflare ? { '@electric-sql/pglite': noLocal, 'drizzle-orm/pglite': noLocal, 'drizzle-orm/pglite/migrator': noLocal } : {},
  },
};
export default config;
