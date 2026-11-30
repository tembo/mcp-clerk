import { type ClerkClient, createClerkClient } from '@clerk/backend';
import { createMcpHandler } from '@modelcontextprotocol/server';
import {
	OptionsError,
	readServerOptions,
	type ServerOptions,
	type Setting,
} from './options';
import { createServer, VERSION } from './server';

const SECRET_KEY = /^sk_(live|test)_[A-Za-z0-9]+$/;

/** `read-only` -> `x-clerk-mcp-read-only` */
export function headerName(setting: Setting): string {
	return `x-clerk-mcp-${setting}`;
}

class RequestError extends Error {
	constructor(
		readonly status: 400 | 401,
		message: string
	) {
		super(message);
	}
}

/**
 * The caller's Clerk secret key, from `Authorization: Bearer sk_...`. The server
 * keeps no key of its own: each request acts with the key it brings.
 */
function secretKeyFrom(request: Request): string {
	const match = /^Bearer\s+(\S+)$/i.exec(
		request.headers.get('authorization')?.trim() ?? ''
	);
	if (!match) {
		throw new RequestError(
			401,
			'Send your Clerk secret key in the Authorization header: "Bearer sk_live_..." or "Bearer sk_test_...".'
		);
	}
	const key = match[1]!;
	if (!SECRET_KEY.test(key)) {
		throw new RequestError(
			401,
			'The Authorization header must hold a Clerk secret key (sk_live_... or sk_test_...).'
		);
	}
	return key;
}

function optionsFrom(request: Request): ServerOptions {
	try {
		return readServerOptions(
			(setting) => request.headers.get(headerName(setting)) ?? undefined
		);
	} catch (error) {
		if (error instanceof OptionsError) {
			throw new RequestError(400, error.message);
		}
		throw error;
	}
}

function errorResponse(error: RequestError): Response {
	const headers = new Headers({ 'Cache-Control': 'no-store' });
	if (error.status === 401) {
		headers.set('WWW-Authenticate', 'Bearer realm="mcp-clerk"');
	}
	return Response.json(
		{ error: error.status === 401 ? 'unauthorized' : 'invalid_request', message: error.message },
		{ status: error.status, headers }
	);
}

export interface HttpHandlerOptions {
	/** Builds the Clerk client for a request's key. Tests pass a fake. */
	createClerk?: (secretKey: string) => ClerkClient;
}

/**
 * A web-standard `fetch` handler serving MCP at `/mcp`. Runs on Vercel,
 * Cloudflare Workers, Bun and anything else that speaks `Request`/`Response`.
 * Stateless: every request builds its own server from its own headers.
 */
export function createHttpHandler({
	createClerk = (secretKey) =>
		createClerkClient({ secretKey, userAgent: `mcp-clerk/${VERSION}` }),
}: HttpHandlerOptions = {}) {
	const mcp = createMcpHandler(({ requestInfo }) => {
		if (!requestInfo) throw new Error('mcp-clerk serves MCP over HTTP only here.');
		return createServer({
			clerk: createClerk(secretKeyFrom(requestInfo)),
			options: optionsFrom(requestInfo),
		});
	});

	async function fetch(request: Request): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (pathname === '/' && request.method === 'GET') {
			return Response.json({ name: 'mcp-clerk', version: VERSION, endpoint: '/mcp' });
		}
		if (pathname !== '/mcp') {
			return Response.json({ error: 'not_found' }, { status: 404 });
		}
		// Check the key and settings up front so a bad request gets a plain HTTP
		// error instead of a protocol error from inside the MCP handler.
		try {
			secretKeyFrom(request);
			optionsFrom(request);
		} catch (error) {
			if (error instanceof RequestError) return errorResponse(error);
			throw error;
		}
		return mcp.fetch(request);
	}

	return { fetch, close: () => mcp.close() };
}
