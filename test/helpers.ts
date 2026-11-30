import type { ClerkClient, User } from '@clerk/backend';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { mock } from 'bun:test';
import { DEFAULT_TOOLSETS, type ServerOptions } from '../src/options';
import { createServer } from '../src/server';

export function fakeUser(overrides: Partial<User> = {}): User {
	return {
		id: 'user_abc',
		firstName: 'Ada',
		lastName: 'Lovelace',
		username: null,
		externalId: null,
		banned: false,
		locked: false,
		createdAt: Date.UTC(2026, 0, 1),
		updatedAt: Date.UTC(2026, 0, 2),
		lastSignInAt: null,
		lastActiveAt: null,
		primaryEmailAddressId: 'idn_1',
		primaryPhoneNumberId: null,
		emailAddresses: [
			{ id: 'idn_1', emailAddress: 'ada@example.com', verification: { status: 'verified' } },
		],
		phoneNumbers: [],
		externalAccounts: [],
		twoFactorEnabled: false,
		passwordEnabled: true,
		locale: null,
		timezone: null,
		publicMetadata: {},
		privateMetadata: {},
		unsafeMetadata: {},
		...overrides,
	} as unknown as User;
}

const page = <T>(data: T[]) => ({ data, totalCount: data.length });

/** A Clerk client whose API calls are mocks, so tests can assert on them. */
export function fakeClerk() {
	return {
		users: {
			getUserList: mock(async () => page([fakeUser()])),
			getUser: mock(async (id: string) => fakeUser({ id })),
			getOrganizationMembershipList: mock(async () => page([] as unknown[])),
			createUser: mock(async () => fakeUser()),
			updateUser: mock(async (id: string) => fakeUser({ id })),
			updateUserMetadata: mock(async (id: string) => fakeUser({ id })),
			deleteUser: mock(async (id: string) => fakeUser({ id })),
			banUser: mock(async (id: string) => fakeUser({ id, banned: true })),
			unbanUser: mock(async (id: string) => fakeUser({ id, banned: false })),
			lockUser: mock(async (id: string) => fakeUser({ id, locked: true })),
			unlockUser: mock(async (id: string) => fakeUser({ id, locked: false })),
		},
		organizations: {
			getOrganizationMembershipList: mock(async () => page([] as unknown[])),
		},
		sessions: {
			getSessionList: mock(async () => page([] as { id: string }[])),
			revokeSession: mock(async (id: string) => ({ id, status: 'revoked' })),
		},
	};
}

export type FakeClerk = ReturnType<typeof fakeClerk>;

/** Connects a real MCP client to the server in-process over Streamable HTTP. */
export async function connect(
	clerk: FakeClerk,
	overrides: Partial<ServerOptions> = {}
) {
	const options: ServerOptions = {
		toolsets: DEFAULT_TOOLSETS,
		readOnly: false,
		allowDelete: false,
		protectedUserIds: [],
		protectedOrgIds: [],
		...overrides,
	};
	const handler = createMcpHandler(() =>
		createServer({ clerk: clerk as unknown as ClerkClient, options })
	);
	const client = new Client(
		{ name: 'test', version: '1.0.0' },
		{ versionNegotiation: { mode: 'auto' } }
	);
	await client.connect(
		new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
			fetch: (url, init) => handler.fetch(new Request(url.toString(), init)),
		})
	);

	return {
		async toolNames() {
			return (await client.listTools()).tools.map((tool) => tool.name).sort();
		},
		async call(name: string, args: Record<string, unknown>) {
			const result = await client.callTool({ name, arguments: args });
			const content = result.content as { type: string; text: string }[];
			const text = content[0]?.text ?? '';
			return {
				isError: result.isError === true,
				json: () => JSON.parse(text),
			};
		},
		async close() {
			await client.close();
			await handler.close();
		},
	};
}
