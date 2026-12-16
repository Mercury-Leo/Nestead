import type { Base } from '../../domain/types';
import type { CollectionName, SavedCopy, SavedRows } from './savedCopy';
import { newestOf } from './savedCopy';

/** How often one collection's rows are written to the device copy, at most. */
export const SAVE_EVERY_MS = 1_000;

/** One collection's part of the device copy, as the row cache sees it (../cache.ts). */
export interface RowsKeeper<T extends Base> {
  /** The rows saved on an earlier visit, or null. Never rejects. */
  load(): Promise<SavedRows<T> | null>;
  /**
   * Saves `rows`, read at `readAt`. Batched: the latest call within
   * SAVE_EVERY_MS of the first wins, and a tab being hidden or closed saves
   * at once, so ticking through a list writes once a second, not per tick.
   */
  save(rows: T[], readAt: number): void;
}

/** Keepers holding rows not yet written, flushed when the tab is hidden or the page goes. */
const unsaved = new Set<() => void>();
let watchingHide = false;

function watchHide(): void {
  if (watchingHide || typeof window === 'undefined') return;
  watchingHide = true;
  const flushAll = (): void => {
    for (const flush of [...unsaved]) flush();
  };
  window.addEventListener('pagehide', flushAll);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
  });
}

/** `afterSave` hears each set of rows as it is written (the recipes prune kept photos with it, ../cache.ts). */
export function rowsKeeper<T extends Base>(copy: SavedCopy, familyId: string, name: CollectionName, afterSave?: (rows: T[]) => void): RowsKeeper<T> {
  let latest: SavedRows<T> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    unsaved.delete(flush);
    if (latest === null) return;
    const saved = latest;
    latest = null;
    void copy.saveRows(familyId, name, saved);
    afterSave?.(saved.rows);
  };

  return {
    load: () => copy.rows<T>(familyId, name),
    save(rows, readAt) {
      latest = { rows, readAt, newest: newestOf(rows) };
      watchHide();
      unsaved.add(flush);
      if (timer === null) timer = setTimeout(flush, SAVE_EVERY_MS);
    },
  };
}
