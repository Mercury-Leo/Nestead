import type { Base, NewRow, Recipe } from '../domain/types';
import { rowsKeeper } from './offline/keeper';
import type { RowsKeeper } from './offline/keeper';
import { withKeptPhotos } from './offline/keptPhotos';
import { noSavedCopy } from './offline/savedCopy';
import type { CollectionName, SavedCopy } from './offline/savedCopy';
import { AWAY_MS, onComeBack, retryDelay } from './retry';
import { ConnectionLost } from './types';
import type { ChangeListener, Collection, DataStore, PhotoStore, Unsubscribe } from './types';

/**
 * An in-memory copy of each collection, shared by every screen, with writes
 * shown before the backend confirms them.
 *
 * Without it every useCollection() read its own copy of a table, and a change
 * showed on screen only after two round trips: the write, then a full re-read.
 * With it:
 *
 *   * One read per collection however many screens watch it, and at most one
 *     at a time. A change that arrives mid-read queues exactly one more, so a
 *     slow old read can never land on top of a newer one, and a write
 *     confirmed while a read was out is laid back over what it returns.
 *   * update() and remove() change the rows at once and undo themselves if the
 *     backend refuses; create() shows its row as soon as the backend returns
 *     it, without waiting for the re-read.
 *   * Rows outlive the screen. Coming back to one shows what it had while a
 *     fresh read runs, instead of an empty page.
 *   * A read that fails is tried again until one lands: after a growing wait,
 *     at once when the browser comes back online or the tab is shown again,
 *     and when a screen's Try again calls retry(). It never counts as loaded,
 *     so a screen cannot mistake rows it never got for an empty table.
 *   * Coming back to the tab after a while away reads every open collection
 *     again, for the changes realtime missed while the device slept.
 *   * With a device copy (offline/), a collection shows the rows this device
 *     saved on an earlier visit while its first read is out, and saves every
 *     read that lands and every write the backend confirms. Saved rows count
 *     as loaded: they came from a real read, just not this tab's.
 *
 * It wraps any backend and passes the same contract, so screens and backends
 * stay unaware of it. list() always reads the backend.
 */

export interface Rows<T> {
  rows: T[];
  /**
   * False until the first read lands, or this device's saved rows are shown,
   * so "no rows" and "not read yet" differ.
   */
  loaded: boolean;
  /**
   * The latest read failed and none has landed since. Another is on its way;
   * before the first lands, a screen shows this instead of Loading.
   */
  failed: boolean;
  /**
   * When the rows on show were read, if they are this device's copy of an
   * earlier visit (offline/), in ms since the epoch; null once a read has
   * landed in this tab.
   */
  savedAt: number | null;
  /**
   * A read has landed and the collection has been followed since. False for
   * saved rows, for rows kept from before it was closed or the tab was away
   * until the next read lands, and after a failed read. Rows that are not
   * fresh are fine to show, but nothing may write on its own because of them:
   * somebody may have changed them meanwhile.
   */
  fresh: boolean;
}

/**
 * How long a collection nobody is watching stays subscribed. Going from the
 * board to the kitchen and back keeps the board live instead of tearing down
 * and re-joining its realtime channels; a preload holds a collection open
 * until the screen that wants it mounts.
 */
const LINGER_MS = 30_000;

interface Rereadable {
  retry: () => void;
  refresh: () => void;
  savedOnShow: (now: number) => number | null;
}

/** How long saved rows may stand in for a read before the offline banner says so. */
export const SAVED_GRACE_MS = 4_000;

/** Collections being watched or preloaded: their rows are on show, or about to be. */
const open = new Set<Rereadable>();
/** Open collections whose latest read failed. */
const failing = new Set<Rereadable>();
let watchingComeBack = false;
/** Writes on their way to the backend, in every collection. */
let writing = 0;
const onSettled: Array<() => void> = [];

/**
 * Resolves once no write is on its way to the backend, at once if none is. A
 * reload waits for this so it cuts no write off (../app/update.ts).
 */
export function writesSettled(): Promise<void> {
  if (writing === 0) return Promise.resolve();
  return new Promise((resolve) => onSettled.push(resolve));
}

let savedSince: number | null = null;
const savedListeners = new Set<() => void>();

/** Works out showingSavedSince() again, and tells listeners if it changed. */
function updateSavedSince(): void {
  const now = Date.now();
  let oldest: number | null = null;
  for (const cache of open) {
    const since = cache.savedOnShow(now);
    if (since !== null && (oldest === null || since < oldest)) oldest = since;
  }
  if (oldest === savedSince) return;
  savedSince = oldest;
  for (const listener of [...savedListeners]) listener();
}

/**
 * When the oldest saved rows on show were read (ms since the epoch), while
 * any open collection shows this device's copy because its read failed or
 * has been out longer than SAVED_GRACE_MS; null otherwise. The offline banner
 * reads it (../app/OfflineBanner.tsx).
 */
export function showingSavedSince(): number | null {
  return savedSince;
}

/** Calls `listener` whenever showingSavedSince() changes. Returns the way to stop. */
export function onShowingSaved(listener: () => void): () => void {
  savedListeners.add(listener);
  return () => {
    savedListeners.delete(listener);
  };
}

/** Why a write was undone: it never reached the backend (ConnectionLost), or the backend turned it down. */
export type UnsavedReason = 'offline' | 'refused';

const unsavedListeners = new Set<(why: UnsavedReason) => void>();

/**
 * Calls `listener` whenever a write is undone, bar those made quietly(): the
 * shell says "Not saved" (../app/UnsavedToast.tsx), so no screen has to for a
 * change that would otherwise just go back to how it was.
 */
export function onUnsaved(listener: (why: UnsavedReason) => void): () => void {
  unsavedListeners.add(listener);
  return () => {
    unsavedListeners.delete(listener);
  };
}

function tellUnsaved(error: unknown): void {
  const why: UnsavedReason = error instanceof ConnectionLost ? 'offline' : 'refused';
  for (const listener of [...unsavedListeners]) listener(why);
}

/**
 * When the connection or the tab comes back, failed collections try again at
 * once rather than at their next turn. After a while away, every open one is
 * read again too: realtime drops while a phone sleeps, and changes made
 * meanwhile, deletes above all, never arrive on their own.
 */
function watchComeBack(): void {
  if (watchingComeBack) return;
  watchingComeBack = true;
  onComeBack((awayMs) => {
    for (const cache of [...failing]) cache.retry();
    if (awayMs < AWAY_MS) return;
    for (const cache of [...open]) if (!failing.has(cache)) cache.refresh();
  });
}

type Edit<T> = (rows: T[]) => T[];

/** A patch applied the way the backends apply it: undefined clears a field. */
function merge<T extends Base>(row: T, patch: Partial<NewRow<T>>): T {
  const next: Record<string, unknown> = { ...row, ...patch };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key];
  }
  return next as T;
}

/**
 * Puts a row the backend returned into rows, unless rows already hold a later
 * version of it (a read that saw somebody else's change after ours).
 */
function upsert<T extends Base>(rows: T[], row: T): T[] {
  const index = rows.findIndex((existing) => existing.id === row.id);
  if (index === -1) return [...rows, row];
  if ((rows[index] as T).updatedAt > row.updatedAt) return rows;
  const next = [...rows];
  next[index] = row;
  return next;
}

/** Same rows at the same versions: a re-read that found nothing new. */
function sameRows<T extends Base>(a: T[], b: T[]): boolean {
  if (a.length !== b.length) return false;
  const versions = new Map(a.map((row) => [row.id, row.updatedAt]));
  return b.every((row) => versions.get(row.id) === row.updatedAt);
}

export class CachedCollection<T extends Base> implements Collection<T> {
  /** The rows as the backend last reported them, plus confirmed writes. */
  private base: T[] = [];
  private loaded = false;
  private failed = false;
  /** See Rows.fresh. */
  private fresh = false;
  /** Failed reads in a row, which set the wait before the next. */
  private failures = 0;
  private retrying: ReturnType<typeof setTimeout> | null = null;
  /** Writes still in flight, applied over base in the order they were made. */
  private readonly edits = new Set<Edit<T>>();
  private snapshot: Rows<T> = { rows: [], loaded: false, failed: false, savedAt: null, fresh: false };

  private readonly listeners = new Set<ChangeListener>();
  private stopSource: Unsubscribe | null = null;
  private closing: ReturnType<typeof setTimeout> | null = null;

  private reading = false;
  private readAgain = false;
  /**
   * Writes confirmed while a read is out. The read may have reached the
   * backend before them, so they are applied again to what it returns; each is
   * a no-op on rows that already include it.
   */
  private landedDuringRead: Edit<T>[] = [];

  /** When base was read: the saved rows' readAt, or when the latest read landed. */
  private baseReadAt = 0;
  /** Set while base holds rows from the device copy that no read has replaced yet. */
  private savedAt: number | null = null;
  /** When those saved rows went on show (Date.now()). */
  private savedShownAt = 0;
  private loadingSaved = false;
  /** Writes confirmed before anything loaded, laid over saved rows that arrive after them. */
  private landedBeforeLoad: Edit<T>[] = [];
  /** A keepSaved() on its way, so two never overlap. */
  private keeping: Promise<void> | null = null;

  constructor(
    private readonly source: Collection<T>,
    /** This collection's part of the device copy (offline/keeper.ts), or null for none. */
    private readonly keeper: RowsKeeper<T> | null = null,
  ) {}

  /** The current rows. The same object until something changes. */
  readonly getSnapshot = (): Rows<T> => this.snapshot;

  /** Starts reading and listening now, for a screen that is about to mount. */
  preload(): void {
    if (this.listeners.size > 0) return;
    this.open();
    this.closeSoon();
  }

  /**
   * Reads again now and starts the waits over. A screen's Try again shows
   * Loading until this read lands or fails in its turn.
   */
  readonly retry = (): void => {
    this.failures = 0;
    if (this.failed) {
      this.failed = false;
      this.emit();
    }
    if (this.stopSource === null) this.preload();
    else this.read();
  };

  /** Reads again now, keeping the rows on screen until the new ones land. */
  readonly refresh = (): void => {
    if (this.stopSource === null) return;
    if (this.fresh) {
      this.fresh = false;
      this.emit();
    }
    this.read();
  };

  readonly subscribe = (onChange: ChangeListener): Unsubscribe => {
    this.listeners.add(onChange);
    this.open();
    return () => {
      if (this.listeners.delete(onChange) && this.listeners.size === 0) this.closeSoon();
    };
  };

  list(): Promise<T[]> {
    return this.source.list();
  }

  // `quiet` is for quietly(), below: an undone write tells nobody but its caller.
  async create(row: NewRow<T>, quiet = false): Promise<T> {
    return this.write(null, () => this.source.create(row), (created) => (rows) => upsert(rows, created), quiet);
  }

  async update(id: string, patch: Partial<NewRow<T>>, quiet = false): Promise<T> {
    return this.write(
      (rows) => rows.map((row) => (row.id === id ? merge(row, patch) : row)),
      () => this.source.update(id, patch),
      (updated) => (rows) => upsert(rows, updated),
      quiet,
    );
  }

  async remove(id: string, quiet = false): Promise<void> {
    const drop: Edit<T> = (rows) => rows.filter((row) => row.id !== id);
    return this.write(drop, () => this.source.remove(id), () => drop, quiet);
  }

  /**
   * Shows `edit` at once, runs the write, then folds what the backend returned
   * into base. If the write fails the edit is dropped, which puts the rows back,
   * and the error goes to the caller as before.
   */
  private async write<R>(edit: Edit<T> | null, run: () => Promise<R>, settle: (result: R) => Edit<T>, quiet: boolean): Promise<R> {
    if (edit !== null) {
      this.edits.add(edit);
      this.emit();
    }
    writing += 1;
    try {
      const result = await run();
      const landed = settle(result);
      this.base = landed(this.base);
      if (this.reading) this.landedDuringRead.push(landed);
      // Before anything loaded, base is not the table: keep the write for the
      // saved rows to come, and save nothing.
      if (!this.loaded) this.landedBeforeLoad.push(landed);
      else this.keeper?.save(this.base, this.baseReadAt);
      return result;
    } catch (error) {
      // The finally below undoes it on screen; say so.
      if (!quiet) tellUnsaved(error);
      throw error;
    } finally {
      if (edit !== null) this.edits.delete(edit);
      this.emit();
      writing -= 1;
      if (writing === 0) for (const resolve of onSettled.splice(0)) resolve();
    }
  }

  private open(): void {
    if (this.closing !== null) {
      clearTimeout(this.closing);
      this.closing = null;
    }
    if (this.stopSource === null) {
      this.stopSource = this.source.subscribe(() => this.read());
      open.add(this);
      watchComeBack();
      this.loadSaved();
      this.read();
    }
  }

  private closeSoon(): void {
    if (this.closing !== null) clearTimeout(this.closing);
    this.closing = setTimeout(() => {
      this.closing = null;
      if (this.listeners.size === 0 && this.stopSource !== null) {
        this.stopSource();
        this.stopSource = null;
        // Closed, so nothing retries: the next open reads anyway.
        this.cancelRetry();
        open.delete(this);
        failing.delete(this);
        // Changes go unheard from here, so whoever opens it next must not
        // take these rows for fresh.
        this.fresh = false;
        this.emit();
      }
    }, LINGER_MS);
  }

  private read(): void {
    this.cancelRetry();
    if (this.reading) {
      this.readAgain = true;
      return;
    }
    this.reading = true;
    this.landedDuringRead = [];

    void this.source
      .list()
      .then(
        (read) => {
          let rows = read;
          for (const landed of this.landedDuringRead) rows = landed(rows);
          const changed = !this.loaded || !sameRows(this.base, rows);
          const recovered = this.failed;
          const wasSaved = this.savedAt !== null;
          // With another read queued, something changed since this one began.
          const freshens = !this.fresh && this.stopSource !== null && !this.readAgain;
          this.loaded = true;
          this.failed = false;
          this.savedAt = null;
          if (freshens) this.fresh = true;
          this.landedBeforeLoad = [];
          this.failures = 0;
          failing.delete(this);
          if (changed) this.base = rows;
          this.baseReadAt = Date.now();
          this.keeper?.save(this.base, this.baseReadAt);
          if (changed || recovered || wasSaved || freshens) this.emit();
        },
        (error: unknown) => {
          // A failed read leaves what we had, and is not loaded: an empty
          // list here would look like the family's rows had gone.
          console.warn('Could not read rows:', error);
          this.failures += 1;
          if (!this.failed) {
            this.failed = true;
            this.fresh = false;
            this.emit();
          }
          this.retryLater();
        },
      )
      .finally(() => {
        this.reading = false;
        this.landedDuringRead = [];
        const again = this.readAgain;
        this.readAgain = false;
        if (again && this.stopSource !== null) this.read();
      });
  }

  /** Schedules the next read after a failure, while the collection is open. */
  private retryLater(): void {
    if (this.stopSource === null) return;
    failing.add(this);
    this.retrying = setTimeout(() => {
      this.retrying = null;
      this.read();
    }, retryDelay(this.failures));
  }

  private cancelRetry(): void {
    if (this.retrying === null) return;
    clearTimeout(this.retrying);
    this.retrying = null;
  }

  /** Shows this device's copy while the first read is out, if the copy gets there first. */
  private loadSaved(): void {
    if (this.keeper === null || this.loaded || this.loadingSaved) return;
    this.loadingSaved = true;
    void this.keeper
      .load()
      .catch(() => null)
      .then((saved) => {
        this.loadingSaved = false;
        // A read that landed first is newer: the copy has nothing to add.
        if (saved === null || this.loaded) return;
        let rows = saved.rows;
        for (const landed of this.landedBeforeLoad) rows = landed(rows);
        this.base = rows;
        this.baseReadAt = saved.readAt;
        this.loaded = true;
        this.savedAt = saved.readAt;
        this.savedShownAt = Date.now();
        this.emit();
        // The banner shows if no read has replaced them by then.
        setTimeout(updateSavedSince, SAVED_GRACE_MS);
      });
  }

  /**
   * Reads the backend once and saves what it returns, if this device's copy
   * is missing or older than `maxAgeMs`, without opening the collection: so a
   * page never opened on this device still opens offline. An open collection
   * saves on every read already. A failure is logged and left for the next
   * launch.
   */
  keepSaved(maxAgeMs: number): Promise<void> {
    if (this.keeping === null) {
      this.keeping = this.saveFresh(maxAgeMs).finally(() => {
        this.keeping = null;
      });
    }
    return this.keeping;
  }

  /** savedAt while saved rows stand in for a read that failed or is past SAVED_GRACE_MS; else null. */
  savedOnShow(now: number): number | null {
    if (this.savedAt === null) return null;
    return this.failed || now - this.savedShownAt >= SAVED_GRACE_MS ? this.savedAt : null;
  }

  private async saveFresh(maxAgeMs: number): Promise<void> {
    const keeper = this.keeper;
    if (keeper === null || this.stopSource !== null) return;
    const saved = await keeper.load();
    if (saved !== null && Date.now() - saved.readAt < maxAgeMs) return;
    try {
      const rows = await this.source.list();
      // Opened meanwhile: its own read saves.
      if (this.stopSource === null) keeper.save(rows, Date.now());
    } catch (error) {
      console.warn('Could not save rows for later:', error);
    }
  }

  private emit(): void {
    let rows = this.base;
    for (const edit of this.edits) rows = edit(rows);
    this.snapshot = { rows, loaded: this.loaded, failed: this.failed, savedAt: this.savedAt, fresh: this.fresh };
    for (const listener of [...this.listeners]) listener();
    updateSavedSince();
  }
}

/** Collections that reached a hook without going through withCache (tests). */
const adopted = new WeakMap<Collection<Base>, CachedCollection<Base>>();

/** The cache for a collection: itself if it is one, else one made for it. */
export function cacheOf<T extends Base>(collection: Collection<T>): CachedCollection<T> {
  if (collection instanceof CachedCollection) return collection as CachedCollection<T>;
  let cache = adopted.get(collection as Collection<Base>) as CachedCollection<T> | undefined;
  if (cache === undefined) {
    cache = new CachedCollection(collection);
    adopted.set(collection as Collection<Base>, cache as unknown as CachedCollection<Base>);
  }
  return cache;
}

/**
 * The same collection, for writes the app makes by itself (the board's
 * tidying): one that fails tells onUnsaved() nothing, since "Not saved" would
 * be about a change nobody made. The caller still gets the error.
 */
export function quietly<T extends Base>(collection: Collection<T>): Collection<T> {
  const cache = cacheOf(collection);
  return {
    list: () => cache.list(),
    create: (row) => cache.create(row, true),
    update: (id, patch) => cache.update(id, patch, true),
    remove: (id) => cache.remove(id, true),
    subscribe: cache.subscribe,
  };
}

/** Photos are not rows and skip the cache, so one that cannot be saved says so here. */
function tellingPhotos(photos: PhotoStore): PhotoStore {
  return {
    ...photos,
    put: (blob) =>
      photos.put(blob).catch((error: unknown) => {
        tellUnsaved(error);
        throw error;
      }),
  };
}

/**
 * A store whose every collection is cached. With `copy`, each collection
 * shows and saves this device's copy (offline/); without one (the demo
 * backend, which lives on the device already), nothing is saved.
 */
export function withCache(store: DataStore, copy: SavedCopy | null = null): DataStore {
  // A session that keeps nothing (noSavedCopy) is the same as having no copy.
  const kept = copy === noSavedCopy ? null : copy;
  const cached = <T extends Base>(collection: Collection<T>, name: CollectionName, afterSave?: (rows: T[]) => void): CachedCollection<T> =>
    new CachedCollection(collection, kept === null ? null : rowsKeeper<T>(kept, store.familyId, name, afterSave));
  return {
    familyId: store.familyId,
    members: cached(store.members, 'members'),
    columns: cached(store.columns, 'columns'),
    tasks: cached(store.tasks, 'tasks'),
    taskCompletions: cached(store.taskCompletions, 'taskCompletions'),
    // Kept photos no saved recipe names any more are dropped with each save.
    recipes: cached(store.recipes, 'recipes', (rows) => void kept?.dropPhotos(photoIdsOf(rows)).catch(() => undefined)),
    dietProfiles: cached(store.dietProfiles, 'dietProfiles'),
    listItems: cached(store.listItems, 'listItems'),
    listGroups: cached(store.listGroups, 'listGroups'),
    shows: cached(store.shows, 'shows'),
    addresses: cached(store.addresses, 'addresses'),
    photos: tellingPhotos(kept === null ? store.photos : withKeptPhotos(store.photos, kept)),
  };
}

function photoIdsOf(recipes: readonly Recipe[]): Set<string> {
  const ids = new Set<string>();
  for (const recipe of recipes) if (recipe.photoId !== undefined) ids.add(recipe.photoId);
  return ids;
}

/** How long after sign-in the pages sign-in does not read are saved for offline use. */
export const BACKGROUND_SAVE_MS = 5_000;
/** Their saved copy is renewed when older than this: a day. */
export const BACKGROUND_STALE_MS = 86_400_000;

/** Starts reading every collection at once, ahead of the screens that show them. */
export function preloadStore(store: DataStore): void {
  for (const collection of [
    store.members,
    store.columns,
    store.tasks,
    store.recipes,
    store.dietProfiles,
    store.listItems,
    store.listGroups,
  ]) {
    cacheOf<Base>(collection).preload();
  }
  // Shows and Addresses are read when their pages open. Their copy is kept
  // fresh behind the app, so they open offline even if never opened on this
  // device. History grows without end and is saved only once opened.
  setTimeout(() => {
    for (const collection of [store.shows, store.addresses]) void cacheOf<Base>(collection).keepSaved(BACKGROUND_STALE_MS);
  }, BACKGROUND_SAVE_MS);
}
