import type { Base } from '../../domain/types';
import type { Family } from '../types';
import type { CollectionName, SavedCopies, SavedCopy, SavedRows } from './savedCopy';
import { ROW_SHAPE } from './savedCopy';

/**
 * A device's storage, in memory: what memoryCopies() reads and writes. Shared
 * between calls the way storage is between launches, so a test can save,
 * "launch" again and find the copy, or launch under other row types.
 */
export interface MemoryShelf {
  user: string | null;
  shape: string | null;
  family: Family | null;
  rows: Map<string, SavedRows<unknown>>;
  photos: Map<string, Blob>;
}

export function memoryShelf(): MemoryShelf {
  return { user: null, shape: null, family: null, rows: new Map(), photos: new Map() };
}

/** The device copy kept on a MemoryShelf, for tests: the same promises as indexedDbCopy.ts. */
export function memoryCopies(shelf: MemoryShelf = memoryShelf(), shape: string = ROW_SHAPE): SavedCopies {
  const key = (familyId: string, name: CollectionName): string => `${familyId}/${name}`;
  const empty = (): void => {
    shelf.family = null;
    shelf.rows.clear();
    shelf.photos.clear();
  };

  // Raised by forget() and by open() for another user: a handle from an earlier
  // generation is stale, reads nothing and saves nothing.
  let generation = 0;
  let openFor: string | null = null;

  // Rows and the family are cloned in and out, as storage would: changing
  // what was saved or read must not change the copy.
  const handle = (given: number): SavedCopy => ({
    async rows<T extends Base>(familyId: string, name: CollectionName): Promise<SavedRows<T> | null> {
      if (given !== generation) return null;
      const saved = shelf.rows.get(key(familyId, name));
      return saved === undefined ? null : (structuredClone(saved) as SavedRows<T>);
    },
    async saveRows(familyId, name, saved) {
      if (given !== generation) return;
      shelf.rows.set(key(familyId, name), structuredClone(saved));
    },
    async family() {
      if (given !== generation) return null;
      return shelf.family === null ? null : structuredClone(shelf.family);
    },
    async saveFamily(family) {
      if (given !== generation) return;
      shelf.family = structuredClone(family);
    },
    async photo(id) {
      if (given !== generation) return null;
      return shelf.photos.get(id) ?? null;
    },
    async savePhoto(id, blob) {
      if (given !== generation) return;
      shelf.photos.set(id, blob);
    },
    async dropPhotos(keep) {
      if (given !== generation) return;
      for (const id of [...shelf.photos.keys()]) if (!keep.has(id)) shelf.photos.delete(id);
    },
    async clear() {
      if (given !== generation) return;
      empty();
    },
  });

  return {
    async open(userId) {
      if (userId !== openFor) generation += 1;
      openFor = userId;
      if (shelf.user !== userId || shelf.shape !== shape) {
        empty();
        shelf.user = userId;
        shelf.shape = shape;
      }
      return handle(generation);
    },
    async forget() {
      generation += 1;
      openFor = null;
      empty();
      shelf.user = null;
      shelf.shape = null;
    },
  };
}
