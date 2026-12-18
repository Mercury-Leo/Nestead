import type { Base } from '../../domain/types';
import type { DataStore, Family } from '../types';

/**
 * What this device keeps of one signed-in user's family, so the app opens
 * with the last rows it saw instead of waiting on the network, and opens at
 * all without one (docs/superpowers/specs/2026-12-16-offline-copy-design.md).
 *
 * Every method that fails (storage full, private browsing, a database the
 * browser cannot open) behaves as if nothing were kept, and never throws: a
 * copy is a head start, never a reason the app cannot open.
 */

/** The collections a copy keeps rows for: every one in a DataStore. */
export type CollectionName = Exclude<keyof DataStore, 'familyId' | 'photos'>;

export interface SavedRows<T> {
  rows: T[];
  /** When the read these rows came from landed, in ms since the epoch. */
  readAt: number;
  /** The newest updatedAt among the rows, null when there are none. */
  newest: string | null;
}

export interface SavedCopy {
  rows<T extends Base>(familyId: string, name: CollectionName): Promise<SavedRows<T> | null>;
  /** Replaces what was saved for this collection. */
  saveRows<T extends Base>(familyId: string, name: CollectionName, saved: SavedRows<T>): Promise<void>;
  family(): Promise<Family | null>;
  saveFamily(family: Family): Promise<void>;
  photo(id: string): Promise<Blob | null>;
  savePhoto(id: string, blob: Blob): Promise<void>;
  /** Drops every kept photo whose id is not in `keep`. */
  dropPhotos(keep: ReadonlySet<string>): Promise<void>;
  /** Removes everything this copy holds. */
  clear(): Promise<void>;
}

/** Where a device keeps its copy. It holds one user's at a time. */
export interface SavedCopies {
  /**
   * The user's copy. Any other user's, or one saved under other row types, is deleted first.
   * A handle from before an open() for another user, or before a forget(), reads nothing and saves nothing.
   */
  open(userId: string): Promise<SavedCopy>;
  /** Deletes the copy, whoever's it is. Handles from before it read nothing and save nothing from then on. */
  forget(): Promise<void>;
}

/** The newest updatedAt among rows, for SavedRows.newest. */
export function newestOf(rows: readonly Base[]): string | null {
  let newest: string | null = null;
  for (const row of rows) if (newest === null || row.updatedAt > newest) newest = row.updatedAt;
  return newest;
}

/** A copy that keeps nothing: a session that is not remembered, or no storage. */
export const noSavedCopy: SavedCopy = {
  rows: async () => null,
  saveRows: async () => undefined,
  family: async () => null,
  saveFamily: async () => undefined,
  photo: async () => null,
  savePhoto: async () => undefined,
  dropPhotos: async () => undefined,
  clear: async () => undefined,
};

/** Copies that keep nothing anywhere: the default for AccountSession. */
export const noSavedCopies: SavedCopies = {
  open: async () => noSavedCopy,
  forget: async () => undefined,
};

/**
 * A fingerprint of the row types (src/domain/types.ts), set by `rowShape()` in
 * vite.config.ts. A copy saved under another one is dropped: rows of an old
 * shape must never reach screens written for a new one.
 */
export const ROW_SHAPE: string = __ROW_SHAPE__;
