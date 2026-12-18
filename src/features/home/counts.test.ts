import { describe, expect, it } from 'vitest';
import type { ListItem, Task } from '../../domain/types';
import { boardCounts, itemsToBuy } from './counts';

/** 18 December 2026, mid-morning, local time. */
const NOW = new Date(2026, 11, 18, 9, 30);

function task(title: string, row: Partial<Task> = {}): Task {
  return { id: title, familyId: 'f', createdAt: '', updatedAt: '', title, columnId: 'c', position: 1, done: false, ...row };
}

function item(name: string, checked: boolean): ListItem {
  return { id: name, familyId: 'f', createdAt: '', updatedAt: '', name, section: 'Produce', parts: [], checked };
}

describe('boardCounts', () => {
  it('counts open tasks, those due today and the late ones; a done task counts for none', () => {
    const tasks = [
      task('today', { dueDate: '2026-12-18' }),
      task('yesterday', { dueDate: '2026-12-17' }),
      task('tomorrow', { dueDate: '2026-12-19' }),
      task('undated'),
      task('done', { done: true, dueDate: '2026-12-10' }),
    ];
    expect(boardCounts(tasks, NOW)).toEqual({ open: 4, dueToday: 1, late: 1 });
  });

  it('counts nothing on an empty board', () => {
    expect(boardCounts([], NOW)).toEqual({ open: 0, dueToday: 0, late: 0 });
  });
});

describe('itemsToBuy', () => {
  it('counts what is not ticked off', () => {
    expect(itemsToBuy([item('Milk', false), item('Eggs', true), item('Tape', false)])).toBe(2);
  });
});
