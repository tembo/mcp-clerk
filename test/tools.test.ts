import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { connect, fakeClerk, fakeUser } from './helpers';

// Audit lines go to stderr; keep test output clean.
spyOn(console, 'error').mockImplementation(() => {});

let session: Awaited<ReturnType<typeof connect>> | undefined;
afterEach(async () => {
	await session?.close();
	session = undefined;
});

describe('tool selection', () => {
	test('default toolsets expose user and moderation tools but not delete', async () => {
		session = await connect(fakeClerk());
		expect(await session.toolNames()).toEqual([
			'ban_user',
			'create_user',
			'get_user',
			'lock_user',
			'revoke_user_sessions',
			'search_users',
			'unban_user',
			'unlock_user',
			'update_user',
			'update_user_metadata',
		]);
	});

	test('read-only exposes only tools that read', async () => {
		session = await connect(fakeClerk(), { readOnly: true });
		expect(await session.toolNames()).toEqual(['get_user', 'search_users']);
	});

	test('delete_user is only exposed when deletes are allowed', async () => {
		session = await connect(fakeClerk(), { allowDelete: true });
		expect(await session.toolNames()).toContain('delete_user');
	});

	test('toolsets limit which tools are exposed', async () => {
		session = await connect(fakeClerk(), { toolsets: ['moderation'] });
		expect(await session.toolNames()).toEqual([
			'ban_user',
			'lock_user',
			'revoke_user_sessions',
			'unban_user',
			'unlock_user',
		]);
	});
});

describe('moderation', () => {
	test('ban_user bans the user in Clerk', async () => {
		const clerk = fakeClerk();
		session = await connect(clerk);
		const result = await session.call('ban_user', {
			user_id: 'user_spam',
			reason: 'Signup abuse',
		});
		expect(result.isError).toBe(false);
		expect(clerk.users.banUser).toHaveBeenCalledWith('user_spam');
		expect(result.json()).toMatchObject({ id: 'user_spam', banned: true });
	});

	test('ban_user requires a reason', async () => {
		const clerk = fakeClerk();
		session = await connect(clerk);
		const result = await session.call('ban_user', { user_id: 'user_spam' });
		expect(result.isError).toBe(true);
		expect(clerk.users.banUser).not.toHaveBeenCalled();
	});

	test('protected users cannot be banned, locked, signed out or deleted', async () => {
		const clerk = fakeClerk();
		session = await connect(clerk, {
			protectedUserIds: ['user_founder'],
			allowDelete: true,
		});
		for (const tool of ['ban_user', 'lock_user', 'revoke_user_sessions', 'delete_user']) {
			const result = await session.call(tool, {
				user_id: 'user_founder',
				reason: 'Testing protection',
			});
			expect(result.isError).toBe(true);
		}
		expect(clerk.users.banUser).not.toHaveBeenCalled();
		expect(clerk.users.lockUser).not.toHaveBeenCalled();
		expect(clerk.sessions.getSessionList).not.toHaveBeenCalled();
		expect(clerk.users.deleteUser).not.toHaveBeenCalled();
	});

	test('members of a protected organization cannot be banned', async () => {
		const clerk = fakeClerk();
		clerk.organizations.getOrganizationMembershipList.mockImplementation(
			async () => ({ data: [{ id: 'orgmem_1' }], totalCount: 1 })
		);
		session = await connect(clerk, { protectedOrgIds: ['org_team'] });
		const result = await session.call('ban_user', {
			user_id: 'user_staff',
			reason: 'Accidental ban attempt',
		});
		expect(result.isError).toBe(true);
		expect(clerk.organizations.getOrganizationMembershipList).toHaveBeenCalledWith({
			organizationId: 'org_team',
			userId: ['user_staff'],
			limit: 1,
		});
		expect(clerk.users.banUser).not.toHaveBeenCalled();
	});

	test('users outside protected organizations can be banned', async () => {
		const clerk = fakeClerk();
		session = await connect(clerk, { protectedOrgIds: ['org_team'] });
		const result = await session.call('ban_user', {
			user_id: 'user_spam',
			reason: 'Signup abuse',
		});
		expect(result.isError).toBe(false);
		expect(clerk.users.banUser).toHaveBeenCalledWith('user_spam');
	});

	test('revoke_user_sessions revokes every active session across pages', async () => {
		const clerk = fakeClerk();
		const ids = Array.from({ length: 150 }, (_, index) => ({ id: `sess_${index}` }));
		clerk.sessions.getSessionList.mockImplementation(async (params?: unknown) => {
			const { offset, limit } = params as { offset: number; limit: number };
			const data = ids.slice(offset, offset + limit);
			return { data, totalCount: ids.length };
		});
		session = await connect(clerk);
		const result = await session.call('revoke_user_sessions', {
			user_id: 'user_spam',
			reason: 'Compromised account',
		});
		expect(result.json()).toEqual({ id: 'user_spam', revoked_sessions: 150 });
		expect(clerk.sessions.revokeSession).toHaveBeenCalledTimes(150);
		expect(clerk.sessions.revokeSession).toHaveBeenCalledWith('sess_149');
	});

	test('Clerk API failures come back as tool errors', async () => {
		const clerk = fakeClerk();
		clerk.users.banUser.mockImplementation(async () => {
			throw new Error('network down');
		});
		session = await connect(clerk);
		const result = await session.call('ban_user', {
			user_id: 'user_spam',
			reason: 'Signup abuse',
		});
		expect(result.isError).toBe(true);
	});
});

describe('users', () => {
	test('search_users passes filters to Clerk and returns the total', async () => {
		const clerk = fakeClerk();
		session = await connect(clerk);
		const result = await session.call('search_users', {
			query: 'ada',
			organization_id: 'org_1',
			limit: 5,
		});
		expect(clerk.users.getUserList).toHaveBeenCalledWith(
			expect.objectContaining({
				query: 'ada',
				organizationId: ['org_1'],
				limit: 5,
				offset: 0,
			})
		);
		expect(result.json()).toMatchObject({
			total_count: 1,
			users: [{ id: 'user_abc', email: 'ada@example.com' }],
		});
	});

	test('get_user includes the organizations the user belongs to', async () => {
		const clerk = fakeClerk();
		clerk.users.getUser.mockImplementation(async (id: string) =>
			fakeUser({ id, banned: true })
		);
		clerk.users.getOrganizationMembershipList.mockImplementation(async () => ({
			data: [
				{ role: 'org:admin', organization: { id: 'org_1', name: 'Acme', slug: 'acme' } },
			],
			totalCount: 1,
		}));
		session = await connect(clerk);
		const result = await session.call('get_user', { user_id: 'user_abc' });
		expect(result.json()).toMatchObject({
			id: 'user_abc',
			banned: true,
			organizations: [{ id: 'org_1', role: 'org:admin' }],
		});
	});

	test('rejects IDs that are not Clerk user IDs before calling Clerk', async () => {
		const clerk = fakeClerk();
		session = await connect(clerk);
		const result = await session.call('get_user', { user_id: 'ada@example.com' });
		expect(result.isError).toBe(true);
		expect(clerk.users.getUser).not.toHaveBeenCalled();
	});
});
