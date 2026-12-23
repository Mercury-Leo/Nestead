import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans } from 'react-i18next';
import { noSavedCopies, noSavedCopy } from '../data/offline/savedCopy';
import type { SavedCopies, SavedCopy } from '../data/offline/savedCopy';
import type { Account, DataStore, Family } from '../data/types';
import { LoadFailed } from '../components/LoadFailed';
import { onComeBack, retryDelay, retryUntil } from '../data/retry';
import { retryCollections, useCollectionState } from '../data/useCollection';
import { clearInvite, pendingInvite } from './invite';
import { lastFamilyOf, openFamily, openSavedFamily, rememberFamily } from './openFamily';
import type { Started } from './openFamily';
import { JoinOrCreate } from './screens/JoinOrCreate';
import { SessionContext } from './session';
import { SetNewPassword } from './screens/SetNewPassword';
import { SignIn } from './screens/SignIn';

/**
 * The real session, on whichever backend `account` belongs to.
 *
 * Being signed in and being in a family are different things. A new account
 * has no member row, so the backend shows it nothing. That in-between state is
 * a screen, not an error.
 *
 * Opening the family can fail (no connection yet on a phone that just woke):
 * then it shows LoadFailed and tries again by itself, after a growing wait and
 * whenever the connection or the tab comes back.
 *
 * With a device copy (`copies`, ../data/offline/), a launch that finds the
 * family this device saved goes straight into the app with the rows it saved,
 * and checks membership behind it (confirm()), so it opens offline too. Only
 * a remembered session keeps a copy, and any move to signed out deletes it.
 */

type Phase =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'recovering'; userId: string }
  | { kind: 'noFamily'; userId: string }
  | { kind: 'failed'; userId: string }
  | { kind: 'ready'; userId: string; store: DataStore; family: Family; copy: SavedCopy };

export function AccountSession({
  account,
  copies = noSavedCopies,
  children,
}: {
  account: Account;
  /** Where this device keeps its copy; none by default. Must be the same object every render. */
  copies?: SavedCopies;
  children: ReactNode;
}): JSX.Element {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });

  // A reset link signs you in, but that must not let you into the app until
  // you have chosen a new password. Every auth event while this is set lands
  // on SetNewPassword instead of resolving the family.
  const recovering = useRef<boolean | null>(null);
  if (recovering.current === null) recovering.current = account.takeRecoveryLink();

  // Which user the auth events last resolved. Startup can report the same
  // session twice and a token refresh reports it again every hour; none of
  // that changes the family, so the store is kept rather than rebuilt, which
  // would drop every cached row and realtime channel.
  const resolvedFor = useRef<string | null>(null);

  // Unmounted: nothing still running (confirm()'s tries) acts for this user.
  useEffect(
    () => () => {
      resolvedFor.current = null;
    },
    [],
  );

  // The stores begun for this user, so a try after a failure carries on with
  // the one already started (openFamily.ts).
  const started = useRef<{ userId: string; families: Started } | null>(null);
  const startedFor = (userId: string): Started => {
    if (started.current?.userId !== userId) started.current = { userId, families: new Map() };
    return started.current.families;
  };

  /** This user's device copy: none unless the session is remembered, and then any copy is deleted. */
  const copyFor = useCallback(
    async (userId: string): Promise<SavedCopy> => {
      if (account.rememberMe()) return copies.open(userId);
      await copies.forget();
      return noSavedCopy;
    },
    [account, copies],
  );

  // attempt() as of the latest render, for confirm(), which acts after resolve() has returned.
  const attemptRef = useRef<(userId: string) => void>(() => undefined);

  /**
   * Checks, behind an app opened from the device copy, that the user is still
   * in the family it saved, trying until the backend answers. Still in it:
   * the family is refreshed and saved (a rotated join code), and a pending
   * invite cleared. Not: the copy is deleted and the user resolved again, as
   * on a launch without one.
   */
  const confirm = useCallback(
    (userId: string, saved: Family, copy: SavedCopy): void => {
      const stale = (): boolean => resolvedFor.current !== userId;
      void retryUntil(
        () => account.readMembership(userId),
        stale,
        (error) => console.warn('Could not check the family:', error),
      ).then(async (family) => {
        if (stale()) return;
        if (family !== null && family.id === saved.id) {
          // In a family (one per person), so an invite opened on this device
          // has nothing left to do. Not before: one who left needs it to join.
          clearInvite();
          void copy.saveFamily(family);
          setPhase((current) => (current.kind === 'ready' && current.userId === userId ? { ...current, family } : current));
          return;
        }
        await copy.clear();
        if (stale()) return;
        resolvedFor.current = null;
        attemptRef.current(userId);
      });
    },
    [account],
  );

  /** Works out which of the three states a signed-in user is actually in. */
  const resolve = useCallback(
    async (userId: string): Promise<void> => {
      const copy = await copyFor(userId);
      if (resolvedFor.current !== userId) return;
      const saved = await copy.family();
      if (resolvedFor.current !== userId) return;

      if (saved !== null) {
        const opened = openSavedFamily(account, saved, startedFor(userId), copy);
        rememberFamily(userId, saved.id);
        setPhase({ kind: 'ready', userId, store: opened.store, family: saved, copy });
        confirm(userId, saved, copy);
        return;
      }

      const opened = await openFamily(account, userId, lastFamilyOf(userId), startedFor(userId), copy);
      // Signed out, or someone else signed in, while this was out.
      if (resolvedFor.current !== userId) return;
      if (opened === null) {
        // Out of the family this device remembered: stop guessing it.
        rememberFamily(userId, null);
        setPhase({ kind: 'noFamily', userId });
        return;
      }

      // Already in a family (one per person), so an invite opened on this
      // device has nothing left to do.
      clearInvite();
      rememberFamily(userId, opened.family.id);
      void copy.saveFamily(opened.family);

      await opened.setup;
      if (resolvedFor.current !== userId) return;
      setPhase({ kind: 'ready', userId, store: opened.store, family: opened.family, copy });
    },
    [account, copyFor, confirm],
  );

  // Failed tries in a row, which set the wait before the next; and whose try is out now.
  const failures = useRef(0);
  const opening = useRef<string | null>(null);

  /** resolve(), and on failure the failed phase, which tries again (below). */
  const attempt = useCallback(
    (userId: string): void => {
      resolvedFor.current = userId;
      if (opening.current === userId) return;
      opening.current = userId;
      resolve(userId)
        .then(
          () => {
            failures.current = 0;
          },
          (error: unknown) => {
            if (resolvedFor.current !== userId) return;
            console.warn('Could not open the family:', error);
            failures.current += 1;
            setPhase({ kind: 'failed', userId });
          },
        )
        .finally(() => {
          if (opening.current === userId) opening.current = null;
        });
    },
    [resolve],
  );
  attemptRef.current = attempt;

  // Every failure sets a new phase, so each one waits a little longer.
  useEffect(() => {
    if (phase.kind !== 'failed') return;
    const again = (): void => attempt(phase.userId);
    const timer = setTimeout(again, retryDelay(failures.current));
    const stop = onComeBack(again);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [phase, attempt]);

  useEffect(
    () =>
      account.watchUser((userId, recovery) => {
        if (recovery) recovering.current = true;
        if (userId === null) {
          resolvedFor.current = null;
          started.current = null;
          recovering.current = false;
          // Signed out, or a session the backend refused: nothing of theirs stays on the device.
          void copies.forget();
          setPhase({ kind: 'signedOut' });
          return;
        }
        if (recovering.current === true) {
          resolvedFor.current = null;
          setPhase({ kind: 'recovering', userId });
          return;
        }
        if (resolvedFor.current === userId) return;
        attempt(userId);
      }),
    [account, attempt, copies],
  );

  const signOut = useCallback((): Promise<void> => account.signOut(), [account]);

  switch (phase.kind) {
    case 'loading':
      return (
        <p className="centred">
          <Trans i18nKey="common.loading" />
        </p>
      );
    case 'signedOut':
      return <SignIn account={account} inviteCode={pendingInvite()} />;
    case 'recovering':
      return (
        <SetNewPassword
          account={account}
          onDone={() => {
            recovering.current = false;
            attempt(phase.userId);
          }}
          onSignOut={signOut}
        />
      );
    case 'noFamily':
      return (
        <JoinOrCreate
          account={account}
          inviteCode={pendingInvite()}
          onJoined={() => attempt(phase.userId)}
          onSignOut={signOut}
        />
      );
    case 'failed':
      return (
        <LoadFailed
          onRetry={() => {
            failures.current = 0;
            setPhase({ kind: 'loading' });
            attempt(phase.userId);
          }}
        />
      );
    case 'ready':
      return (
        <Ready account={account} userId={phase.userId} store={phase.store} initialFamily={phase.family} copy={phase.copy} signOut={signOut}>
          {children}
        </Ready>
      );
  }
}

/**
 * Split out so useCollection is only called once a store exists: hooks cannot
 * be conditional, and the store does not exist in the earlier phases.
 *
 * The family is state here, not a prop, so a rotated join code shows up
 * without going back through resolve() and reseeding. A family the backend
 * confirms after a launch from the device copy arrives as a new
 * initialFamily.
 */
function Ready({
  account,
  userId,
  store,
  initialFamily,
  copy,
  signOut,
  children,
}: {
  account: Account;
  userId: string;
  store: DataStore;
  initialFamily: Family;
  copy: SavedCopy;
  signOut: () => Promise<void>;
  children: ReactNode;
}): JSX.Element | null {
  const { rows: members, loaded, failed } = useCollectionState(store.members);
  const me = members.find((member) => member.id === userId) ?? null;
  const [family, setFamily] = useState(initialFamily);

  useEffect(() => setFamily(initialFamily), [initialFamily]);

  // Each change made here is saved with it, so the next launch opens with it.
  const rotateJoinCode = useCallback(async (): Promise<void> => {
    const joinCode = await account.rotateJoinCode();
    const next = { ...family, joinCode };
    setFamily(next);
    void copy.saveFamily(next);
  }, [account, copy, family]);

  const refreshFamily = useCallback(async (): Promise<void> => {
    const next = await account.readFamily(initialFamily.id);
    setFamily(next);
    void copy.saveFamily(next);
  }, [account, copy, initialFamily.id]);

  const token = useCallback(() => account.accessToken(), [account]);
  const ai = useMemo(
    () => ({
      token,
      status: () => account.aiStatus(),
      clearKey: () => account.clearAiKey(),
      setModel: (model: string | null) => account.setAiModel(model),
    }),
    [account, token],
  );

  if (me === null) {
    if (failed && !loaded) return <LoadFailed onRetry={() => retryCollections(store.members)} />;
    return (
      <p className="centred">
        <Trans i18nKey="common.loading" />
      </p>
    );
  }

  return (
    <SessionContext.Provider value={{ store, me, members, family, rotateJoinCode, refreshFamily, token, ai, signOut }}>
      {children}
    </SessionContext.Provider>
  );
}
