import { parseArgs } from 'node:util';

export const TOOLSETS = ['users', 'moderation'] as const;
export type Toolset = (typeof TOOLSETS)[number];

export const DEFAULT_TOOLSETS: readonly Toolset[] = ['users', 'moderation'];

export interface ServerOptions {
	toolsets: readonly Toolset[];
	readOnly: boolean;
	allowDelete: boolean;
	protectedUserIds: readonly string[];
	protectedOrgIds: readonly string[];
}

export interface CliOptions extends ServerOptions {
	secretKey: string;
}

export class OptionsError extends Error {}

type Env = Record<string, string | undefined>;

function list(value: string | undefined): string[] {
	return (value ?? '')
		.split(',')
		.map((item) => item.trim())
		.filter(Boolean);
}

function flag(cli: boolean | undefined, envValue: string | undefined): boolean {
	if (cli) return true;
	return ['1', 'true', 'yes'].includes(envValue?.trim().toLowerCase() ?? '');
}

export function parseToolsets(value: string | undefined): Toolset[] {
	const names = list(value);
	if (names.length === 0) return [...DEFAULT_TOOLSETS];
	if (names.includes('all')) return [...TOOLSETS];
	const unknown = names.filter((name) => !TOOLSETS.includes(name as Toolset));
	if (unknown.length > 0) {
		throw new OptionsError(
			`Unknown toolset: ${unknown.join(', ')}. Available: ${TOOLSETS.join(', ')}, all.`
		);
	}
	return [...new Set(names as Toolset[])];
}

/** Reads options from CLI flags, falling back to environment variables. */
export function parseCliOptions(argv: string[], env: Env): CliOptions {
	let values;
	try {
		({ values } = parseArgs({
			args: argv,
			strict: true,
			options: {
				toolsets: { type: 'string' },
				'read-only': { type: 'boolean' },
				'allow-delete': { type: 'boolean' },
				'protected-user-ids': { type: 'string' },
				'protected-org-ids': { type: 'string' },
			},
		}));
	} catch (error) {
		throw new OptionsError((error as Error).message);
	}

	const secretKey = env.CLERK_SECRET_KEY?.trim();
	if (!secretKey) {
		throw new OptionsError(
			'CLERK_SECRET_KEY is not set. Copy it from the Clerk Dashboard under API keys.'
		);
	}

	return {
		secretKey,
		toolsets: parseToolsets(values.toolsets ?? env.CLERK_MCP_TOOLSETS),
		readOnly: flag(values['read-only'], env.CLERK_MCP_READ_ONLY),
		allowDelete: flag(values['allow-delete'], env.CLERK_MCP_ALLOW_DELETE),
		protectedUserIds: list(
			values['protected-user-ids'] ?? env.CLERK_MCP_PROTECTED_USER_IDS
		),
		protectedOrgIds: list(
			values['protected-org-ids'] ?? env.CLERK_MCP_PROTECTED_ORG_IDS
		),
	};
}
