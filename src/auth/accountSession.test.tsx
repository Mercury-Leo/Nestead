import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalStore } from '../data/local/localStore';
import { memoryCopies, memoryShelf } from '../data/offline/memoryCopy';
import type { MemoryShelf } from '../data/offline/memoryCopy';
import type { SavedCopies } from '../data/offline/savedCopy';
import type { Account, ChangeListener, Collection, Family } from '../data/types';
import type { Member, NewRow } from '../domain/types';
import { LocaleProvider, i18n } from '../i18n';
import { AccountSession } from './accountSession';
import { pendingInvite } from './invite';
import { rememberFamily } from './openFamily';
import { useSession } from './session';

/*
 * AccountSession against a backend that is not Supabase: an in-memory Account
 * over the local store. If the session or its screens reached past the Account
 * interface, this would not run.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Members keyed by user id, which the local store cannot do: it picks ids itself. */
function memberCollection(rows: Member[], offline: () => boolean = () => false): Collection<Member> {
  const listeners = new Set<ChangeListener>();
  const notify = (): void => listeners.forEach((listener) => listener());
  return {
    list: async () => {
      if (offline()) throw new Error('Failed to fetch');
      return [...rows];
    },
    create: async () => {
      throw new Error('members are added by joining');
    },
    update: async (id, patch: Partial<NewRow<Member>>) => {
      const row = rows.find((member) => member.id === id)!;
      Object.assign(row, patch);
      notify();
      return row;
    },
    remove: async (id) => {
      rows.splice(rows.findIndex((member) => member.id === id), 1);
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function fakeAccount(options: { recovery?: boolean; remember?: boolean } = {}) {
  let userId: string | null = null;
  let watcher: ((userId: string | null, recovery: boolean) => void) | null = null;
  const families = new Map<string, Family>();
  const members: Member[] = [];
  let codes = 0;
  let membershipFailures = 0;
  let offline = false;
  let membershipGate: Promise<void> | null = null;

  const addMember = (familyId: string, name: string): void => {
    members.push({ id: userId!, familyId, name, color: '#4f8ef7', createdAt: '', updatedAt: '' });
  };

  const account: Account = {
    watchUser(onChange) {
      watcher = onChange;
      queueMicrotask(() => onChange(userId, false));
      return () => {
        watcher = null;
      };
    },
    takeRecoveryLink: () => options.recovery === true,
    takeLinkError: () => null,
    rememberMe: () => options.remember !== false,
    signIn: async () => {},
    signUp: async () => 'signedIn',
    sendPasswordReset: async () => {},
    setPassword: async () => {},
    async signOut() {
      userId = null;
      watcher?.(null, false);
    },
    async readMembership(id) {
      if (membershipGate !== null) await membershipGate;
      if (offline) throw new Error('Failed to fetch');
      if (membershipFailures > 0) {
        membershipFailures -= 1;
        throw new Error('Failed to fetch');
      }
      const member = members.find((row) => row.id === id);
      return member === undefined ? null : families.get(member.familyId)!;
    },
    readFamily: async (familyId) => families.get(familyId)!,
    async createFamily(familyName, displayName) {
      const id = `f-${families.size + 1}`;
      families.set(id, { id, name: familyName, joinCode: `CODE${(codes += 1)}` });
      addMember(id, displayName);
    },
    async joinFamily(code, displayName) {
      const family = [...families.values()].find((row) => row.joinCode === code);
      if (family === undefined) throw new Error('No family has that code.');
      addMember(family.id, displayName);
    },
    async rotateJoinCode() {
      const family = families.get(members.find((row) => row.id === userId)!.familyId)!;
      family.joinCode = `CODE${(codes += 1)}`;
      return family.joinCode;
    },
    inviteFamilyName: async (code) => [...families.values()].find((row) => row.joinCode === code)?.name ?? null,
    accessToken: async () => (userId === null ? null : `token-${userId}`),
    aiStatus: async () => ({ free: { used: 0, limit: 5, left: 5 } }),
    clearAiKey: async () => {},
    setAiModel: async () => {},
    openStore: (familyId) => {
      const local = createLocalStore(familyId);
      return {
        ...local,
        members: memberCollection(
          members.filter((row) => row.familyId === familyId),
          () => offline,
        ),
        // Offline, setup's read of the columns never answers, as on a dead connection:
        // a launch that waited on setup would never open.
        columns: { ...local.columns, list: () => (offline ? new Promise<never>(() => undefined) : local.columns.list()) },
      };
    },
  };

  return {
    account,
    /** Puts a user in a new family before they sign in. */
    inFamily(id: string, name: string, familyName: string) {
      const previous = userId;
      userId = id;
      void account.createFamily(familyName, name);
      userId = previous;
    },
    signInAs(id: string) {
      userId = id;
      watcher?.(id, false);
    },
    /** The next reads of membership fail, as with no connection. */
    failMembership(times: number) {
      membershipFailures = times;
    },
    /** Membership and member reads fail from now on, as with no connection. */
    goOffline() {
      offline = true;
    },
    /** Membership answers only once the returned function is called. */
    holdMembership(): () => void {
      let release = (): void => undefined;
      membershipGate = new Promise<void>((resolve) => {
        release = () => {
          membershipGate = null;
          resolve();
        };
      });
      return () => release();
    },
  };
}

function SignedIn(): JSX.Element {
  const { me, family, rotateJoinCode } = useSession();
  return (
    <p>
      {me.name} in {family?.name} with {family?.joinCode}
      <button type="button" onClick={() => void rotateJoinCode?.()}>
        rotate
      </button>
    </p>
  );
}

/** Shows what the session reaches: the account's token, once it has answered, for AI and for the other members-only routes. */
function AiToken(): JSX.Element {
  const session = useSession();
  const [token, setToken] = useState('none yet');
  const [same, setSame] = useState(false);
  useEffect(() => {
    void session.ai?.token().then((value) => setToken(String(value)));
    void Promise.all([session.ai?.token(), session.token?.()]).then(([ai, own]) => setSame(ai !== undefined && ai === own));
  }, [session.ai, session.token]);
  return (
    <p>
      token: {token}
      {same && ', everywhere'}
    </p>
  );
}

let unmount: (() => void) | null = null;

async function render(account: Account, screen: JSX.Element = <SignedIn />, copies?: SavedCopies): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <LocaleProvider>
        <AccountSession account={account} copies={copies}>
          {screen}
        </AccountSession>
      </LocaleProvider>,
    );
  });
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  return host;
}

/** Lets the session's async steps (membership, store setup) finish. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

function type(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

afterEach(() => {
  unmount?.();
  unmount = null;
  localStorage.clear();
});

describe('AccountSession on another backend', () => {
  it('shows sign-in to someone signed out', async () => {
    const page = await render(fakeAccount().account);
    await settle();
    expect(page.querySelector('input[type="email"]')).not.toBeNull();
  });

  it('takes a new account through creating a family to the app', async () => {
    const fake = fakeAccount();
    const page = await render(fake.account);
    await act(async () => fake.signInAs('u-alex'));
    await settle();
    expect(page.textContent).toContain(i18n.t('auth.join.subtitleCreate'));

    const [name, family] = [...page.querySelectorAll('input')] as HTMLInputElement[];
    await act(async () => {
      type(name!, 'Alex');
      type(family!, 'The Okafors');
    });
    await act(async () => page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    await settle();

    expect(page.textContent).toContain('Alex in The Okafors with CODE1');
  });

  it('shows a rotated join code without signing in again', async () => {
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    const page = await render(fake.account);
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');

    await act(async () => page.querySelector<HTMLButtonElement>('button[type="button"]')!.click());
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE2');
  });

  it('reaches the account through the session for AI calls', async () => {
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    const page = await render(fake.account, <AiToken />);
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(page.textContent).toContain('token: token-u-sam, everywhere');
  });

  it('holds a password-reset link on choosing a new password', async () => {
    // The link has signed the person in by the time the session starts.
    const fake = fakeAccount({ recovery: true });
    fake.signInAs('u-alex');
    const page = await render(fake.account);
    await settle();
    expect(page.textContent).toContain(i18n.t('auth.newPassword.subtitle'));
  });

  it('says the family could not be read, and opens it on Try again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    fake.failMembership(1);
    const page = await render(fake.account);
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(page.textContent).toContain(i18n.t('loadFailed.title'));

    const retry = [...page.querySelectorAll('button')].find((button) => button.textContent === i18n.t('loadFailed.retry'))!;
    await act(async () => retry.click());
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
  });

  it('tries again by itself when the connection comes back, with the store it began', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    // A device that opened this family before starts its store before membership answers.
    rememberFamily('u-sam', 'f-1');
    const opened: string[] = [];
    const openStore = fake.account.openStore;
    fake.account.openStore = (familyId) => {
      opened.push(familyId);
      return openStore(familyId);
    };
    fake.failMembership(1);
    const page = await render(fake.account);
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(page.textContent).toContain(i18n.t('loadFailed.title'));

    await act(async () => window.dispatchEvent(new Event('online')));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
    expect(opened).toEqual(['f-1']);
    vi.restoreAllMocks();
  });

  it('goes back to sign-in on signing out', async () => {
    const fake = fakeAccount();
    await render(fake.account);
    await act(async () => fake.signInAs('u-alex'));
    await settle();
    await act(() => fake.account.signOut());
    await settle();
    expect(document.querySelector('input[type="email"]')).not.toBeNull();
  });
});

describe('AccountSession with a device copy', () => {
  const levis: Family = { id: 'f-1', name: 'The Levis', joinCode: 'CODE1' };
  const sam: Member = { id: 'u-sam', familyId: 'f-1', name: 'Sam', color: '#4f8ef7', createdAt: '', updatedAt: '' };

  // The offline launch's reads keep failing and retrying, past the end of its test:
  // each failure warns, so the warnings are held back in every test of the group.
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  /** A device that opened this family as Sam before. */
  async function savedDevice(family: Family = levis, member: Member = sam): Promise<MemoryShelf> {
    const shelf = memoryShelf();
    const copy = await memoryCopies(shelf).open('u-sam');
    await copy.saveFamily(family);
    await copy.saveRows(family.id, 'members', { rows: [member], readAt: 1_000, newest: null });
    return shelf;
  }

  it('opens the saved family before the backend answers', async () => {
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    const release = fake.holdMembership();
    fake.signInAs('u-sam');
    const page = await render(fake.account, <SignedIn />, memoryCopies(await savedDevice()));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');

    release();
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
  });

  it('opens from what the device saved with no connection at all, without waiting on setup', async () => {
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    fake.goOffline();
    fake.signInAs('u-sam');
    const page = await render(fake.account, <SignedIn />, memoryCopies(await savedDevice()));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
    vi.restoreAllMocks();
  });

  it('keeps a pending invite until the backend confirms the saved family', async () => {
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    localStorage.setItem('nestead:device:invite', 'JOINME12');
    const release = fake.holdMembership();
    fake.signInAs('u-sam');
    const page = await render(fake.account, <SignedIn />, memoryCopies(await savedDevice()));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
    expect(pendingInvite()).toBe('JOINME12');

    release();
    await settle();
    expect(pendingInvite()).toBeNull();
  });

  it('keeps a pending invite for the join screen when the backend says the user left', async () => {
    const fake = fakeAccount();
    localStorage.setItem('nestead:device:invite', 'JOINME12');
    fake.signInAs('u-sam');
    const page = await render(fake.account, <SignedIn />, memoryCopies(await savedDevice()));
    await settle();
    expect(page.textContent).toContain(i18n.t('auth.join.subtitleJoin'));
    expect(pendingInvite()).toBe('JOINME12');
  });

  it('goes to the join screen, and forgets the family, when the backend says the user left', async () => {
    const fake = fakeAccount();
    const shelf = await savedDevice();
    fake.signInAs('u-sam');
    const page = await render(fake.account, <SignedIn />, memoryCopies(shelf));
    await settle();
    expect(page.textContent).toContain(i18n.t('auth.join.subtitleCreate'));
    expect(shelf.family).toBeNull();
  });

  it('opens the family the backend names when the user has moved', async () => {
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    const okafors: Family = { id: 'f-old', name: 'The Okafors', joinCode: 'OLD' };
    fake.signInAs('u-sam');
    const page = await render(fake.account, <SignedIn />, memoryCopies(await savedDevice(okafors, { ...sam, familyId: 'f-old' })));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
  });

  it('keeps nothing for a session that is not remembered, and deletes what was kept', async () => {
    const fake = fakeAccount({ remember: false });
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    const shelf = await savedDevice();
    fake.signInAs('u-sam');
    const page = await render(fake.account, <SignedIn />, memoryCopies(shelf));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
    expect(shelf.family).toBeNull();
    expect(shelf.user).toBeNull();
  });

  it('keeps the family for the next launch, a rotated join code included, and deletes it all on signing out', async () => {
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    const shelf = memoryShelf();
    const page = await render(fake.account, <SignedIn />, memoryCopies(shelf));
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(shelf.family?.value).toEqual(levis);

    await act(async () => page.querySelector<HTMLButtonElement>('button[type="button"]')!.click());
    await settle();
    expect(shelf.family?.value.joinCode).toBe('CODE2');

    await act(() => fake.account.signOut());
    await settle();
    expect(shelf.family).toBeNull();
    expect(shelf.user).toBeNull();
  });
});
