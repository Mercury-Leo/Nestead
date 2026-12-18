import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '../../domain/types';
import { SAVE_EVERY_MS, rowsKeeper } from './keeper';
import { memoryCopies } from './memoryCopy';

function task(id: string, updatedAt: string): Task {
  return { id, familyId: 'f1', createdAt: updatedAt, updatedAt, title: id, columnId: 'c', position: 1000, done: false };
}

const one = [task('1', '2026-12-01T10:00:00.000Z')];
const two = [...one, task('2', '2026-12-01T11:00:00.000Z')];

describe('rowsKeeper', () => {
  let state: DocumentVisibilityState = 'visible';

  beforeEach(() => {
    vi.useFakeTimers();
    state = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (document as { visibilityState?: unknown }).visibilityState;
  });

  it('saves the latest rows once, a second after the first change', async () => {
    const copy = await memoryCopies().open('u1');
    const saveRows = vi.spyOn(copy, 'saveRows');
    const keeper = rowsKeeper<Task>(copy, 'f1', 'tasks');

    keeper.save(one, 100);
    keeper.save(two, 200);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS - 1);
    expect(saveRows).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(saveRows).toHaveBeenCalledTimes(1);
    expect(await keeper.load()).toEqual({ rows: two, readAt: 200, newest: '2026-12-01T11:00:00.000Z' });
  });

  it('saves at once when the tab is hidden or the page goes away', async () => {
    const copy = await memoryCopies().open('u1');
    const saveRows = vi.spyOn(copy, 'saveRows');
    const keeper = rowsKeeper<Task>(copy, 'f1', 'tasks');

    keeper.save(one, 100);
    state = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(saveRows).toHaveBeenCalledTimes(1);

    keeper.save(two, 200);
    window.dispatchEvent(new Event('pagehide'));
    expect(saveRows).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS);
    expect(saveRows).toHaveBeenCalledTimes(2);
  });

  it('tells afterSave which rows it saved', async () => {
    const copy = await memoryCopies().open('u1');
    const afterSave = vi.fn();
    rowsKeeper<Task>(copy, 'f1', 'recipes', afterSave).save(two, 200);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS);
    expect(afterSave).toHaveBeenCalledWith(two);
  });
});
