import type { ClerkClient } from '@clerk/backend';
import type { ToolAnnotations } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { ServerOptions, Toolset } from '../options';

export interface ToolContext {
	clerk: ClerkClient;
	options: ServerOptions;
}

export interface ToolDefinition<Schema extends z.ZodObject = z.ZodObject> {
	name: string;
	toolset: Toolset;
	title: string;
	description: string;
	inputSchema: Schema;
	annotations: ToolAnnotations & { readOnlyHint: boolean };
	/** Only registered when deletes are explicitly allowed. */
	deletes?: boolean;
	handler: (input: z.infer<Schema>, context: ToolContext) => Promise<unknown>;
}

export function defineTool<Schema extends z.ZodObject>(
	tool: ToolDefinition<Schema>
): ToolDefinition {
	return tool as unknown as ToolDefinition;
}

export const userId = z
	.string()
	.regex(/^user_[A-Za-z0-9]+$/, 'Must be a Clerk user ID like user_123')
	.describe('Clerk user ID (user_...). Use search_users to find it.');

export const reason = z
	.string()
	.trim()
	.min(3)
	.max(500)
	.describe('Why you are doing this. Recorded in the audit log.');
