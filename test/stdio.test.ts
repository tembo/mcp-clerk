import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';

const bundle = new URL('../dist/stdio.js', import.meta.url).pathname;

// Runs the built bundle under Node, the way `npx @tembo/mcp-clerk` does.
test.skipIf(!existsSync(bundle))('the published bundle serves MCP over stdio on Node', async () => {
	const transport = new StdioClientTransport({
		command: 'node',
		args: [bundle, '--read-only'],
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
