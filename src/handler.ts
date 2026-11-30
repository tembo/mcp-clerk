// The default export platforms load as a fetch handler: Cloudflare Workers
// (wrangler.jsonc) and Vercel (scripts/build-vercel.ts bundles this file).
import { createHttpHandler } from './http';

const handler = createHttpHandler();

export default { fetch: handler.fetch };
