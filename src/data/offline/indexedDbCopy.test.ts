// @vitest-environment node
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OPEN_TIMEOUT_MS, indexedDbCopies } from './indexedDbCopy';
import { runSavedCopyCases } from './savedCopy.cases';
import type { SavedCopy } from './savedCopy';

const FAMILY = { id: 'f1', name: 'The Levis', joinCode: 'CODE1' };

/** A factory whose open request never answers until the test fires one of its handlers. */
function stalledFactory() {
  const request: { result?: unknown; onsuccess?: (event: Event) => void; onblocked?: (event: Event) => void } = {};
  const factory = { open: vi.fn(() => request) } as unknown as IDBFactory;
  return { factory, request };
}

runSavedCopyCases('IndexedDB', () => {
  const factory = new IDBFactory();
  return (shape = 'shape-1') => indexedDbCopies(factory, shape);
});

describe('the IndexedDB copy when storage fails', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps nothing, and never throws, without IndexedDB', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const copies = indexedDbCopies(undefined, 'shape-1');
    const copy = await copies.open('u1');
    await copy.saveRows('f1', 'tasks', { rows: [], readAt: 1, newest: null });
    expect(await copy.rows('f1', 'tasks')).toBeNull();
    expect(await copy.family()).toBeNull();
    await expect(copies.forget()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });

  it('keeps nothing when the database does not open within OPEN_TIMEOUT_MS, and closes it if it opens later', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { factory, request } = stalledFactory();
      let copy: SavedCopy | null = null;
      void indexedDbCopies(factory, 'shape-1')
        .open('u1')
        .then((opened) => (copy = opened));

      await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS - 1);
      expect(copy).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(copy).not.toBeNull();
      expect(await copy!.family()).toBeNull();

      const late = { close: vi.fn() };
      request.result = late;
      request.onsuccess?.(new Event('success'));
      expect(late.close).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps nothing, at once, when another tab blocks the open', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { factory, request } = stalledFactory();
    const opening = indexedDbCopies(factory, 'shape-1').open('u1');
    request.onblocked?.(new Event('blocked'));
    expect(await (await opening).family()).toBeNull();
  });

  it('closes for a newer build or a deletion rather than block it, and opens again next time', async () => {
    const factory = new IDBFactory();
    const copies = indexedDbCopies(factory, 'shape-1');
    const copy = await copies.open('u1');
    await copy.saveFamily(FAMILY);

    // Resolves only once every open connection has closed.
    await new Promise<void>((resolve, reject) => {
      const deleting = factory.deleteDatabase('nestead-copy');
      deleting.onsuccess = () => resolve();
      deleting.onerror = () => reject(deleting.error);
    });

    const again = await copies.open('u1');
    expect(await again.family()).toBeNull();
    await again.saveFamily(FAMILY);
    expect(await again.family()).toEqual(FAMILY);
  });

  it('keeps nothing when the browser refuses to open the database', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const refusing = {
      open: () => {
        throw new DOMException('The user denied permission to store data', 'SecurityError');
      },
    } as unknown as IDBFactory;
    const copy = await indexedDbCopies(refusing, 'shape-1').open('u1');
    await copy.saveFamily({ id: 'f1', name: 'The Levis', joinCode: 'CODE1' });
    expect(await copy.family()).toBeNull();
  });
});
