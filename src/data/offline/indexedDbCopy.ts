import type { Base } from '../../domain/types';
import type { Family } from '../types';
import type { CollectionName, SavedCopies, SavedCopy, SavedRows } from './savedCopy';
import { ROW_SHAPE, noSavedCopy } from './savedCopy';

/**
 * The device copy in IndexedDB: database `nestead-copy`, apart from the demo
 * backend's `nestead-photos` (../local/localPhotos.ts).
 *
 *   * `rows`: `{ shape, value }` by `<familyId>/<collection>`, the value a
 *     SavedRows.
 *   * `photos`: `{ type, bytes }` by photo id. Bytes rather than a Blob: an
 *     ArrayBuffer stores the same in every browser and in tests.
 *   * `meta`: `user` (whose copy it is), `shape` (ROW_SHAPE when it was
 *     opened) and `family` (`{ shape, value }`, the value a Family).
 *
 * It holds one user's copy at a time: opening it for another user, or under
 * other row types, empties every store first. Each rows record and the family
 * also carry the row shape of the build that saved them, and only a build of
 * that shape reads them: a tab of an older build left open after a newer one
 * emptied the copy still saves, and its rows must never reach the newer
 * build's screens. A failure anywhere (no
 * IndexedDB, storage full, a database the browser cannot open) is logged and
 * read as "nothing kept", so the app opens as it would without a copy.
 */

const DB_NAME = 'nestead-copy';
const DB_VERSION = 1;

/**
 * How long opening the database may take before this try reads as "nothing
 * kept". A launch waits on the copy (../../auth/accountSession.tsx), so a
 * database that never answers (a browser busy or broken) must not hold it on
 * Loading: past this it opens as it would with no copy. The next call tries
 * again.
 */
export const OPEN_TIMEOUT_MS = 2_000;
const STORES = ['rows', 'photos', 'meta'] as const;
type StoreName = (typeof STORES)[number];

interface KeptPhoto {
  type: string;
  bytes: ArrayBuffer;
}

/** A saved record with the row shape of the build that saved it. */
interface Stamped<T> {
  shape: string;
  value: T;
}

export function indexedDbCopies(factory: IDBFactory | undefined = globalThis.indexedDB, shape: string = ROW_SHAPE): SavedCopies {
  let opening: Promise<IDBDatabase> | null = null;
  // Raised by forget() and by open() for another user: a handle from an earlier
  // generation is stale, reads nothing and saves nothing.
  let generation = 0;
  let openFor: string | null = null;

  function database(): Promise<IDBDatabase> {
    if (opening !== null) return opening;
    const attempt = new Promise<IDBDatabase>((resolve, reject) => {
      if (factory === undefined) throw new Error('IndexedDB is not available');
      const request = factory.open(DB_NAME, DB_VERSION);
      let gaveUp = false;
      const giveUp = (error: Error): void => {
        gaveUp = true;
        clearTimeout(timer);
        reject(error);
      };
      const timer = setTimeout(
        () => giveUp(new Error(`The device copy did not open within ${OPEN_TIMEOUT_MS / 1000} s`)),
        OPEN_TIMEOUT_MS,
      );
      request.onupgradeneeded = () => {
        for (const name of STORES) {
          if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
        }
      };
      request.onsuccess = () => {
        clearTimeout(timer);
        const db = request.result;
        // Opened after this try gave up: nothing holds it.
        if (gaveUp) {
          db.close();
          return;
        }
        // A later build upgrading the database, or its deletion, closes this
        // connection rather than wait on it; the next call opens again.
        db.onversionchange = () => {
          db.close();
          if (opening === attempt) opening = null;
        };
        resolve(db);
      };
      request.onerror = () => giveUp(request.error ?? new Error('Could not open the device copy'));
      // Another tab holds the database open at an older version: no copy now, rather than wait on it.
      request.onblocked = () => giveUp(new Error('The device copy is held open by another tab'));
    });
    opening = attempt;
    // Tried again next time rather than failing for the life of the page.
    attempt.catch(() => {
      if (opening === attempt) opening = null;
    });
    return attempt;
  }

  /**
   * Runs `work` in one transaction and resolves once it has committed. With
   * `given`, a stale handle's call does nothing: the check comes after the last
   * await and right before the transaction, so a write that began before
   * forget() is emptied by forget()'s later transaction, and one that resumes
   * after it is dropped here.
   */
  async function transact(
    names: StoreName[],
    mode: IDBTransactionMode,
    work: (transaction: IDBTransaction) => void,
    given?: number,
  ): Promise<void> {
    const db = await database();
    if (given !== undefined && given !== generation) return;
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(names, mode);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('The device copy failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('The device copy failed'));
      work(transaction);
    });
  }

  async function get<T>(name: StoreName, key: string, given?: number): Promise<T | undefined> {
    let found: T | undefined;
    await transact(
      [name],
      'readonly',
      (transaction) => {
        const request = transaction.objectStore(name).get(key);
        request.onsuccess = () => {
          found = request.result as T | undefined;
        };
      },
      given,
    );
    return found;
  }

  const put = (name: StoreName, key: string, value: unknown, given?: number): Promise<void> =>
    transact(
      [name],
      'readwrite',
      (transaction) => {
        transaction.objectStore(name).put(value, key);
      },
      given,
    );

  const emptyAll = (given?: number): Promise<void> =>
    transact(
      [...STORES],
      'readwrite',
      (transaction) => {
        for (const name of STORES) transaction.objectStore(name).clear();
      },
      given,
    );

  /** `work`, or `fallback` once its failure is logged: the copy never throws. */
  async function quietly<T>(what: string, work: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await work();
    } catch (error) {
      console.warn(`Device copy: could not ${what}:`, error);
      return fallback;
    }
  }

  const rowsKey = (familyId: string, name: CollectionName): string => `${familyId}/${name}`;

  /** What `kept` holds if a build of this row shape saved it, else null. */
  const ours = <T>(kept: Stamped<T> | undefined): T | null => (kept?.shape === shape ? kept.value : null);
  const stamp = <T>(value: T): Stamped<T> => ({ shape, value });

  const handle = (given: number): SavedCopy => ({
    rows<T extends Base>(familyId: string, name: CollectionName): Promise<SavedRows<T> | null> {
      return quietly('read rows', async () => ours(await get<Stamped<SavedRows<T>>>('rows', rowsKey(familyId, name), given)), null);
    },
    saveRows(familyId, name, saved) {
      return quietly('save rows', () => put('rows', rowsKey(familyId, name), stamp(saved), given), undefined);
    },
    family() {
      return quietly('read the family', async () => ours(await get<Stamped<Family>>('meta', 'family', given)), null);
    },
    saveFamily(family) {
      return quietly('save the family', () => put('meta', 'family', stamp(family), given), undefined);
    },
    photo(id) {
      return quietly(
        'read a photo',
        async () => {
          const kept = await get<KeptPhoto>('photos', id, given);
          return kept === undefined ? null : new Blob([kept.bytes], { type: kept.type });
        },
        null,
      );
    },
    savePhoto(id, blob) {
      return quietly(
        'save a photo',
        async () => {
          // Read before the transaction opens: one left waiting on this would commit empty.
          const kept: KeptPhoto = { type: blob.type, bytes: await blob.arrayBuffer() };
          await put('photos', id, kept, given);
        },
        undefined,
      );
    },
    dropPhotos(keep) {
      return quietly(
        'drop photos',
        () =>
          transact(
            ['photos'],
            'readwrite',
            (transaction) => {
              const store = transaction.objectStore('photos');
              const keys = store.getAllKeys();
              keys.onsuccess = () => {
                for (const key of keys.result) if (!keep.has(String(key))) store.delete(key);
              };
            },
            given,
          ),
        undefined,
      );
    },
    clear() {
      return quietly('clear', () => emptyAll(given), undefined);
    },
  });

  return {
    open(userId) {
      if (userId !== openFor) generation += 1;
      openFor = userId;
      const given = generation;
      return quietly(
        'open',
        async () => {
          const [user, savedShape] = await Promise.all([get<string>('meta', 'user'), get<string>('meta', 'shape')]);
          if (user !== userId || savedShape !== shape) {
            await transact([...STORES], 'readwrite', (transaction) => {
              for (const name of STORES) transaction.objectStore(name).clear();
              transaction.objectStore('meta').put(userId, 'user');
              transaction.objectStore('meta').put(shape, 'shape');
            });
          }
          return handle(given);
        },
        noSavedCopy,
      );
    },
    forget() {
      generation += 1;
      openFor = null;
      return quietly('forget', emptyAll, undefined);
    },
  };
}

let device: SavedCopies | null = null;

/** The browser's device copy, one for the page (../../auth/session.tsx). The same object every call, so props built from it stay stable. */
export function deviceCopies(): SavedCopies {
  if (device === null) device = indexedDbCopies();
  return device;
}
