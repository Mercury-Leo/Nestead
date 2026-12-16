// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ROW_SHAPE, newestOf, noSavedCopies } from './savedCopy';

describe('savedCopy', () => {
  it('knows the row shape of this build', () => {
    expect(ROW_SHAPE).toMatch(/^[0-9a-f]{12}$/);
  });

  it('finds the newest version among rows, and none in an empty table', () => {
    const row = (updatedAt: string) => ({ id: updatedAt, familyId: 'f', createdAt: updatedAt, updatedAt });
    expect(newestOf([row('2026-12-01T10:00:00.000Z'), row('2026-12-03T10:00:00.000Z'), row('2026-12-02T10:00:00.000Z')])).toBe('2026-12-03T10:00:00.000Z');
    expect(newestOf([])).toBeNull();
  });

  it('has a copy that keeps nothing, for sessions that are not remembered', async () => {
    const copy = await noSavedCopies.open('u1');
    await copy.saveRows('f1', 'tasks', { rows: [], readAt: 1, newest: null });
    await copy.saveFamily({ id: 'f1', name: 'The Levis', joinCode: 'CODE1' });
    expect(await copy.rows('f1', 'tasks')).toBeNull();
    expect(await copy.family()).toBeNull();
  });
});
