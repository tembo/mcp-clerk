import type { ClerkClient } from '@clerk/backend';
import { McpServer } from '@modelcontextprotocol/server';
import pkg from '../package.json' with { type: 'json' };
import { errorMessage } from './format';
import type { ServerOptions } from './options';
import { audit } from './policy';
import type { ToolDefinition } from './tools/define';
import { moderationTools } from './tools/moderation';
import { userTools } from './tools/users';

export const VERSION = pkg.version;

export const ALL_TOOLS: readonly ToolDefinition[] = [
	...userTools,
	...moderationTools,
];

/** The tools a server with these options exposes. */
export function selectTools(options: ServerOptions): ToolDefinition[] {
	return ALL_TOOLS.filter(
		(tool) =>
			options.toolsets.includes(tool.toolset) &&
			(!options.readOnly || tool.annotations.readOnlyHint) &&
			(!tool.deletes || options.allowDelete)
	);
}

export function createServer({
	clerk,
	options,
}: {
	clerk: ClerkClient;
	options: ServerOptions;
}): McpServer {
	const server = new McpServer({ name: 'mcp-clerk', version: VERSION });
	const context = { clerk, options };

	for (const tool of selectTools(options)) {
		server.registerTool(
			tool.name,
			{
				title: tool.title,
				description: tool.description,
				inputSchema: tool.inputSchema,
				annotations: { title: tool.title, ...tool.annotations },
			},
			async (input: Record<string, unknown>) => {
				const isWrite = !tool.annotations.readOnlyHint;
				const target = {
					tool: tool.name,
					userId: typeof input.user_id === 'string' ? input.user_id : undefined,
					reason: typeof input.reason === 'string' ? input.reason : undefined,
				};
				try {
					const result = await tool.handler(input, context);
					if (isWrite) audit({ ...target, outcome: 'ok' });
					return {
						content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
					};
				} catch (error) {
					const message = errorMessage(error);
					if (isWrite) audit({ ...target, outcome: 'error', error: message });
					return { isError: true, content: [{ type: 'text', text: message }] };
				}
			}
		);
	}

	return server;
}
