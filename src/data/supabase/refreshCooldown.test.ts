// @vitest-environment node
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endRefreshCooldown, endRefreshCooldownOnline } from './refreshCooldown';
import { requireSession } from './signedIn';

/**
 * auth-js keeps a failed token refresh for a minute and answers every
 * getSession() in that time with it, without asking the server. These run
 * supabase-js itself, with an expired session and a fetch that fails until
 * the test says the connection is back.
 */

const PROJECT = 'https://abcd.supabase.co';
const KEY = 'sb-abcd-auth-token';

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
  };
}

function device() {
  let connected = false;
  const storage = memoryStorage();
  const now = Math.floor(Date.now() / 1000);
  storage.setItem(
    KEY,
    JSON.stringify({ access_token: 'stale', token_type: 'bearer', expires_in: 3600, expires_at: now - 60, refresh_token: 'refresh', user: { id: 'user-1' } }),
  );
  const fetch = vi.fn(async (): Promise<Response> => {
    if (!connected) throw new TypeError('Failed to fetch');
    const user = { id: 'user-1', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' };
    const body = { access_token: 'fresh', token_type: 'bearer', expires_in: 3600, refresh_token: 'refresh-2', user };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  const client: SupabaseClient = createClient(PROJECT, 'publishable', {
    auth: { storage, storageKey: KEY, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch },
  });
  return {
    client,
    fetch,
    reconnect: () => {
      connected = true;
    },
  };
}

/** Lets supabase-js's offline refresh run out its retries (about 25 s) and fail. */
async function failOffline(client: SupabaseClient): Promise<void> {
  const answer = client.auth.getSession();
  await vi.advanceTimersByTimeAsync(40_000);
  expect((await answer).error?.name).toBe('AuthRetryableFetchError');
}

describe('the refresh cooldown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('auth-js answers with the failed refresh, without asking, for a minute after it', async () => {
    const { client, fetch, reconnect } = device();
    try {
      await failOffline(client);
      const asked = fetch.mock.calls.length;

      // The refresh failed about 25 s in; 30 s after that, the connection back, it is still the answer.
      reconnect();
      await vi.advanceTimersByTimeAsync(30_000);
      expect((await client.auth.getSession()).data.session).toBeNull();
      expect(fetch).toHaveBeenCalledTimes(asked);

      // Past the minute it asks again.
      await vi.advanceTimersByTimeAsync(30_000);
      expect((await client.auth.getSession()).data.session?.access_token).toBe('fresh');
      expect(fetch).toHaveBeenCalledTimes(asked + 1);
    } finally {
      await client.auth.dispose();
    }
  });

  it('is over at once when the browser comes back online: the next read refreshes and goes ahead', async () => {
    const { client, fetch, reconnect } = device();
    const browser = new EventTarget();
    const stop = endRefreshCooldownOnline(client, browser);
    try {
      await failOffline(client);
      const asked = fetch.mock.calls.length;

      reconnect();
      browser.dispatchEvent(new Event('online'));
      await expect(requireSession(client)).resolves.toBeUndefined();
      expect((await client.auth.getSession()).data.session?.access_token).toBe('fresh');
      expect(fetch).toHaveBeenCalledTimes(asked + 1);
    } finally {
      stop();
      await client.auth.dispose();
    }
  });

  it('endRefreshCooldown() does nothing to a client with no refresh failure to forget', () => {
    const { client } = device();
    expect(() => endRefreshCooldown(client)).not.toThrow();
    expect(() => endRefreshCooldown({ auth: {} } as unknown as SupabaseClient)).not.toThrow();
  });
});
