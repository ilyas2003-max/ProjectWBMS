import type { NextConfig } from 'next';

const config: NextConfig = {
  // The embedded database loads its own files from disk, so it must not be bundled.
  serverExternalPackages: ['@electric-sql/pglite'],
  turbopack: { root: import.meta.dirname },
};
export default config;
