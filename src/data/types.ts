import type {
  Address,
  AiStatus,
  Base,
  BoardColumn,
  DietProfile,
  ListGroup,
  ListItem,
  Member,
  NewRow,
  Recipe,
  Show,
  Task,
  TaskCompletion,
} from '../domain/types';

/** Called whenever the collection's rows may have changed. */
export type ChangeListener = () => void;

/** Cancels a subscription. */
export type Unsubscribe = () => void;

/**
 * One family-scoped table. Every backend implements this identically and must
 * pass runDataStoreContract() in collection.contract.ts.
 */
export interface Collection<T extends Base> {
  list(): Promise<T[]>;
  create(row: NewRow<T>): Promise<T>;
  update(id: string, patch: Partial<NewRow<T>>): Promise<T>;
  remove(id: string): Promise<void>;
  /**
   * Fire onChange after any change to this collection, including changes made
   * by another tab or another client. Returns an unsubscribe function.
   */
  subscribe(onChange: ChangeListener): Unsubscribe;
}

/**
 * Recipe photos. Blobs are not rows: they live beside the tables (IndexedDB
 * locally, a private Storage bucket on Supabase) and a recipe keeps the id.
 */
export interface PhotoStore {
  /** Stores a JPEG and returns its id. */
  put(blob: Blob): Promise<string>;
  /** A URL an <img> can load, or null if the photo is gone. */
  url(id: string): Promise<string | null>;
  remove(id: string): Promise<void>;
}

/** Every collection one family owns. */
export interface DataStore {
  familyId: string;
  members: Collection<Member>;
  columns: Collection<BoardColumn>;
  tasks: Collection<Task>;
  /**
   * One row per tick, kept after the task is cleared. Only the History page
   * lists it; the board creates and removes rows by id.
   */
  taskCompletions: Collection<TaskCompletion>;
  recipes: Collection<Recipe>;
  /** At most one row per family. */
  dietProfiles: Collection<DietProfile>;
  listItems: Collection<ListItem>;
  /** The family's own shopping-list groups. */
  listGroups: Collection<ListGroup>;
  /**
   * Movies and series. At most one row per imdbId per family: the backend turns
   * a second insert away (a unique constraint on Supabase), and addShow() then
   * opens the existing row. The local store relies on that client check alone.
   */
  shows: Collection<Show>;
  /** The family's address book. */
  addresses: Collection<Address>;
  photos: PhotoStore;
}

/** The family a signed-in person belongs to. */
export interface Family {
  id: string;
  name: string;
  /** Share this so somebody can join. Rotatable, see Account.rotateJoinCode. */
  joinCode: string;
}

/** What sign-up led to. */
export type SignUpResult = 'signedIn' | 'confirmEmail';

/**
 * Accounts and families: everything a backend with real sign-in owes the app
 * besides the DataStore. AccountSession (src/auth/accountSession.tsx) and the
 * sign-in screens talk only to this, so swapping the backend means writing one
 * of these and one DataStore, then naming them in src/auth/session.tsx.
 *
 * Every method that fails throws an Error whose message the screens show as is.
 *
 * What the backend must enforce, not the client:
 *   * a member row's id is the signed-in user's id;
 *   * a person belongs to one family at most;
 *   * a family's rows, and the family itself, are visible only to its members,
 *     so a stale guess at a family id reads nothing and writes nothing;
 *   * at most one diet profile per family (src/features/larder/setup.ts relies
 *     on the second insert failing).
 */
export interface Account {
  /**
   * Calls back with the signed-in user's id, or null, now and after every
   * change. `recovery` is true when the change came from a password-reset link.
   * Repeat calls for the same user are allowed (token refresh, say).
   *
   * Signed in means this device holds the person's session, even while it
   * cannot be renewed for want of a connection: then reads fail and are
   * retried until it renews. Null means signed out, or a session the backend
   * refused. The first call must come in bounded time, even over a
   * connection that hangs, since the app shows Loading until then.
   */
  watchUser(onChange: (userId: string | null, recovery: boolean) => void): Unsubscribe;
  /** True once, if the page was opened from a password-reset link. Read before watchUser. */
  takeRecoveryLink(): boolean;
  /** Why an email link failed (usually that it expired), once. */
  takeLinkError(): string | null;

  /** Whether the next sign-in is remembered past closing the browser. */
  rememberMe(): boolean;
  signIn(email: string, password: string, remember: boolean): Promise<void>;
  /** `confirmTo` is where the confirmation email's link should land, if it matters. */
  signUp(email: string, password: string, remember: boolean, confirmTo?: string): Promise<SignUpResult>;
  /** Emails a reset link that comes back to `returnTo`. Succeeds whether or not the account exists. */
  sendPasswordReset(email: string, returnTo: string): Promise<void>;
  /** For the signed-in user, after a recovery link. */
  setPassword(password: string): Promise<void>;
  /**
   * Ends the session on this device in bounded time, with a connection or
   * without, and watchUser() then calls back with null. Without one, the
   * session may stay valid on the server until it expires, though nothing on
   * this device holds it any more.
   */
  signOut(): Promise<void>;

  /** The family this user belongs to, or null if they have not joined one. */
  readMembership(userId: string): Promise<Family | null>;
  readFamily(familyId: string): Promise<Family>;
  /** Makes a family with the signed-in user as its first member. */
  createFamily(familyName: string, displayName: string): Promise<void>;
  /** Adds the signed-in user to the family with this join code. */
  joinFamily(code: string, displayName: string): Promise<void>;
  /** Replaces the user's family's join code and returns the new one. */
  rotateJoinCode(): Promise<string>;
  /** The name of the family behind a join code, null if none; answers signed out too. */
  inviteFamilyName(code: string): Promise<string | null>;

  // AI reading. The backend must ensure that only members of a family read or
  // change its AI settings; that no call returns the plaintext OpenRouter key,
  // and the encrypted key only through the server's claim, for the caller's own
  // family; that free reads are counted atomically per user per UTC day and for
  // the whole app; and that the plaintext key is never stored.

  /** The signed-in user's access token, for Nestead's own members-only routes (/api/ai, /api/search, /api/shows); null when signed out. */
  accessToken(): Promise<string | null>;
  /** The family's AI settings as any member may see them. */
  aiStatus(): Promise<AiStatus>;
  clearAiKey(): Promise<void>;
  /** Null goes back to the free models. */
  setAiModel(model: string | null): Promise<void>;

  /** The family's rows, uncached: the caller wraps it in withCache(). */
  openStore(familyId: string): DataStore;
}

/**
 * A request that failed because the network did, not because the backend
 * refused it. Adapters throw it for that case only, so "Not saved" can say
 * you're offline without blaming the connection for a refusal (cache.ts onUnsaved(),
 * ../app/UnsavedToast.tsx).
 */
export class ConnectionLost extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConnectionLost';
  }
}
