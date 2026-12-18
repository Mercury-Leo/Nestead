import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Account, Family } from '../types';
import { toAiStatus } from './aiStatus';
import { requireSession } from './signedIn';
import {
  forgetStoredSession,
  getRememberMe,
  getSupabaseClient,
  hadEmailLink,
  setRememberMe,
  storedUserId,
  takeLinkError,
  takeRecoveryLink,
} from './supabaseClient';
import { createSupabaseStore } from './supabaseStore';
import { TOKEN_TIMEOUT_MS } from './timeLimits';

/**
 * Account on Supabase: Supabase Auth for who is signed in, and the database
 * functions in supabase/schema.sql for families.
 *
 * Joining and creating are database functions rather than client queries,
 * because RLS makes them impossible from the client: you cannot insert a
 * family whose policy requires you to be in it, and you cannot look one up by
 * a code the policy is hiding from you.
 */

function fail(error: { message: string } | null): void {
  if (error !== null) throw new Error(error.message);
}

/** What `promise` settles to within `ms`; null if it has not by then, or it rejects. */
function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

export function createSupabaseAccount(
  client: SupabaseClient = getSupabaseClient(),
  storedUser: () => string | null = storedUserId,
  carriesEmailLink: () => boolean = hadEmailLink,
  forgetStored: () => void = forgetStoredSession,
): Account {
  // Every watchUser() listener, for a sign-out that ends the session on this
  // device without auth-js (signOut() below).
  const watchers = new Set<(userId: string | null) => void>();

  // Set when signOut() ended the session here because auth-js could not reach
  // the server. A refresh still out then (auth-js retries one for about 25 s)
  // that writes the session back, or a later one, would sign the person in
  // again: until someone signs in, such a session is never reported, and is
  // signed out again, which also ends it on the server once online.
  let endedHere = false;

  // The sign-out signOut() left running when it gave up on auth-js: settles
  // once auth-js's own sign-out and the follow-up one have both finished, and
  // never rejects. Nothing is left running when auth-js finished in time.
  let signingOut: Promise<void> = Promise.resolve();

  // auth-js takes no lock between a sign-in or sign-up and a sign-out still
  // retrying: once the connection returns it would revoke the server's
  // sessions and remove whatever is stored, which by then is the new person's.
  // So they wait for it, with no time limit: it ends on its own, and a limit
  // would reopen the race.
  const afterSignOut = (): Promise<void> => signingOut;

  /**
   * Ends the session on this device: forgets the stored session (in the store
   * "remember me" chose) and tells every watcher, so the session wipes the
   * device copy.
   */
  function endSessionHere(): void {
    endedHere = true;
    forgetStored();
    for (const watcher of [...watchers]) watcher(null);
  }

  async function readFamily(familyId: string): Promise<Family> {
    await requireSession(client);
    const row = await client.from('families').select('id, name, join_code').eq('id', familyId).single();
    if (row.error !== null) throw new Error(row.error.message);
    return { id: row.data.id as string, name: row.data.name as string, joinCode: row.data.join_code as string };
  }

  return {
    watchUser(onChange) {
      let active = true;
      const report = (userId: string | null, recovery: boolean): void => {
        if (!active) return;
        if (userId !== null && endedHere) {
          // Only when this device holds a session again: with "remember me"
          // off each tab keeps its own, and another tab's refresh reaches this
          // one too (auth-js tells every tab), but it is that tab's session.
          if (storedUser() !== null) void client.auth.signOut();
          return;
        }
        onChange(userId, recovery);
      };
      const ended = (userId: string | null): void => report(userId, false);
      watchers.add(ended);
      // The user named before getSession() answered, if any. getSession() waits
      // for supabase-js's start-up, which refreshes a token that is near expiry;
      // offline that retries for about 25 s (33 s on a hung connection) before
      // failing. So a launch names the user this device holds at once, and the
      // session opens its saved copy meanwhile. Not when the page came from an
      // email link: that session is about to be replaced or put into recovery,
      // and the stored user may not be the link's user.
      let early: string | undefined;
      const stored = carriesEmailLink() ? null : storedUser();
      if (stored !== null) {
        early = stored;
        queueMicrotask(() => report(stored, false));
      }
      // Reports what getSession() settled on, unless it is the user already
      // named and no sign-out has ended that session here since.
      const settle = (userId: string | null) => {
        if (userId !== early || endedHere) report(userId, false);
      };
      // A session this device holds but cannot renew for want of a connection
      // is still this person's: their reads fail and are retried until it
      // renews, rather than sending them to sign in again. A refresh the
      // server refused is not retryable, so that still signs them out.
      void client.auth.getSession().then(
        ({ data, error }) => {
          settle(data.session?.user.id ?? (isAuthRetryableFetchError(error) ? storedUser() : null));
        },
        () => settle(storedUser()),
      );
      const { data } = client.auth.onAuthStateChange((event, session) => {
        // The first answer is getSession()'s above. INITIAL_SESSION repeats it,
        // but as null while a refresh is failing.
        if (event === 'INITIAL_SESSION') return;
        // Someone signed in, here or in another tab: a session of their own,
        // not the one a sign-out ended here.
        if (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') endedHere = false;
        report(session?.user.id ?? null, event === 'PASSWORD_RECOVERY');
      });
      return () => {
        active = false;
        watchers.delete(ended);
        data.subscription.unsubscribe();
      };
    },
    takeRecoveryLink,
    takeLinkError,

    rememberMe: getRememberMe,
    async signIn(email, password, remember) {
      // Before "remember me" changes: the sign-out still running removes the
      // session from the store it names now.
      await afterSignOut();
      // Before signing in, so the new session lands in the right storage.
      setRememberMe(remember);
      const { error } = await client.auth.signInWithPassword({ email, password });
      fail(error);
    },
    async signUp(email, password, remember, confirmTo) {
      await afterSignOut();
      setRememberMe(remember);
      // Supabase only follows redirect URLs on its allow list and otherwise
      // uses the Site URL.
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: confirmTo !== undefined ? { emailRedirectTo: confirmTo } : undefined,
      });
      fail(error);
      // A user with no session means the project requires email confirmation.
      return data.session === null ? 'confirmEmail' : 'signedIn';
    },
    async sendPasswordReset(email, returnTo) {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: returnTo });
      fail(error);
    },
    async setPassword(password) {
      const { error } = await client.auth.updateUser({ password });
      fail(error);
    },
    /**
     * auth-js's signOut() first loads the session, and an expired access
     * token is refreshed on the way; offline that refresh retries for about
     * 25 s, then signOut() returns its error without removing the session
     * (GoTrueClient _signOut()), so the person stayed signed in. So when it
     * has not ended the session within TOKEN_TIMEOUT_MS, or failed, the
     * session ends on this device anyway.
     */
    async signOut() {
      const ending = client.auth.signOut();
      const answer = await within(ending, TOKEN_TIMEOUT_MS);
      if (answer?.error === null) return;
      endSessionHere();
      // Once auth-js gives up, ask it again: with nothing stored it ends the
      // session without the server, drops its cached refresh failure, and
      // tells other tabs (SIGNED_OUT).
      signingOut = ending
        .then(
          ({ error }) => (error === null ? undefined : client.auth.signOut()),
          () => client.auth.signOut(),
        )
        .then(
          () => undefined,
          () => undefined,
        );
    },

    /**
     * One request: the family row is embedded through members.family_id rather
     * than read after it, since this is on the way to the first screen.
     *
     * Filtered by id explicitly. RLS returns every member of your family, not
     * just you, so relying on it to yield one row works only while you are
     * alone: the second person to join would make this return two.
     */
    async readMembership(userId) {
      // Without a session RLS shows no member row, which would read as "in no
      // family": the join screen, and the remembered family forgotten.
      await requireSession(client);
      const { data, error } = await client
        .from('members')
        .select('family_id, families(id, name, join_code)')
        .eq('id', userId)
        .maybeSingle();
      fail(error);

      const familyId = data?.family_id as string | undefined;
      if (familyId === undefined) return null;

      const family = data?.families as { id: string; name: string; join_code: string } | null | undefined;
      // Not expected: RLS lets a member read their own family. Fall back rather than fail.
      if (family === null || family === undefined) return readFamily(familyId);
      return { id: family.id, name: family.name, joinCode: family.join_code };
    },
    readFamily,
    async createFamily(familyName, displayName) {
      const { error } = await client.rpc('create_family', { family_name: familyName, display_name: displayName });
      fail(error);
    },
    async joinFamily(code, displayName) {
      const { error } = await client.rpc('join_family', { code, display_name: displayName });
      fail(error);
    },
    async rotateJoinCode() {
      const { data, error } = await client.rpc('rotate_join_code');
      fail(error);
      return data as string;
    },
    async inviteFamilyName(code) {
      const { data, error } = await client.rpc('invite_family_name', { code });
      fail(error);
      return typeof data === 'string' ? data : null;
    },

    async accessToken() {
      // getSession() refreshes an expired session before answering.
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    },
    async aiStatus() {
      const { data, error } = await client.rpc('family_ai_status');
      fail(error);
      return toAiStatus(data);
    },
    async clearAiKey() {
      const { error } = await client.rpc('clear_family_ai_key');
      fail(error);
    },
    async setAiModel(model) {
      const { error } = await client.rpc('set_family_ai_model', { model });
      fail(error);
    },

    openStore: (familyId) => createSupabaseStore(familyId, client),
  };
}

let shared: Account | null = null;

/** The browser's account, on the client built from VITE_SUPABASE_*. */
export function supabaseAccount(): Account {
  if (shared === null) shared = createSupabaseAccount();
  return shared;
}
