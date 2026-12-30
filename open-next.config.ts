import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// Read by next.config.ts, which "next build" loads after this.
process.env.DWMS_CLOUDFLARE = '1';

export default defineCloudflareConfig();
