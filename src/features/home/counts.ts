import type { ListItem, Task } from '../../domain/types';
import { isOverdue, toIsoDate } from '../board/recurrence';

/** Home's Board card: open tasks (what the sidebar counts), those due today, and the late ones. */
export interface BoardCounts {
  open: number;
  dueToday: number;
  late: number;
}

export function boardCounts(tasks: readonly Task[], now: Date): BoardCounts {
  const today = toIsoDate(now);
  const counts: BoardCounts = { open: 0, dueToday: 0, late: 0 };
  for (const task of tasks) {
    if (task.done) continue;
    counts.open += 1;
    if (task.dueDate === today) counts.dueToday += 1;
    else if (isOverdue(task, now)) counts.late += 1;
  }
  return counts;
}

/** Home's Lists card: what is still to buy. */
export function itemsToBuy(items: readonly ListItem[]): number {
  return items.filter((item) => !item.checked).length;
}
