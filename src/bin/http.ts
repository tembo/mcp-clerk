// Serves MCP over HTTP with Bun: `bun src/bin/http.ts`, or the Docker image.
import { createHttpHandler } from '../http';
import { VERSION } from '../server';

const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? '0.0.0.0';
const handler = createHttpHandler();

Bun.serve({ port, hostname, fetch: handler.fetch });

console.error(`mcp-clerk ${VERSION} listening on http://${hostname}:${port}/mcp`);
