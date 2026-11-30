// Runs the built bundles under Node, the way users run them. `bun run test`
// builds them first; each test skips if its bundle is missing.
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';

const stdioBundle = new URL('../dist/stdio.js', import.meta.url).pathname;
const vercelBundle = new URL('../.vercel/output/functions/mcp.func/index.mjs', import.meta.url)
	.pathname;

// `npx @tembo/mcp-clerk` runs this file.
test.skipIf(!existsSync(stdioBundle))('the npm bundle serves MCP over stdio on Node', async () => {
	const transport = new StdioClientTransport({
		command: 'node',
		args: [stdioBundle, '--read-only'],
		env: { PATH: process.env.PATH ?? '', CLERK_SECRET_KEY: 'sk_test_unused' },
		stderr: 'ignore',
	});
	const client = new Client(
		{ name: 'test', version: '1.0.0' },
		{ versionNegotiation: { mode: 'auto' } }
	);
	await client.connect(transport);
	try {
		const { tools } = await client.listTools();
		expect(tools.map((tool) => tool.name).sort()).toEqual(['get_user', 'search_users']);
	} finally {
		await client.close();
	}
});

// Vercel loads this file in its Node runtime and calls its default export's fetch.
test.skipIf(!existsSync(vercelBundle))('the Vercel bundle serves MCP on Node', async () => {
	const script = `
		const { default: fn } = await import(${JSON.stringify(vercelBundle)});
		const call = (headers, method) => fn.fetch(new Request('https://example.vercel.app/mcp', {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {
				protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'node', version: '1' },
			} }),
		}));
		const unauthorized = await call({}, 'initialize');
		const initialized = await call({ authorization: 'Bearer sk_test_unused' }, 'initialize');
		const body = await initialized.text();
		const message = JSON.parse(body.startsWith('{') ? body : body.split('\\n').find((line) => line.startsWith('data: ')).slice(6));
		console.log(JSON.stringify({ unauthorized: unauthorized.status, server: message.result.serverInfo.name }));
	`;
	const proc = Bun.spawn(['node', '--input-type=module', '-e', script], { stderr: 'pipe' });
	const output = await new Response(proc.stdout).text();
	expect(await proc.exited).toBe(0);
	const result = JSON.parse(output);
	expect(result.unauthorized).toBe(401);
	expect(result.server).toBe('mcp-clerk');
});
