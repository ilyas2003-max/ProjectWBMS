// Takes the place of the database for one computer in the Cloudflare build, where it cannot run and would make the app too large.
const missing = () => { throw new Error('DATABASE_URL is not set.'); };
export const PGlite = { create: missing };
export const drizzle = missing;
export const migrate = missing;
