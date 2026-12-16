// @vitest-environment node
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { indexedDbCopies } from './indexedDbCopy';
import { runSavedCopyCases } from './savedCopy.cases';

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
