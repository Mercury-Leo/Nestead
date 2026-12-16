import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * auth-js keeps a token refresh that failed, per refresh token, for a minute
 * (`REFRESH_FAILURE_COOLDOWN_MS`, GoTrueClient's `lastRefreshFailure`), and
 * answers every getSession() in that time with the same failure without
 * asking the server. So after a launch offline with an expired token, reads
 * kept failing for up to a minute once the connection came back, and the
 * offline banner stayed; the spec says the `online` event reads everything
 * again and the banner goes.
 *
 * auth-js offers no public way to end that wait: refreshSession() and
 * setSession() with the same refresh token meet the same cached failure, and
 * only a refresh that succeeds or a sign-out clears it. So this sets the
 * internal field back to null, which is what those do. Checked against
 * auth-js 2.116.0 (`refreshCooldown.test.ts` runs supabase-js itself); if a
 * later version drops the field, this does nothing and the wait is a minute
 * again.
 */
export function endRefreshCooldown(client: SupabaseClient): void {
  const auth = client.auth as unknown as { lastRefreshFailure?: unknown };
  if ('lastRefreshFailure' in auth) auth.lastRefreshFailure = null;
}

/**
 * Calls endRefreshCooldown() each time the browser comes back online. The
 * cache's reads after that event (`onComeBack()`, `../retry.ts`) reach auth-js
 * only after an await, so they find the cooldown over whichever listener runs
 * first. Returns a function that stops listening.
 */
export function endRefreshCooldownOnline(client: SupabaseClient, browser: EventTarget = window): () => void {
  const online = (): void => endRefreshCooldown(client);
  browser.addEventListener('online', online);
  return () => browser.removeEventListener('online', online);
}
