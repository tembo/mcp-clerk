import { z } from 'zod';
import { userDetails, userSummary } from '../format';
import { assertNotProtected } from '../policy';
import { defineTool, reason, userId } from './define';

const metadata = z
	.record(z.string(), z.unknown())
	.optional()
	.describe(
		'Keys to merge into the existing metadata. Set a key to null to remove it.'
	);

export const userTools = [
	defineTool({
		name: 'search_users',
		toolset: 'users',
		title: 'Search users',
		description:
			'Find users by email, phone, username, name or ID (partial matches), or list users in an organization. Returns a page of users plus the total count.',
		inputSchema: z.object({
			query: z
				.string()
				.optional()
				.describe('Text to match against emails, phone numbers, usernames, names and IDs.'),
			email_addresses: z
				.array(z.string())
				.max(100)
				.optional()
				.describe('Exact email addresses to match.'),
			organization_id: z
				.string()
				.optional()
				.describe('Only users who belong to this organization (org_...).'),
			order_by: z
				.enum([
					'-created_at',
					'+created_at',
					'-last_sign_in_at',
					'-last_active_at',
					'+email_address',
				])
				.default('-created_at'),
			limit: z.number().int().min(1).max(100).default(20),
			offset: z.number().int().min(0).default(0),
		}),
		annotations: { readOnlyHint: true, openWorldHint: false },
		async handler(input, { clerk }) {
			const result = await clerk.users.getUserList({
				query: input.query,
				emailAddress: input.email_addresses,
				organizationId: input.organization_id ? [input.organization_id] : undefined,
				orderBy: input.order_by,
				limit: input.limit,
				offset: input.offset,
			});
			return {
				total_count: result.totalCount,
				users: result.data.map(userSummary),
			};
		},
	}),

	defineTool({
		name: 'get_user',
		toolset: 'users',
		title: 'Get user',
		description:
			'Get one user in full: status (banned, locked), emails, phone numbers, connected accounts, metadata and organizations.',
		inputSchema: z.object({ user_id: userId }),
		annotations: { readOnlyHint: true, openWorldHint: false },
		async handler({ user_id }, { clerk }) {
			const [user, memberships] = await Promise.all([
				clerk.users.getUser(user_id),
				clerk.users.getOrganizationMembershipList({ userId: user_id, limit: 100 }),
			]);
			return userDetails(user, memberships.data);
		},
	}),

	defineTool({
		name: 'create_user',
		toolset: 'users',
		title: 'Create user',
		description:
			'Create a user. Needs at least one identifier your instance accepts (email address, phone number or username).',
		inputSchema: z.object({
			email_addresses: z.array(z.email()).optional(),
			phone_numbers: z.array(z.string()).optional(),
			username: z.string().optional(),
			first_name: z.string().optional(),
			last_name: z.string().optional(),
			external_id: z.string().optional(),
			password: z
				.string()
				.optional()
				.describe('Leave out to let the user set one, with skip_password_requirement.'),
			skip_password_requirement: z.boolean().optional(),
			public_metadata: metadata,
			private_metadata: metadata,
		}),
		annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
		async handler(input, { clerk }) {
			const user = await clerk.users.createUser({
				emailAddress: input.email_addresses,
				phoneNumber: input.phone_numbers,
				username: input.username,
				firstName: input.first_name,
				lastName: input.last_name,
				externalId: input.external_id,
				password: input.password,
				skipPasswordRequirement: input.skip_password_requirement,
				publicMetadata: input.public_metadata,
				privateMetadata: input.private_metadata,
			});
			return userSummary(user);
		},
	}),

	defineTool({
		name: 'update_user',
		toolset: 'users',
		title: 'Update user',
		description:
			"Update a user's profile fields. Fields you leave out stay unchanged. Use update_user_metadata for metadata.",
		inputSchema: z.object({
			user_id: userId,
			first_name: z.string().optional(),
			last_name: z.string().optional(),
			username: z.string().optional(),
			external_id: z.string().optional(),
			primary_email_address_id: z
				.string()
				.optional()
				.describe('ID of one of the user\'s existing email addresses (idn_...), from get_user.'),
			locale: z.string().optional(),
			timezone: z.string().optional(),
		}),
		annotations: {
			readOnlyHint: false,
			destructiveHint: false,
			idempotentHint: true,
			openWorldHint: false,
		},
		async handler({ user_id, ...input }, { clerk }) {
			const user = await clerk.users.updateUser(user_id, {
				firstName: input.first_name,
				lastName: input.last_name,
				username: input.username,
				externalId: input.external_id,
				primaryEmailAddressID: input.primary_email_address_id,
				locale: input.locale,
				timezone: input.timezone,
			});
			return userSummary(user);
		},
	}),

	defineTool({
		name: 'update_user_metadata',
		toolset: 'users',
		title: 'Update user metadata',
		description:
			"Merge keys into a user's public, private or unsafe metadata. Existing keys you leave out are kept; set a key to null to remove it.",
		inputSchema: z.object({
			user_id: userId,
			public_metadata: metadata,
			private_metadata: metadata,
			unsafe_metadata: metadata,
		}),
		annotations: {
			readOnlyHint: false,
			destructiveHint: false,
			idempotentHint: true,
			openWorldHint: false,
		},
		async handler({ user_id, ...input }, { clerk }) {
			const user = await clerk.users.updateUserMetadata(user_id, {
				publicMetadata: input.public_metadata,
				privateMetadata: input.private_metadata,
				unsafeMetadata: input.unsafe_metadata,
			});
			return {
				id: user.id,
				public_metadata: user.publicMetadata,
				private_metadata: user.privateMetadata,
				unsafe_metadata: user.unsafeMetadata,
			};
		},
	}),

	defineTool({
		name: 'delete_user',
		toolset: 'users',
		title: 'Delete user',
		description:
			'Permanently delete a user and all their data. This cannot be undone; prefer ban_user to stop someone signing in.',
		inputSchema: z.object({ user_id: userId, reason }),
		annotations: {
			readOnlyHint: false,
			destructiveHint: true,
			idempotentHint: true,
			openWorldHint: false,
		},
		deletes: true,
		async handler({ user_id }, context) {
			await assertNotProtected(user_id, context);
			await context.clerk.users.deleteUser(user_id);
			return { id: user_id, deleted: true };
		},
	}),
];
