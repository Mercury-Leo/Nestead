/**
 * Members only: the gate in front of a route that spends a shared allowance.
 *
 * Framework-agnostic like the routes it wraps. The browser sends the signed-in
 * person's access token, and the database, asked with that token, says whether
 * it belongs to someone in a family.
 */

export { bearer } from './bearer';
export { membersOnly, supabaseMembers } from './gate';
export type { MemberCheck, MemberError } from './gate';
