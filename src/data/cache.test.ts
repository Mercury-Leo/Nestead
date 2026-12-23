import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Base, Recipe, Task } from '../domain/types';
import { BACKGROUND_SAVE_MS, CachedCollection, cacheOf, onUnsaved, preloadStore, quietly, withCache } from './cache';
import { runDataStoreContract } from './collection.contract';
import { createLocalStore } from './local/localStore';
import { SAVE_EVERY_MS, rowsKeeper } from './offline/keeper';
import type { RowsKeeper } from './offline/keeper';
import { memoryCopies, memoryShelf } from './offline/memoryCopy';
import { noSavedCopy } from './offline/savedCopy';
import type { SavedCopy, SavedRows } from './offline/savedCopy';
import { ConnectionLost } from './types';
import type { ChangeListener, Collection } from './types';

// The cache must be invisible: a cached backend passes the same contract.
runDataStoreContract('local, cached', (familyId) => withCache(createLocalStore(familyId)), () => {
  localStorage.clear();
});

// With a device copy attached the cache is just as invisible.
const contractShelf = memoryShelf();
runDataStoreContract(
  'local, cached, with a device copy',
  async (familyId) => withCache(createLocalStore(familyId), await memoryCopies(contractShelf).open('u-contract')),
  () => {
    localStorage.clear();
    contractShelf.rows.clear();
    contractShelf.photos.clear();
  },
);

function task(id: string, title: string, updatedAt = '2026-09-27T10:00:00.000Z'): Task {
  return {
    id,
    familyId: 'f',
    createdAt: '2026-09-27T10:00:00.000Z',
    updatedAt,
    title,
    columnId: 'c',
    position: 1000,
    done: false,
  };
}

/**
 * A backend whose reads and writes wait until the test lets them finish, so
 * the order things land in is the test's to choose.
 */
function controlledSource(initial: Task[]) {
  let rows = initial;
  const reads: Array<{ resolve: (rows: Task[]) => void; reject: (error: Error) => void }> = [];
  const writes: Array<{ succeed: () => void; fail: (error?: Error) => void }> = [];
  const listeners = new Set<ChangeListener>();

  const later = <R>(result: () => R): Promise<R> =>
    new Promise<R>((resolve, reject) => {
      writes.push({ succeed: () => resolve(result()), fail: (error) => reject(error ?? new Error('refused')) });
    });

  const source: Collection<Task> = {
    list: vi.fn(() => new Promise<Task[]>((resolve, reject) => reads.push({ resolve, reject }))),
    create: vi.fn(),
    update: vi.fn((id: string, patch) =>
      later(() => {
        rows = rows.map((row) => (row.id === id ? { ...row, ...patch, updatedAt: '2026-09-27T11:00:00.000Z' } : row));
        return rows.find((row) => row.id === id) as Task;
      }),
    ),
    remove: vi.fn((id: string) =>
      later(() => {
        rows = rows.filter((row) => row.id !== id);
      }),
    ),
    subscribe: vi.fn((listener: ChangeListener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
  };

  return {
    source,
    /** Finishes the oldest outstanding read with the backend's rows as they are now. */
    finishRead: async (snapshot: Task[] = rows) => {
      reads.shift()?.resolve(snapshot);
      await flush();
    },
    /** Fails the oldest outstanding read, as a dropped connection would. */
    failRead: async () => {
      reads.shift()?.reject(new Error('Failed to fetch'));
      await flush();
    },
    pendingReads: () => reads.length,
    /** Confirms the oldest write, or refuses it (with `error`, or a plain refusal). */
    finishWrite: async (ok = true, error?: Error) => {
      const write = writes.shift();
      if (ok) write?.succeed();
      else write?.fail(error);
      await flush();
    },
    notify: () => listeners.forEach((listener) => listener()),
    rows: () => rows,
  };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

const titles = (cache: CachedCollection<Task>): string[] => cache.getSnapshot().rows.map((row) => row.title);

/** A device copy holding these tasks for family 'f', read at `readAt`. */
async function savedCopyWith(rows: Task[], readAt = 1_000): Promise<SavedCopy> {
  const copy = await memoryCopies().open('u1');
  await copy.saveRows('f', 'tasks', { rows, readAt, newest: null });
  return copy;
}

const keeperOf = (copy: SavedCopy): RowsKeeper<Task> => rowsKeeper<Task>(copy, 'f', 'tasks');

/** A keeper whose saved rows arrive when the test says, and whose saves are recorded. */
function controlledKeeper() {
  let arrive: (saved: SavedRows<Task> | null) => void = () => undefined;
  const keeper: RowsKeeper<Task> = {
    load: () => new Promise((resolve) => (arrive = resolve)),
    save: vi.fn(),
  };
  return {
    keeper,
    arrive: async (saved: SavedRows<Task> | null) => {
      arrive(saved);
      await flush();
      await flush();
    },
  };
}

/** Lets a memory copy's saved rows reach the cache. */
async function settleSaved(): Promise<void> {
  await flush();
  await flush();
}

describe('CachedCollection', () => {
  it('reads once however many watch, and is not loaded until then', async () => {
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source);

    cache.subscribe(() => undefined);
    cache.subscribe(() => undefined);
    expect(cache.getSnapshot().loaded).toBe(false);

    await backend.finishRead();

    expect(backend.source.list).toHaveBeenCalledTimes(1);
    expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: false, savedAt: null, fresh: true });
  });

  it('queues one more read for changes during a read, however many arrive', async () => {
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);

    backend.notify();
    backend.notify();
    backend.notify();
    await backend.finishRead();
    await backend.finishRead();

    expect(backend.source.list).toHaveBeenCalledTimes(2);
    expect(backend.pendingReads()).toBe(0);
  });

  it('shows an update at once and keeps what the backend returns', async () => {
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();

    const done = cache.update('1', { title: 'Recycling' });
    expect(titles(cache)).toEqual(['Recycling']);

    await backend.finishWrite();
    await done;
    expect(cache.getSnapshot().rows[0]?.updatedAt).toBe('2026-09-27T11:00:00.000Z');
  });

  it('clears a field patched to undefined, as the backends do', async () => {
    const backend = controlledSource([{ ...task('1', 'Bins'), icon: '🗑️' }]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();

    void cache.update('1', { icon: undefined });

    expect('icon' in (cache.getSnapshot().rows[0] as Task)).toBe(false);
  });

  it('puts the rows back when the backend refuses a write, and still rejects', async () => {
    const backend = controlledSource([task('1', 'Bins'), task('2', 'Dishes')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();

    const update = cache.update('1', { title: 'Recycling' });
    const remove = cache.remove('2');
    expect(titles(cache)).toEqual(['Recycling']);

    await backend.finishWrite(false);
    await backend.finishWrite(false);

    await expect(update).rejects.toThrow('refused');
    await expect(remove).rejects.toThrow('refused');
    expect(titles(cache)).toEqual(['Bins', 'Dishes']);
  });

  it('says when a write was undone, and whether the connection or the backend was why', async () => {
    const heard = vi.fn();
    const stop = onUnsaved(heard);
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();

    const offline = cache.update('1', { title: 'Recycling' });
    await backend.finishWrite(false, new ConnectionLost('tasks.update: TypeError: Failed to fetch'));
    await expect(offline).rejects.toBeInstanceOf(ConnectionLost);
    expect(titles(cache)).toEqual(['Bins']);
    expect(heard.mock.calls).toEqual([['offline']]);

    const refused = cache.update('1', { title: 'Recycling' });
    await backend.finishWrite(false);
    await expect(refused).rejects.toThrow('refused');
    expect(heard.mock.calls).toEqual([['offline'], ['refused']]);
    stop();
  });

  it('says nothing of a write made quietly, which still fails for its caller', async () => {
    const heard = vi.fn();
    const stop = onUnsaved(heard);
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();

    for (const error of [undefined, new ConnectionLost('offline')]) {
      const update = quietly(cache).update('1', { title: 'Recycling' });
      expect(titles(cache)).toEqual(['Recycling']);
      await backend.finishWrite(false, error);
      await expect(update).rejects.toThrow();
      const remove = quietly(cache).remove('1');
      await backend.finishWrite(false, error);
      await expect(remove).rejects.toThrow();
    }
    expect(titles(cache)).toEqual(['Bins']);
    expect(heard).not.toHaveBeenCalled();
    stop();
  });

  it('says when a photo could not be saved', async () => {
    const heard = vi.fn();
    const stop = onUnsaved(heard);
    const backend = createLocalStore('f-photos');
    const put = vi.fn().mockRejectedValueOnce(new Error('photos.put: too big')).mockRejectedValueOnce(new ConnectionLost('photos.put')).mockResolvedValue('f/a.jpg');
    const store = withCache({ ...backend, photos: { ...backend.photos, put } });

    await expect(store.photos.put(new Blob())).rejects.toThrow('too big');
    await expect(store.photos.put(new Blob())).rejects.toBeInstanceOf(ConnectionLost);
    expect(await store.photos.put(new Blob())).toBe('f/a.jpg');
    expect(heard.mock.calls).toEqual([['refused'], ['offline']]);
    stop();
  });

  it('says when no write is on its way, refused ones included, for a reload to wait on', async () => {
    // A fresh copy of the module: writes other cases leave unfinished count in this one's.
    vi.resetModules();
    const { CachedCollection, writesSettled } = await import('./cache');
    const backend = controlledSource([task('1', 'Bins'), task('2', 'Dishes')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();
    await writesSettled();

    const update = cache.update('1', { title: 'Recycling' });
    const remove = cache.remove('2').catch(() => undefined);
    let settled = false;
    void writesSettled().then(() => (settled = true));

    await backend.finishWrite();
    await update;
    expect(settled).toBe(false);
    await backend.finishWrite(false);
    await remove;
    await flush();
    expect(settled).toBe(true);
  });

  it('keeps a pending edit on top of a read that lands before the write does', async () => {
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();

    void cache.update('1', { title: 'Recycling' });
    backend.notify(); // someone else changed something
    await backend.finishRead([task('1', 'Bins'), task('2', 'Dishes', '2026-09-27T10:30:00.000Z')]);

    expect(titles(cache)).toEqual(['Recycling', 'Dishes']);
  });

  it('does not let a read from before a confirmed write undo it', async () => {
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();

    backend.notify(); // a read starts now, before the write below
    const before = [...backend.rows()];
    const update = cache.update('1', { title: 'Recycling' });
    await backend.finishWrite();
    await update;

    await backend.finishRead(before); // the old read lands late, without the write
    expect(titles(cache)).toEqual(['Recycling']);
    expect(backend.pendingReads()).toBe(0);
  });

  it("keeps somebody else's later change over our own confirmed write", async () => {
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();

    backend.notify();
    const update = cache.update('1', { title: 'Recycling' }); // confirmed at 11:00
    await backend.finishWrite();
    await update;

    await backend.finishRead([task('1', 'Compost', '2026-09-27T12:00:00.000Z')]);
    expect(titles(cache)).toEqual(['Compost']);
  });

  it('does not bring back a row removed while a read was out', async () => {
    const backend = controlledSource([task('1', 'Bins'), task('2', 'Dishes')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();

    backend.notify();
    const before = [...backend.rows()];
    const remove = cache.remove('2');
    await backend.finishWrite();
    await remove;

    await backend.finishRead(before);
    expect(titles(cache)).toEqual(['Bins']);
  });

  it('keeps rows for the next screen, re-reading behind them', async () => {
    vi.useFakeTimers();
    try {
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source);
      const stop = cache.subscribe(() => undefined);
      await backend.finishRead();
      stop();

      vi.advanceTimersByTime(60_000); // long enough to stop listening
      expect(backend.source.subscribe).toHaveBeenCalledTimes(1);

      cache.subscribe(() => undefined);
      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: false, savedAt: null, fresh: false });
      expect(backend.source.list).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('calls kept rows fresh again once a read lands, and says so even when it finds nothing new', async () => {
    vi.useFakeTimers();
    try {
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source);
      const stop = cache.subscribe(() => undefined);
      await backend.finishRead();
      expect(cache.getSnapshot().fresh).toBe(true);
      stop();

      // Coming straight back finds it still followed.
      vi.advanceTimersByTime(1_000);
      cache.subscribe(() => undefined)();
      expect(cache.getSnapshot().fresh).toBe(true);

      vi.advanceTimersByTime(60_000);
      // Already false when the next screen first draws, before it subscribes.
      expect(cache.getSnapshot().fresh).toBe(false);

      const heard = vi.fn();
      cache.subscribe(heard);
      await backend.finishRead();
      expect(cache.getSnapshot().fresh).toBe(true);
      expect(heard).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is not fresh from a read that began before the refresh it was asked for', async () => {
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);

    cache.refresh(); // the first read is still out, so another is queued
    await backend.finishRead();
    expect(cache.getSnapshot()).toMatchObject({ loaded: true, fresh: false });

    await backend.finishRead();
    expect(cache.getSnapshot().fresh).toBe(true);
  });

  it('is not made fresh by a read that lands once closed', async () => {
    vi.useFakeTimers();
    try {
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source);
      cache.subscribe(() => undefined)();
      vi.advanceTimersByTime(60_000);

      await backend.finishRead();
      expect(cache.getSnapshot()).toMatchObject({ loaded: true, fresh: false });
    } finally {
      vi.useRealTimers();
    }
  });

  describe('when a read fails', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('is not loaded, says so, and reads again until one lands', async () => {
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source);
      cache.subscribe(() => undefined);

      await backend.failRead();
      // Not an empty table: the screen must not show its empty state.
      expect(cache.getSnapshot()).toEqual({ rows: [], loaded: false, failed: true, savedAt: null, fresh: false });

      vi.advanceTimersByTime(1_000);
      expect(backend.source.list).toHaveBeenCalledTimes(2);
      await backend.finishRead();
      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: false, savedAt: null, fresh: true });
    });

    it('waits longer after each failure in a row', async () => {
      const backend = controlledSource([]);
      const cache = new CachedCollection(backend.source);
      cache.subscribe(() => undefined);

      await backend.failRead();
      vi.advanceTimersByTime(999);
      expect(backend.source.list).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1);
      expect(backend.source.list).toHaveBeenCalledTimes(2);

      await backend.failRead();
      vi.advanceTimersByTime(1_999);
      expect(backend.source.list).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(1);
      expect(backend.source.list).toHaveBeenCalledTimes(3);
    });

    it('reads at once on Try again, showing Loading until that read lands or fails', async () => {
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source);
      cache.subscribe(() => undefined);
      await backend.failRead();

      cache.retry();
      expect(backend.source.list).toHaveBeenCalledTimes(2);
      expect(cache.getSnapshot()).toEqual({ rows: [], loaded: false, failed: false, savedAt: null, fresh: false });

      await backend.failRead();
      expect(cache.getSnapshot().failed).toBe(true);
    });

    it('keeps the rows it had when a later read fails', async () => {
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source);
      cache.subscribe(() => undefined);
      await backend.finishRead();

      backend.notify();
      await backend.failRead();
      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: true, savedAt: null, fresh: false });

      vi.advanceTimersByTime(1_000);
      await backend.finishRead();
      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: false, savedAt: null, fresh: true });
    });

    it('reads again at once when the browser comes back online or the tab is shown', async () => {
      const backend = controlledSource([]);
      const cache = new CachedCollection(backend.source);
      cache.subscribe(() => undefined);

      await backend.failRead();
      window.dispatchEvent(new Event('online'));
      expect(backend.source.list).toHaveBeenCalledTimes(2);

      await backend.failRead();
      document.dispatchEvent(new Event('visibilitychange'));
      expect(backend.source.list).toHaveBeenCalledTimes(3);
    });

    it('reads open collections again when the tab comes back after a while away, not after a moment', async () => {
      let state: DocumentVisibilityState = 'visible';
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      const away = (ms: number): void => {
        state = 'hidden';
        document.dispatchEvent(new Event('visibilitychange'));
        vi.advanceTimersByTime(ms);
        state = 'visible';
        document.dispatchEvent(new Event('visibilitychange'));
      };
      try {
        const backend = controlledSource([task('1', 'Bins')]);
        const cache = new CachedCollection(backend.source);
        cache.subscribe(() => undefined);
        await backend.finishRead();

        away(5_000);
        expect(backend.source.list).toHaveBeenCalledTimes(1);

        away(30_000);
        expect(backend.source.list).toHaveBeenCalledTimes(2);
        // The rows stay on screen while the new read is out.
        expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: false, savedAt: null, fresh: false });
        await backend.finishRead([task('1', 'Bins'), task('2', 'Dishes')]);
        expect(titles(cache)).toEqual(['Bins', 'Dishes']);
      } finally {
        delete (document as { visibilityState?: unknown }).visibilityState;
      }
    });

    it('stops trying once nobody is watching', async () => {
      const backend = controlledSource([]);
      const cache = new CachedCollection(backend.source);
      const stop = cache.subscribe(() => undefined);
      await backend.failRead();
      stop();

      vi.advanceTimersByTime(60_000); // one retry, then long enough to close
      expect(backend.source.list).toHaveBeenCalledTimes(2);
      await backend.failRead();
      vi.advanceTimersByTime(600_000);
      window.dispatchEvent(new Event('online'));
      expect(backend.source.list).toHaveBeenCalledTimes(2);
    });
  });

  describe('with a device copy', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('shows the saved rows while the first read is out, then the fresh ones', async () => {
      const backend = controlledSource([task('1', 'Bins'), task('2', 'Dishes')]);
      const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
      cache.subscribe(() => undefined);
      await settleSaved();

      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: false, savedAt: 1_000, fresh: false });

      await backend.finishRead();
      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins'), task('2', 'Dishes')], loaded: true, failed: false, savedAt: null, fresh: true });
    });

    it('says the rows are fresh when the read finds nothing new', async () => {
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
      const heard = vi.fn();
      cache.subscribe(heard);
      await settleSaved();
      heard.mockClear();

      await backend.finishRead();
      expect(cache.getSnapshot().savedAt).toBeNull();
      expect(heard).toHaveBeenCalledTimes(1);
    });

    it('keeps the saved rows on show, loaded, when the read fails', async () => {
      vi.useFakeTimers();
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const backend = controlledSource([]);
      const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
      cache.subscribe(() => undefined);
      await settleSaved();

      await backend.failRead();
      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: true, savedAt: 1_000, fresh: false });
    });

    it('drops saved rows that arrive after the first read', async () => {
      const keeper = controlledKeeper();
      const backend = controlledSource([task('1', 'Recycling')]);
      const cache = new CachedCollection(backend.source, keeper.keeper);
      cache.subscribe(() => undefined);

      await backend.finishRead();
      await keeper.arrive({ rows: [task('1', 'Bins')], readAt: 1_000, newest: null });
      expect(titles(cache)).toEqual(['Recycling']);
      expect(cache.getSnapshot().savedAt).toBeNull();
    });

    it('lays a write confirmed before the saved rows arrive over them', async () => {
      const keeper = controlledKeeper();
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source, keeper.keeper);
      cache.subscribe(() => undefined);

      const update = cache.update('1', { title: 'Recycling' });
      await backend.finishWrite();
      await update;
      // Nothing has loaded, so base is not the table: saving it would replace the copy with one row.
      expect(keeper.keeper.save).not.toHaveBeenCalled();
      await keeper.arrive({ rows: [task('1', 'Bins')], readAt: 1_000, newest: null });

      expect(titles(cache)).toEqual(['Recycling']);
      expect(cache.getSnapshot().savedAt).toBe(1_000);
    });

    it('saves nothing for a write the backend refuses', async () => {
      const keeper = controlledKeeper();
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source, keeper.keeper);
      cache.subscribe(() => undefined);
      await backend.finishRead();
      vi.mocked(keeper.keeper.save).mockClear();

      const update = cache.update('1', { title: 'Recycling' });
      await backend.finishWrite(false);
      await expect(update).rejects.toThrow('refused');

      expect(keeper.keeper.save).not.toHaveBeenCalled();
      expect(titles(cache)).toEqual(['Bins']);
    });

    it('saves what a read returns and what a write confirms, never an edit on its way', async () => {
      const keeper = controlledKeeper();
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source, keeper.keeper);
      cache.subscribe(() => undefined);

      await backend.finishRead();
      expect(keeper.keeper.save).toHaveBeenLastCalledWith([task('1', 'Bins')], expect.any(Number));

      const update = cache.update('1', { title: 'Recycling' });
      expect(keeper.keeper.save).toHaveBeenCalledTimes(1);
      await backend.finishWrite();
      await update;
      expect(keeper.keeper.save).toHaveBeenLastCalledWith([{ ...task('1', 'Recycling'), updatedAt: '2026-09-27T11:00:00.000Z' }], expect.any(Number));
    });

    it('saves nothing from a failed read, and an empty table as empty', async () => {
      vi.useFakeTimers();
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const keeper = controlledKeeper();
      const backend = controlledSource([]);
      const cache = new CachedCollection(backend.source, keeper.keeper);
      cache.subscribe(() => undefined);

      await backend.failRead();
      expect(keeper.keeper.save).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1_000);
      await backend.finishRead();
      expect(keeper.keeper.save).toHaveBeenCalledWith([], expect.any(Number));
    });

    it('drops kept photos no recipe names once the recipes are saved', async () => {
      vi.useFakeTimers();
      const copy = await memoryCopies().open('u1');
      await copy.savePhoto('f/a.jpg', new Blob(['a']));
      await copy.savePhoto('f/b.jpg', new Blob(['b']));
      const recipes = [{ ...task('r1', 'Soup'), photoId: 'f/a.jpg' }] as unknown as Recipe[];
      const store = withCache(
        {
          ...createLocalStore('f'),
          recipes: { list: async () => recipes, create: vi.fn(), update: vi.fn(), remove: vi.fn(), subscribe: () => () => undefined },
        },
        copy,
      );

      store.recipes.subscribe(() => undefined);
      await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS);

      expect(await copy.photo('f/a.jpg')).not.toBeNull();
      expect(await copy.photo('f/b.jpg')).toBeNull();
    });

    it('treats the no-op copy as no copy: photos not kept, collections not kept', async () => {
      const backend = createLocalStore('f-none');
      const list = vi.spyOn(backend.shows, 'list');
      const store = withCache(backend, noSavedCopy);

      expect(store.photos.url).toBe(backend.photos.url);
      await cacheOf<Base>(store.shows).keepSaved(60_000);
      expect(list).not.toHaveBeenCalled();
    });

    it('reads and saves a collection nobody opened when its copy is missing or old, once', async () => {
      vi.useFakeTimers();
      const copy = await memoryCopies().open('u1');
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source, keeperOf(copy));

      const kept = cache.keepSaved(60_000);
      await settleSaved();
      await backend.finishRead();
      await kept;
      await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS);
      expect((await copy.rows<Task>('f', 'tasks'))?.rows).toEqual([task('1', 'Bins')]);

      await cache.keepSaved(60_000);
      expect(backend.source.list).toHaveBeenCalledTimes(1);
      expect(cache.getSnapshot().loaded).toBe(false);
    });

    it('saves Shows and Addresses in the background after sign-in, not History', async () => {
      vi.useFakeTimers();
      const copy = await memoryCopies().open('u1');
      const store = withCache(createLocalStore('f-background'), copy);

      preloadStore(store);
      await vi.advanceTimersByTimeAsync(BACKGROUND_SAVE_MS + SAVE_EVERY_MS);

      expect(await copy.rows('f-background', 'shows')).toMatchObject({ rows: [] });
      expect(await copy.rows('f-background', 'addresses')).toMatchObject({ rows: [] });
      expect(await copy.rows('f-background', 'taskCompletions')).toBeNull();
    });
  });
});

describe('showingSavedSince', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** A fresh copy of the module: collections other cases left open would count. */
  async function freshCache() {
    vi.resetModules();
    return import('./cache');
  }

  it('stays null when fresh rows replace the saved ones quickly', async () => {
    const { CachedCollection, SAVED_GRACE_MS, showingSavedSince } = await freshCache();
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
    cache.subscribe(() => undefined);
    await settleSaved();

    await vi.advanceTimersByTimeAsync(1_000);
    await backend.finishRead();
    await vi.advanceTimersByTimeAsync(SAVED_GRACE_MS);
    expect(showingSavedSince()).toBeNull();
  });

  it('gives when the saved rows were read once their read has failed', async () => {
    const { CachedCollection, showingSavedSince } = await freshCache();
    const backend = controlledSource([]);
    const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
    cache.subscribe(() => undefined);
    await settleSaved();
    expect(showingSavedSince()).toBeNull();

    await backend.failRead();
    expect(showingSavedSince()).toBe(1_000);
  });

  it('gives it once a read has been out for SAVED_GRACE_MS, and clears when the read lands', async () => {
    const { CachedCollection, SAVED_GRACE_MS, showingSavedSince } = await freshCache();
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
    cache.subscribe(() => undefined);
    await settleSaved();

    await vi.advanceTimersByTimeAsync(SAVED_GRACE_MS - 1);
    expect(showingSavedSince()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(showingSavedSince()).toBe(1_000);

    await backend.finishRead();
    expect(showingSavedSince()).toBeNull();
  });

  it('gives the oldest of several, and tells its listeners', async () => {
    const { CachedCollection, onShowingSaved, showingSavedSince } = await freshCache();
    const heard = vi.fn();
    onShowingSaved(heard);
    const older = controlledSource([]);
    const newer = controlledSource([]);
    new CachedCollection(older.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000))).subscribe(() => undefined);
    new CachedCollection(newer.source, keeperOf(await savedCopyWith([task('2', 'Dishes')], 2_000))).subscribe(() => undefined);
    await settleSaved();

    await newer.failRead();
    expect(showingSavedSince()).toBe(2_000);
    await older.failRead();
    expect(showingSavedSince()).toBe(1_000);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
