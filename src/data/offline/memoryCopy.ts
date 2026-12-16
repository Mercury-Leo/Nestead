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

  // Rows and the family are cloned in and out, as storage would: changing
  // what was saved or read must not change the copy.
  const copy: SavedCopy = {
    async rows<T extends Base>(familyId: string, name: CollectionName): Promise<SavedRows<T> | null> {
      const saved = shelf.rows.get(key(familyId, name));
      return saved === undefined ? null : (structuredClone(saved) as SavedRows<T>);
    },
    async saveRows(familyId, name, saved) {
      shelf.rows.set(key(familyId, name), structuredClone(saved));
    },
    async family() {
      return shelf.family === null ? null : structuredClone(shelf.family);
    },
    async saveFamily(family) {
      shelf.family = structuredClone(family);
    },
    async photo(id) {
      return shelf.photos.get(id) ?? null;
    },
    async savePhoto(id, blob) {
      shelf.photos.set(id, blob);
    },
    async dropPhotos(keep) {
      for (const id of [...shelf.photos.keys()]) if (!keep.has(id)) shelf.photos.delete(id);
    },
    async clear() {
      empty();
    },
  };

  return {
    async open(userId) {
      if (shelf.user !== userId || shelf.shape !== shape) {
        empty();
        shelf.user = userId;
        shelf.shape = shape;
      }
      return copy;
    },
    async forget() {
      empty();
      shelf.user = null;
      shelf.shape = null;
    },
  };
}
