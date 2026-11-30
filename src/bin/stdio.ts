#!/usr/bin/env node
import { createClerkClient } from '@clerk/backend';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { OptionsError, parseCliOptions, TOOLSETS } from '../options';
import { createServer, selectTools, VERSION } from '../server';

const HELP = `mcp-clerk ${VERSION}: MCP server for the Clerk Backend API

Usage: CLERK_SECRET_KEY=sk_... mcp-clerk [options]

Options (each also reads the environment variable shown):
  --toolsets <list>            Comma-separated: ${TOOLSETS.join(', ')}, all
                               (default: users,moderation)   CLERK_MCP_TOOLSETS
  --read-only                  Only expose tools that read     CLERK_MCP_READ_ONLY
  --allow-delete               Expose tools that delete data   CLERK_MCP_ALLOW_DELETE
  --protected-user-ids <list>  Users that can't be banned, locked, signed out or deleted
                                                               CLERK_MCP_PROTECTED_USER_IDS
  --protected-org-ids <list>   Same, for every member of these organizations
                                                               CLERK_MCP_PROTECTED_ORG_IDS
  --help, --version
`;

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
	process.stdout.write(HELP);
	process.exit(0);
}
if (argv.includes('--version')) {
	process.stdout.write(`${VERSION}\n`);
	process.exit(0);
}

let options;
try {
	options = parseCliOptions(argv, process.env);
} catch (error) {
	if (!(error instanceof OptionsError)) throw error;
	console.error(`mcp-clerk: ${error.message}\nRun mcp-clerk --help for usage.`);
	process.exit(1);
}

const clerk = createClerkClient({
	secretKey: options.secretKey,
	userAgent: `mcp-clerk/${VERSION}`,
});

serveStdio(() => createServer({ clerk, options }));

console.error(
	`mcp-clerk ${VERSION} ready on stdio: ${selectTools(options).length} tools (${options.toolsets.join(', ')}${options.readOnly ? ', read-only' : ''})`
);
