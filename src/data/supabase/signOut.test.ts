import { AuthRetryableFetchError, createClient } from '@supabase/supabase-js';
import type { AuthChangeEvent, Session, SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '../types';
import { createSupabaseAccount } from './supabaseAccount';
import { forgetStoredSession, storedUserId } from './supabaseClient';
import { TOKEN_TIMEOUT_MS } from './timeLimits';

/**
 * Account.signOut() when auth-js cannot reach the server. auth-js's own
 * signOut() first loads the session, which refreshes an expired access token;
 * offline that refresh fails and signOut() returns its error before removing
 * anything, so the person stayed signed in. The adapter ends the session on
 * the device itself within TOKEN_TIMEOUT_MS, and keeps it ended.
 */

type Answer = { error: Error | null };

/** A stand-in auth client: signOut() answers as `signOut` says, getSession() when the test says. */
function standIn(signOut: () => Promise<Answer>) {
  let emit: (event: AuthChangeEvent, session: Session | null) => void = () => undefined;
  let answerSession: (session: Session | null) => void = () => undefined;
  const auth = {
    getSession: () =>
      new Promise<{ data: { session: Session | null }; error: null }>((resolve) => {
        answerSession = (session) => resolve({ data: { session }, error: null });
      }),
    onAuthStateChange: (callback: typeof emit) => {
      emit = callback;
      return { data: { subscription: { unsubscribe: () => undefined } } };
    },
    signOut: vi.fn(signOut),
    signInWithPassword: vi.fn(async () => ({ data: {}, error: null })),
    signUp: vi.fn(async () => ({ data: { session: null }, error: null })),
  };
  return {
    client: { auth } as unknown as SupabaseClient,
    signOut: auth.signOut,
    signInWithPassword: auth.signInWithPassword,
    signUp: auth.signUp,
    emit: (event: AuthChangeEvent, session: Session | null) => emit(event, session),
    answerSession: (session: Session | null) => answerSession(session),
  };
}

const session = (id: string): Session => ({ user: { id } }) as Session;
const offline = (): Promise<Answer> => Promise.resolve({ error: new AuthRetryableFetchError('Failed to fetch', 0) });

/** An account over `client` on a device that holds user-1's session until `forget` removes it, or `hold()` stores one. */
async function watching(client: SupabaseClient) {
  const seen: Array<string | null> = [];
  let held: string | null = 'user-1';
  const forget = vi.fn(() => {
    held = null;
  });
  const account = createSupabaseAccount(client, () => held, () => false, forget);
  account.watchUser((userId) => seen.push(userId));
  await Promise.resolve();
  return {
    account,
    seen,
    forget,
    hold: (userId: string) => {
      held = userId;
    },
  };
}

/** Lets promise callbacks queued by a sign-out run. */
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

describe('signOut on Supabase', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ends the session on the device when auth-js cannot reach the server', async () => {
    const fake = standIn(offline);
    const { account, seen, forget } = await watching(fake.client);

    await account.signOut();
    await flush();

    expect(forget).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(['user-1', null]);
    // Once auth-js gave up, it is asked again, now with nothing stored, so it tells other tabs.
    expect(fake.signOut).toHaveBeenCalledTimes(2);
  });

  it(`ends it after TOKEN_TIMEOUT_MS when auth-js has not answered`, async () => {
    vi.useFakeTimers();
    const fake = standIn(() => new Promise<Answer>(() => undefined));
    const { account, seen, forget } = await watching(fake.client);

    const signingOut = account.signOut();
    await vi.advanceTimersByTimeAsync(TOKEN_TIMEOUT_MS - 1);
    expect(forget).not.toHaveBeenCalled();
    expect(seen).toEqual(['user-1']);

    await vi.advanceTimersByTimeAsync(1);
    await signingOut;
    expect(forget).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(['user-1', null]);
  });

  it('leaves a sign-out auth-js finished to auth-js', async () => {
    let fake: ReturnType<typeof standIn> | null = null;
    fake = standIn(async () => {
      fake?.emit('SIGNED_OUT', null);
      return { error: null };
    });
    const { account, seen, forget } = await watching(fake.client);

    await account.signOut();
    await flush();

    expect(forget).not.toHaveBeenCalled();
    expect(seen).toEqual(['user-1', null]);
    expect(fake.signOut).toHaveBeenCalledTimes(1);
  });

  it('signs out again, rather than back in, when a refresh writes the session back after a sign-out ended here', async () => {
    const fake = standIn(offline);
    const { account, seen, hold } = await watching(fake.client);
    await account.signOut();
    await flush();
    fake.signOut.mockClear();

    hold('user-1');
    fake.emit('TOKEN_REFRESHED', session('user-1'));
    fake.answerSession(session('user-1'));
    await flush();

    expect(seen).toEqual(['user-1', null]);
    expect(fake.signOut).toHaveBeenCalledTimes(2);
  });

  it("leaves another tab's refresh to that tab when this device holds no session", async () => {
    const fake = standIn(offline);
    const { account, seen } = await watching(fake.client);
    await account.signOut();
    await flush();
    fake.signOut.mockClear();

    fake.emit('TOKEN_REFRESHED', session('user-1'));

    expect(seen).toEqual(['user-1', null]);
    expect(fake.signOut).not.toHaveBeenCalled();
  });

  it('reports a new sign-in after it as usual, and the refreshes that follow', async () => {
    const fake = standIn(offline);
    const { account, seen } = await watching(fake.client);
    await account.signOut();
    await flush();
    fake.signOut.mockClear();

    fake.emit('SIGNED_IN', session('user-2'));
    fake.emit('TOKEN_REFRESHED', session('user-2'));

    expect(seen).toEqual(['user-1', null, 'user-2', 'user-2']);
    expect(fake.signOut).not.toHaveBeenCalled();
  });
});

describe('a sign-in after a sign-out auth-js has not finished', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const entering = [
    ['signIn', (account: Account) => account.signIn('a@b.c', 'pw', true), (fake: ReturnType<typeof standIn>) => fake.signInWithPassword],
    ['signUp', (account: Account) => account.signUp('a@b.c', 'pw', true), (fake: ReturnType<typeof standIn>) => fake.signUp],
  ] as const;

  it.each(entering)('%s waits until auth-js has finished, and the follow-up sign-out too', async (_name, enter, authCall) => {
    vi.useFakeTimers();
    // auth-js's first sign-out hangs until the test lets it fail; the follow-up answers at once.
    let giveUp: (answer: Answer) => void = () => undefined;
    let calls = 0;
    const fake = standIn(() => {
      calls += 1;
      return calls === 1 ? new Promise<Answer>((resolve) => (giveUp = resolve)) : Promise.resolve({ error: null });
    });
    const { account } = await watching(fake.client);

    const signingOut = account.signOut();
    await vi.advanceTimersByTimeAsync(TOKEN_TIMEOUT_MS);
    await signingOut;

    const entered = enter(account);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(authCall(fake)).not.toHaveBeenCalled();

    giveUp({ error: new AuthRetryableFetchError('Failed to fetch', 0) });
    await entered;
    expect(fake.signOut).toHaveBeenCalledTimes(2);
    expect(authCall(fake)).toHaveBeenCalledTimes(1);
  });

  it('does not change "remember me" under the sign-out still running', async () => {
    vi.useFakeTimers();
    let giveUp: (answer: Answer) => void = () => undefined;
    let calls = 0;
    const fake = standIn(() => {
      calls += 1;
      return calls === 1 ? new Promise<Answer>((resolve) => (giveUp = resolve)) : Promise.resolve({ error: null });
    });
    const { account } = await watching(fake.client);
    account.signIn('a@b.c', 'pw', true).catch(() => undefined);
    await flush();
    const before = account.rememberMe();
    fake.signInWithPassword.mockClear();

    const signingOut = account.signOut();
    await vi.advanceTimersByTimeAsync(TOKEN_TIMEOUT_MS);
    await signingOut;
    const entered = account.signIn('a@b.c', 'pw', !before);
    await vi.advanceTimersByTimeAsync(1000);
    expect(account.rememberMe()).toBe(before);

    giveUp({ error: new AuthRetryableFetchError('Failed to fetch', 0) });
    await entered;
    expect(account.rememberMe()).toBe(!before);
  });

  it.each(entering)('%s does not wait after a sign-out auth-js finished within the limit', async (_name, enter, authCall) => {
    const fake = standIn(async () => ({ error: null }));
    const { account } = await watching(fake.client);

    await account.signOut();
    const entered = enter(account);
    await flush();

    expect(authCall(fake)).toHaveBeenCalledTimes(1);
    await entered;
  });
});

describe('signOut with supabase-js itself, offline, the access token expired', () => {
  const PROJECT = 'https://abcd.supabase.co';
  const KEY = 'sb-abcd-auth-token';

  // auth-js logs each failed refresh, and a second client on one storage key.
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  /** A client holding an expired session in localStorage, as supabaseClient.ts stores it, whose every request fails as with no connection. */
  function offlineClient(): SupabaseClient {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem(
      KEY,
      JSON.stringify({ access_token: 'stale', token_type: 'bearer', expires_in: 3600, expires_at: now - 60, refresh_token: 'refresh', user: { id: 'user-1' } }),
    );
    return createClient(PROJECT, 'publishable', {
      auth: { storage: localStorage, storageKey: KEY, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: () => Promise.reject(new TypeError('Failed to fetch')) },
    });
  }

  it("auth-js's own signOut() keeps the session: its refresh fails first", async () => {
    vi.useFakeTimers();
    const client = offlineClient();
    try {
      const signingOut = client.auth.signOut();
      await vi.advanceTimersByTimeAsync(40_000);
      const { error } = await signingOut;

      expect(error?.name).toBe('AuthRetryableFetchError');
      expect(storedUserId(PROJECT)).toBe('user-1');
    } finally {
      await client.auth.dispose();
    }
  });

  it('the account ends it within TOKEN_TIMEOUT_MS, and auth-js agrees once it gives up', async () => {
    vi.useFakeTimers();
    const client = offlineClient();
    const events: AuthChangeEvent[] = [];
    client.auth.onAuthStateChange((event) => events.push(event));
    const seen: Array<string | null> = [];
    const account = createSupabaseAccount(client, () => storedUserId(PROJECT), () => false, () => forgetStoredSession(PROJECT));
    account.watchUser((userId) => seen.push(userId));
    try {
      await vi.advanceTimersByTimeAsync(0);
      const signingOut = account.signOut();
      await vi.advanceTimersByTimeAsync(TOKEN_TIMEOUT_MS);
      await signingOut;

      expect(storedUserId(PROJECT)).toBeNull();
      expect(localStorage.getItem(KEY)).toBeNull();
      expect(seen.at(-1)).toBeNull();

      // auth-js's refresh gives up within about 30 s; asked again with nothing stored, it signs out without the server.
      await vi.advanceTimersByTimeAsync(40_000);
      expect(events).toContain('SIGNED_OUT');
      expect(events).not.toContain('TOKEN_REFRESHED');
      expect(seen.filter((id) => id !== null)).toEqual(['user-1']);
    } finally {
      await client.auth.dispose();
    }
  });
});
