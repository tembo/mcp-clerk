import { describe, expect, test } from 'bun:test';
import { OptionsError, parseCliOptions } from '../src/options';

const env = { CLERK_SECRET_KEY: 'sk_test_123' };

describe('parseCliOptions', () => {
	test('requires a Clerk secret key', () => {
		expect(() => parseCliOptions([], {})).toThrow(OptionsError);
	});

	test('defaults to users and moderation with writes on and deletes off', () => {
		expect(parseCliOptions([], env)).toEqual({
			secretKey: 'sk_test_123',
			toolsets: ['users', 'moderation'],
			readOnly: false,
			allowDelete: false,
			protectedUserIds: [],
			protectedOrgIds: [],
		});
	});

	test('reads settings from environment variables', () => {
		const options = parseCliOptions([], {
			...env,
			CLERK_MCP_TOOLSETS: 'moderation',
			CLERK_MCP_READ_ONLY: 'true',
			CLERK_MCP_PROTECTED_ORG_IDS: 'org_a, org_b',
		});
		expect(options.toolsets).toEqual(['moderation']);
		expect(options.readOnly).toBe(true);
		expect(options.protectedOrgIds).toEqual(['org_a', 'org_b']);
	});

	test('flags override environment variables', () => {
		const options = parseCliOptions(
			['--toolsets', 'users', '--protected-user-ids', 'user_1'],
			{ ...env, CLERK_MCP_TOOLSETS: 'moderation', CLERK_MCP_PROTECTED_USER_IDS: 'user_2' }
		);
		expect(options.toolsets).toEqual(['users']);
		expect(options.protectedUserIds).toEqual(['user_1']);
	});

	test('"all" enables every toolset', () => {
		expect(parseCliOptions(['--toolsets', 'all'], env).toolsets).toEqual([
			'users',
			'moderation',
		]);
	});

	test('on/off settings accept true/false and reject anything else', () => {
		expect(parseCliOptions([], { ...env, CLERK_MCP_READ_ONLY: 'false' }).readOnly).toBe(false);
		expect(parseCliOptions([], { ...env, CLERK_MCP_ALLOW_DELETE: '1' }).allowDelete).toBe(true);
		// A typo must not silently leave read-only mode off.
		expect(() => parseCliOptions([], { ...env, CLERK_MCP_READ_ONLY: 'ture' })).toThrow(
			OptionsError
		);
	});

	test('rejects unknown toolsets and flags', () => {
		expect(() => parseCliOptions(['--toolsets', 'billing'], env)).toThrow(OptionsError);
		expect(() => parseCliOptions(['--nope'], env)).toThrow(OptionsError);
	});
});
