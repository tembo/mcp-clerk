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

/** Parses an on/off setting. Unset means off; anything unrecognized is an error. */
function flag(name: string, value: string | undefined): boolean {
	const normalized = value?.trim().toLowerCase() ?? '';
	if (['', '0', 'false', 'no'].includes(normalized)) return false;
	if (['1', 'true', 'yes'].includes(normalized)) return true;
	throw new OptionsError(`${name} must be true or false, not "${value}".`);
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

/** The settings every way of running the server accepts, by their flag name. */
export const SETTINGS = [
	'toolsets',
	'read-only',
	'allow-delete',
	'protected-user-ids',
	'protected-org-ids',
] as const;
export type Setting = (typeof SETTINGS)[number];

/**
 * Builds server options from named settings: CLI flags and environment variables
 * for stdio, request headers for HTTP. `get` returns the raw value or undefined.
 */
export function readServerOptions(
	get: (setting: Setting) => string | undefined
): ServerOptions {
	return {
		toolsets: parseToolsets(get('toolsets')),
		readOnly: flag('read-only', get('read-only')),
		allowDelete: flag('allow-delete', get('allow-delete')),
		protectedUserIds: list(get('protected-user-ids')),
		protectedOrgIds: list(get('protected-org-ids')),
	};
}

/** `read-only` -> `CLERK_MCP_READ_ONLY` */
export function envName(setting: Setting): string {
	return `CLERK_MCP_${setting.toUpperCase().replaceAll('-', '_')}`;
}

/** Reads options from CLI flags, falling back to environment variables. */
export function parseCliOptions(argv: string[], env: Env): CliOptions {
	let values: Partial<Record<Setting, string | boolean>>;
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
		...readServerOptions((setting) => {
			const value = values[setting];
			if (value === true) return 'true';
			return typeof value === 'string' ? value : env[envName(setting)];
		}),
	};
}
