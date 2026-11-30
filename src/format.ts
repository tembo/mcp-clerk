import type { OrganizationMembership, User } from '@clerk/backend';
import { isClerkAPIResponseError } from '@clerk/backend/errors';

function iso(timestamp: number | null | undefined): string | null {
	return timestamp ? new Date(timestamp).toISOString() : null;
}

/** The fields an operator needs to identify a user and see their status. */
export function userSummary(user: User) {
	const primaryEmail = user.emailAddresses.find(
		(email) => email.id === user.primaryEmailAddressId
	);
	return {
		id: user.id,
		email: primaryEmail?.emailAddress ?? null,
		name: [user.firstName, user.lastName].filter(Boolean).join(' ') || null,
		username: user.username,
		external_id: user.externalId,
		banned: user.banned,
		locked: user.locked,
		created_at: iso(user.createdAt),
		last_sign_in_at: iso(user.lastSignInAt),
		last_active_at: iso(user.lastActiveAt),
	};
}

export function userDetails(
	user: User,
	memberships: readonly OrganizationMembership[]
) {
	return {
		...userSummary(user),
		first_name: user.firstName,
		last_name: user.lastName,
		email_addresses: user.emailAddresses.map((email) => ({
			id: email.id,
			email: email.emailAddress,
			verified: email.verification?.status === 'verified',
			primary: email.id === user.primaryEmailAddressId,
		})),
		phone_numbers: user.phoneNumbers.map((phone) => ({
			id: phone.id,
			phone_number: phone.phoneNumber,
			primary: phone.id === user.primaryPhoneNumberId,
		})),
		external_accounts: user.externalAccounts.map((account) => ({
			provider: account.provider,
			email: account.emailAddress,
		})),
		two_factor_enabled: user.twoFactorEnabled,
		password_enabled: user.passwordEnabled,
		locale: user.locale,
		timezone: user.timezone,
		updated_at: iso(user.updatedAt),
		public_metadata: user.publicMetadata,
		private_metadata: user.privateMetadata,
		unsafe_metadata: user.unsafeMetadata,
		organizations: memberships.map((membership) => ({
			id: membership.organization.id,
			name: membership.organization.name,
			slug: membership.organization.slug,
			role: membership.role,
		})),
	};
}

/** Turns a Clerk API error into the message Clerk wrote for humans. */
export function errorMessage(error: unknown): string {
	if (isClerkAPIResponseError(error)) {
		const details = error.errors
			.map((item) => item.longMessage ?? item.message)
			.join('; ');
		const retry = error.retryAfter
			? ` Retry after ${error.retryAfter} seconds.`
			: '';
		return `Clerk API error (HTTP ${error.status}): ${details || error.message}.${retry}`;
	}
	return error instanceof Error ? error.message : String(error);
}
