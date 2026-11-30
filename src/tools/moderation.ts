import { z } from 'zod';
import { userSummary } from '../format';
import { assertNotProtected } from '../policy';
import { defineTool, reason, userId } from './define';

const reversible = {
	readOnlyHint: false,
	destructiveHint: true,
	idempotentHint: true,
	openWorldHint: false,
} as const;

const restoring = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
} as const;

export const moderationTools = [
	defineTool({
		name: 'ban_user',
		toolset: 'moderation',
		title: 'Ban user',
		description:
			'Ban a user: signs them out of every session and blocks them from signing in until unbanned. Reversible with unban_user.',
		inputSchema: z.object({ user_id: userId, reason }),
		annotations: reversible,
		async handler({ user_id }, context) {
			await assertNotProtected(user_id, context);
			return userSummary(await context.clerk.users.banUser(user_id));
		},
	}),

	defineTool({
		name: 'unban_user',
		toolset: 'moderation',
		title: 'Unban user',
		description: 'Lift a ban so the user can sign in again.',
		inputSchema: z.object({ user_id: userId }),
		annotations: restoring,
		async handler({ user_id }, { clerk }) {
			return userSummary(await clerk.users.unbanUser(user_id));
		},
	}),

	defineTool({
		name: 'lock_user',
		toolset: 'moderation',
		title: 'Lock user',
		description:
			"Lock a user so they can't sign in until the lock expires (set in Clerk's attack protection settings) or unlock_user is called. Requires user lockout to be enabled in Clerk.",
		inputSchema: z.object({ user_id: userId, reason }),
		annotations: reversible,
		async handler({ user_id }, context) {
			await assertNotProtected(user_id, context);
			return userSummary(await context.clerk.users.lockUser(user_id));
		},
	}),

	defineTool({
		name: 'unlock_user',
		toolset: 'moderation',
		title: 'Unlock user',
		description: 'Remove a lock so the user can sign in again.',
		inputSchema: z.object({ user_id: userId }),
		annotations: restoring,
		async handler({ user_id }, { clerk }) {
			return userSummary(await clerk.users.unlockUser(user_id));
		},
	}),

	defineTool({
		name: 'revoke_user_sessions',
		toolset: 'moderation',
		title: 'Sign user out everywhere',
		description:
			'Revoke every active session for a user, signing them out on all devices. They can sign in again unless banned or locked.',
		inputSchema: z.object({ user_id: userId, reason }),
		annotations: reversible,
		async handler({ user_id }, context) {
			await assertNotProtected(user_id, context);
			const { sessions } = context.clerk;
			const sessionIds: string[] = [];
			for (let offset = 0; ; offset += 100) {
				const page = await sessions.getSessionList({
					userId: user_id,
					status: 'active',
					limit: 100,
					offset,
				});
				sessionIds.push(...page.data.map((session) => session.id));
				if (page.data.length < 100) break;
			}
			await Promise.all(sessionIds.map((id) => sessions.revokeSession(id)));
			return { id: user_id, revoked_sessions: sessionIds.length };
		},
	}),
];
