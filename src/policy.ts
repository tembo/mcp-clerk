import type { ToolContext } from './tools/define';

/**
 * Refuses destructive actions against protected users: those listed by ID and
 * members of protected organizations (for example, your own team).
 */
export async function assertNotProtected(
	userId: string,
	{ clerk, options }: ToolContext
): Promise<void> {
	if (options.protectedUserIds.includes(userId)) {
		throw new Error(`Refusing: ${userId} is a protected user.`);
	}
	for (const organizationId of options.protectedOrgIds) {
		const memberships =
			await clerk.organizations.getOrganizationMembershipList({
				organizationId,
				userId: [userId],
				limit: 1,
			});
		if (memberships.data.length > 0) {
			throw new Error(
				`Refusing: ${userId} is a member of protected organization ${organizationId}.`
			);
		}
	}
}

export interface AuditEvent {
	tool: string;
	userId?: string;
	reason?: string;
	outcome: 'ok' | 'error';
	error?: string;
}

/** Writes one JSON line per write action to stderr (stdout is the MCP channel). */
export function audit(event: AuditEvent): void {
	console.error(
		JSON.stringify({
			time: new Date().toISOString(),
			event: 'mcp_clerk.write',
			...event,
		})
	);
}
