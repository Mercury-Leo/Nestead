import { describe, expect, it } from 'vitest';
import type { Task } from '../../domain/types';
import type { Family } from '../types';
import type { SavedCopies, SavedRows } from './savedCopy';

/** One device's storage: each call is a launch of a build with this row shape. */
export type Launch = (shape?: string) => SavedCopies;

const FAMILY: Family = { id: 'f1', name: 'The Levis', joinCode: 'CODE1' };

function task(id: string, title: string): Task {
  return {
    id,
    familyId: 'f1',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    title,
    columnId: 'c',
    position: 1000,
    done: false,
  };
}

const saved = (...titles: string[]): SavedRows<Task> => ({
  rows: titles.map((title, index) => task(`t${index}`, title)),
  readAt: 1_765_000_000_000,
  newest: titles.length === 0 ? null : '2026-12-01T10:00:00.000Z',
});

const photo = (text: string): Blob => new Blob([text], { type: 'image/jpeg' });

/**
 * What every SavedCopies owes (savedCopy.ts), run against each one: memory
 * (memoryCopy.test.ts) and IndexedDB (indexedDbCopy.test.ts). `device()`
 * gives fresh storage for each case; calling what it returns again is the
 * next launch on that device.
 */
export function runSavedCopyCases(name: string, device: () => Launch): void {
  describe(`saved copy: ${name}`, () => {
    it('gives back the rows saved, per family and collection', async () => {
      const copy = await device()().open('u1');
      await copy.saveRows('f1', 'tasks', saved('Bins'));
      expect(await copy.rows('f1', 'tasks')).toEqual(saved('Bins'));
      expect(await copy.rows('f1', 'columns')).toBeNull();
      expect(await copy.rows('f2', 'tasks')).toBeNull();
    });

    it('replaces the rows saved before, an empty table included', async () => {
      const copy = await device()().open('u1');
      await copy.saveRows('f1', 'tasks', saved('Bins', 'Dishes'));
      await copy.saveRows('f1', 'tasks', saved());
      expect(await copy.rows('f1', 'tasks')).toEqual(saved());
    });

    it('keeps the family and photos', async () => {
      const copy = await device()().open('u1');
      await copy.saveFamily(FAMILY);
      await copy.savePhoto('f1/a.jpg', photo('a'));
      expect(await copy.family()).toEqual(FAMILY);
      const kept = await copy.photo('f1/a.jpg');
      expect(await kept?.text()).toBe('a');
      expect(kept?.type).toBe('image/jpeg');
      expect(await copy.photo('f1/b.jpg')).toBeNull();
    });

    it('drops the photos it is not told to keep', async () => {
      const copy = await device()().open('u1');
      await copy.savePhoto('f1/a.jpg', photo('a'));
      await copy.savePhoto('f1/b.jpg', photo('b'));
      await copy.dropPhotos(new Set(['f1/a.jpg']));
      expect(await copy.photo('f1/a.jpg')).not.toBeNull();
      expect(await copy.photo('f1/b.jpg')).toBeNull();
    });

    it('is there again at the next launch of a build with the same row shape', async () => {
      const launch = device();
      const first = await launch('shape-1').open('u1');
      await first.saveRows('f1', 'tasks', saved('Bins'));
      await first.saveFamily(FAMILY);
      const again = await launch('shape-1').open('u1');
      expect(await again.rows('f1', 'tasks')).toEqual(saved('Bins'));
      expect(await again.family()).toEqual(FAMILY);
    });

    it('is gone at the launch of a build with other row types', async () => {
      const launch = device();
      const first = await launch('shape-1').open('u1');
      await first.saveRows('f1', 'tasks', saved('Bins'));
      await first.saveFamily(FAMILY);
      const later = await launch('shape-2').open('u1');
      expect(await later.rows('f1', 'tasks')).toBeNull();
      expect(await later.family()).toBeNull();
    });

    it('a build of other row types never reads what an older build, still open, saves after it', async () => {
      const launch = device();
      const older = await launch('shape-1').open('u1');
      const newer = await launch('shape-2').open('u1');
      await older.saveRows('f1', 'tasks', saved('Bins'));
      await older.saveFamily(FAMILY);
      expect(await newer.rows('f1', 'tasks')).toBeNull();
      expect(await newer.family()).toBeNull();
      const relaunched = await launch('shape-2').open('u1');
      expect(await relaunched.rows('f1', 'tasks')).toBeNull();
      expect(await relaunched.family()).toBeNull();

      await newer.saveRows('f1', 'tasks', saved('Dishes'));
      await newer.saveFamily(FAMILY);
      expect(await relaunched.rows('f1', 'tasks')).toEqual(saved('Dishes'));
      expect(await relaunched.family()).toEqual(FAMILY);
    });

    it("deletes the first user's copy when another opens one", async () => {
      const launch = device();
      const first = await launch().open('u1');
      await first.saveRows('f1', 'tasks', saved('Bins'));
      await first.saveFamily(FAMILY);
      await first.savePhoto('f1/a.jpg', photo('a'));
      const second = await launch().open('u2');
      expect(await second.rows('f1', 'tasks')).toBeNull();
      expect(await second.family()).toBeNull();
      expect(await second.photo('f1/a.jpg')).toBeNull();
      expect(await (await launch().open('u1')).family()).toBeNull();
    });

    it('empties on clear(), and everything goes on forget()', async () => {
      const launch = device();
      const copy = await launch().open('u1');
      await copy.saveRows('f1', 'tasks', saved('Bins'));
      await copy.saveFamily(FAMILY);
      await copy.clear();
      expect(await copy.rows('f1', 'tasks')).toBeNull();
      expect(await copy.family()).toBeNull();

      await copy.saveFamily(FAMILY);
      await launch().forget();
      expect(await (await launch().open('u1')).family()).toBeNull();
    });

    it('a copy forgotten saves nothing more', async () => {
      const copies = device()();
      const copy = await copies.open('u1');
      await copies.forget();
      await copy.saveRows('f1', 'tasks', saved('Bins'));
      await copy.saveFamily(FAMILY);
      await copy.savePhoto('f1/a.jpg', photo('a'));
      expect(await copy.rows('f1', 'tasks')).toBeNull();
      const again = await copies.open('u1');
      expect(await again.rows('f1', 'tasks')).toBeNull();
      expect(await again.family()).toBeNull();
      expect(await again.photo('f1/a.jpg')).toBeNull();
    });

    it('a save still on its way when the copy is forgotten does not survive', async () => {
      const copies = device()();
      const copy = await copies.open('u1');
      const saving = copy.saveRows('f1', 'tasks', saved('Bins'));
      await copies.forget();
      await saving;
      const again = await copies.open('u1');
      expect(await again.rows('f1', 'tasks')).toBeNull();
    });

    it('a copy opened for another user since saves nothing more', async () => {
      const copies = device()();
      const first = await copies.open('u1');
      const second = await copies.open('u2');
      await first.saveRows('f1', 'tasks', saved('Bins'));
      expect(await second.rows('f1', 'tasks')).toBeNull();
      await second.saveRows('f1', 'tasks', saved('Dishes'));
      expect(await second.rows('f1', 'tasks')).toEqual(saved('Dishes'));
    });

    it('opening again for the same user keeps the earlier copy saving', async () => {
      const copies = device()();
      const first = await copies.open('u1');
      const again = await copies.open('u1');
      await first.saveRows('f1', 'tasks', saved('Bins'));
      expect(await again.rows('f1', 'tasks')).toEqual(saved('Bins'));
    });
  });
}
