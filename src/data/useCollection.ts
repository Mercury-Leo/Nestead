import { useSyncExternalStore } from 'react';
import type { Base } from '../domain/types';
import { cacheOf, onShowingSaved, showingSavedSince, writesSettled } from './cache';
import type { Rows } from './cache';
import type { Collection } from './types';

/**
 * Live rows from a collection, and whether the first read has landed yet.
 * Every screen watching one collection shares one copy of its rows (see
 * cache.ts), which follows changes from anywhere, including another tab.
 *
 * `loaded` lets a screen tell "no rows" from "not read yet", so an empty state
 * or a "not found" never flashes up before the data arrives. `failed` before
 * `loaded` means the read did not work: the screen shows `<LoadFailed>` in place
 * of Loading, whose Try again calls retryCollections(). The cache keeps
 * retrying meanwhile. A write nobody asked for (the board's tidying) waits for
 * `fresh`: rows on show may be older than the backend's.
 */
export function useCollectionState<T extends Base>(collection: Collection<T>): Rows<T> {
  const cache = cacheOf(collection);
  return useSyncExternalStore(cache.subscribe, cache.getSnapshot);
}

/** Live rows from a collection. See useCollectionState. */
export function useCollection<T extends Base>(collection: Collection<T>): T[] {
  return useCollectionState(collection).rows;
}

/**
 * Starts reading a collection for a screen that is about to open, so its rows
 * can be there when it mounts. If nothing watches it, the cache closes it after
 * its linger (cache.ts); calling again while it is open costs nothing.
 */
export function preloadCollection<T extends Base>(collection: Collection<T>): void {
  cacheOf(collection).preload();
}

/** Resolves once no write is on its way to the backend, in any collection (cache.ts). */
export { writesSettled };

/**
 * onUnsaved() hears each write that was undone, and why; quietly() is a
 * collection whose writes it does not hear, for changes nobody asked for (cache.ts).
 */
export { onUnsaved, quietly } from './cache';

/**
 * Reads again now those of these collections whose read failed, for a
 * screen's Try again (cache.ts retry()). The rest are left alone.
 */
export function retryCollections(...collections: Array<Collection<Base>>): void {
  for (const collection of collections) {
    const cache = cacheOf(collection);
    if (cache.getSnapshot().failed) cache.retry();
  }
}

/**
 * When the oldest of this device's saved rows on show were read, while a
 * collection shows them because its read failed or is slow; else null
 * (cache.ts showingSavedSince()). For the offline banner.
 */
export function useShowingSavedSince(): number | null {
  return useSyncExternalStore(onShowingSaved, showingSavedSince);
}
