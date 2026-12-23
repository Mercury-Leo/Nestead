import type { Session } from './session';

/**
 * The headers for one of Nestead's own members-only routes (server/member):
 * the signed-in person's access token. The demo has no accounts, so no token,
 * and its dev server asks for none. Null when a real account has no token to
 * send, or its session cannot be refreshed: the route would only refuse.
 */
export async function memberHeaders(token: Session['token']): Promise<Record<string, string> | null> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (token === undefined) return headers;
  const value = await token().catch(() => null);
  return value === null ? null : { ...headers, authorization: `Bearer ${value}` };
}
