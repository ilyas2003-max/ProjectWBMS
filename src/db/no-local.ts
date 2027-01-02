// Takes the place of the database for this computer in the Cloudflare build, where it cannot run and would make the app too large.
const missing = (): never => { throw new Error('DATABASE_URL is not set.'); };
export class PGlite { constructor() { missing(); } }
export const drizzle = missing;
export const migrate = missing;
