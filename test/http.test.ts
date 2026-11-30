import type { ClerkClient } from '@clerk/backend';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { Client as V1Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport as V1Transport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { createHttpHandler } from '../src/http';
import { fakeClerk } from './helpers';

const KEY = 'sk_test_abc123';

// Audit lines go to stderr; keep test output clean.
spyOn(console, 'error').mockImplementation(() => {});

type Handler = ReturnType<typeof createHttpHandler>;
let cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
	for (const close of cleanup) await close();
	cleanup = [];
});

function setup() {
	const clerk = fakeClerk();
	const createClerk = mock((_secretKey: string) => clerk as unknown as ClerkClient);
	const handler = createHttpHandler({ createClerk });
	cleanup.push(() => handler.close());
	return { clerk, createClerk, handler };
}

function post(handler: Handler, headers: Record<string, string>) {
	return handler.fetch(
		new Request('http://test.local/mcp', {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'application/json, text/event-stream',
				...headers,
			},
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
		})
	);
}

/** An MCP client of the current SDK, talking to the handler in-process. */
async function connect(handler: Handler, headers: Record<string, string>) {
	const client = new Client(
		{ name: 'test', version: '1.0.0' },
		{ versionNegotiation: { mode: 'auto' } }
	);
	await client.connect(
		new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
			requestInit: { headers },
			fetch: (url, init) => handler.fetch(new Request(url.toString(), init)),
		})
	);
	cleanup.unshift(() => client.close());
	return client;
}

const names = (tools: { name: string }[]) => tools.map((tool) => tool.name).sort();

describe('HTTP authentication', () => {
	test('rejects requests without a Clerk secret key', async () => {
		const { handler, createClerk } = setup();
		const attempts: Record<string, string>[] = [
			{},
			{ authorization: 'Basic abc' },
			{ authorization: 'Bearer pk_test_publishable' },
			{ authorization: 'Bearer sk_test_abc extra' },
		];
		for (const headers of attempts) {
			const response = await post(handler, headers);
			expect(response.status).toBe(401);
		}
		expect(createClerk).not.toHaveBeenCalled();
	});

	test("acts with the key from each request's Authorization header", async () => {
		const { handler, clerk, createClerk } = setup();
		const client = await connect(handler, { authorization: `Bearer ${KEY}` });
		const result = await client.callTool({
			name: 'ban_user',
			arguments: { user_id: 'user_spam', reason: 'Signup abuse' },
		});
		expect(result.isError).toBeFalsy();
		expect(createClerk).toHaveBeenCalledWith(KEY);
		expect(clerk.users.banUser).toHaveBeenCalledWith('user_spam');
	});

	test('never writes the secret key to the logs', async () => {
		const logged: unknown[] = [];
		const capture = (...args: unknown[]) => void logged.push(...args);
		const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
			spyOn(console, level).mockImplementation(capture)
		);
		try {
			const { handler, clerk } = setup();
			clerk.users.lockUser.mockImplementation(async () => {
				throw new Error('Clerk is down');
			});
			const client = await connect(handler, { authorization: `Bearer ${KEY}` });
			await client.callTool({
				name: 'ban_user',
				arguments: { user_id: 'user_spam', reason: 'Signup abuse' },
			});
			await client.callTool({
				name: 'lock_user',
				arguments: { user_id: 'user_spam', reason: 'Signup abuse' },
			});
			expect(logged.length).toBeGreaterThan(0);
			expect(JSON.stringify(logged)).not.toContain(KEY);
		} finally {
			for (const spy of spies) spy.mockRestore();
		}
	});
});

describe('HTTP settings headers', () => {
	test('X-Clerk-MCP-Read-Only exposes only tools that read', async () => {
		const { handler } = setup();
		const client = await connect(handler, {
			authorization: `Bearer ${KEY}`,
			'x-clerk-mcp-read-only': 'true',
		});
		expect(names((await client.listTools()).tools)).toEqual(['get_user', 'search_users']);
	});

	test('X-Clerk-MCP-Toolsets limits the tools', async () => {
		const { handler } = setup();
		const client = await connect(handler, {
			authorization: `Bearer ${KEY}`,
			'x-clerk-mcp-toolsets': 'users',
		});
		expect(names((await client.listTools()).tools)).not.toContain('ban_user');
	});

	test('X-Clerk-MCP-Protected-Org-Ids protects members of those organizations', async () => {
		const { handler, clerk } = setup();
		clerk.organizations.getOrganizationMembershipList.mockImplementation(async () => ({
			data: [{ id: 'orgmem_1' }],
			totalCount: 1,
		}));
		const client = await connect(handler, {
			authorization: `Bearer ${KEY}`,
			'x-clerk-mcp-protected-org-ids': 'org_team',
		});
		const result = await client.callTool({
			name: 'ban_user',
			arguments: { user_id: 'user_staff', reason: 'Accidental ban attempt' },
		});
		expect(result.isError).toBe(true);
		expect(clerk.users.banUser).not.toHaveBeenCalled();
	});

	test('rejects invalid settings before doing anything', async () => {
		const { handler, createClerk } = setup();
		const invalid: Record<string, string>[] = [
			{ 'x-clerk-mcp-read-only': 'maybe' },
			{ 'x-clerk-mcp-toolsets': 'billing' },
		];
		for (const headers of invalid) {
			const response = await post(handler, { authorization: `Bearer ${KEY}`, ...headers });
			expect(response.status).toBe(400);
		}
		expect(createClerk).not.toHaveBeenCalled();
	});
});

// Tembo Bots and many hosted agents connect with the 1.x SDK client.
test('works with MCP SDK 1.x clients', async () => {
	const { handler, clerk } = setup();
	const client = new V1Client({ name: 'v1-test', version: '1.0.0' });
	await client.connect(
		new V1Transport(new URL('http://test.local/mcp'), {
			requestInit: {
				headers: { authorization: `Bearer ${KEY}`, 'x-clerk-mcp-read-only': 'true' },
			},
			fetch: (url, init) => handler.fetch(new Request(url.toString(), init)),
		})
	);
	cleanup.unshift(() => client.close());

	expect(names((await client.listTools()).tools)).toEqual(['get_user', 'search_users']);
	const result = await client.callTool({ name: 'search_users', arguments: { query: 'ada' } });
	expect(result.isError).toBeFalsy();
	expect(clerk.users.getUserList).toHaveBeenCalledWith(
		expect.objectContaining({ query: 'ada' })
	);
});
