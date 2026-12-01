import { TASK_PRIORITIES, type Task, type TaskLink, type TaskPriority } from '../types';
import { localIsoDay } from './helpers';

/**
 * The rules of the Tasks module that need no database: the branch of a task,
 * the groups by due date and the tasks that link to an entry. Pure, so the
 * store, the views and the tests share them.
 */

/** `id` first, then all its subtasks at any depth, in the order of `tasks`. */
export function subtreeIds(tasks: readonly Task[], id: string): string[] {
  const children = new Map<string, string[]>();
  for (const t of tasks) {
    if (!t.parent_task_id) continue;
    const list = children.get(t.parent_task_id);
    if (list) list.push(t.id);
    else children.set(t.parent_task_id, [t.id]);
  }
  const ids = [id];
  // A set against a circle A → B → A from a broken backup.
  const seen = new Set(ids);
  for (let i = 0; i < ids.length; i++) {
    for (const child of children.get(ids[i]) ?? []) {
      if (seen.has(child)) continue;
      seen.add(child);
      ids.push(child);
    }
  }
  return ids;
}

/** Would task `id` under `parentId` leave the tree — is `parentId` the task itself or one of its subtasks? */
export function wouldLeaveTree(tasks: readonly Task[], id: string, parentId: string): boolean {
  return subtreeIds(tasks, id).includes(parentId);
}

/** The direct subtasks of `parentId`. */
export function subtasksOf(tasks: readonly Task[], parentId: string): Task[] {
  return tasks.filter((t) => t.parent_task_id === parentId);
}

/** A priority's colour — on the row's flag, in its menu and in the filter list. */
export const TASK_PRIORITY_COLORS: Record<TaskPriority, string> = {
  high: 'text-danger',
  medium: 'text-warning',
  low: 'text-success',
};

/** Highest first, as the row's menu and the filter list show them. */
export const PRIORITIES_HIGH_FIRST = [...TASK_PRIORITIES].reverse();

/** The groups of the view by due date, in their order: the done ones together at the end. */
export const DUE_GROUPS = ['overdue', 'today', 'thisWeek', 'later', 'none', 'done'] as const;
export type DueGroup = (typeof DUE_GROUPS)[number];

/** Where "today" and "this week" stand — local days `YYYY-MM-DD`. */
export interface DueFrame {
  today: string;
  /** The last day of the week `today` lies in. */
  weekEnd: string;
}

/**
 * The frame for `now`: the week ends on the day before `weekStartsOn`
 * (`Date.getDay()`: 0 = Sunday — enUS starts on Sunday, the other app
 * languages on Monday, `weekdaysInLocaleOrder`).
 */
export function dueFrame(now: Date, weekStartsOn: number): DueFrame {
  const daysLeft = (weekStartsOn + 6 - now.getDay()) % 7;
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysLeft);
  return { today: localIsoDay(now), weekEnd: localIsoDay(end) };
}

/**
 * The group of a task by its due date. A done task is never overdue: every
 * done one goes to "Done" at the end, whatever its date — whether it shows at
 * all is the setting "Show completed".
 */
export function dueGroupOf(task: Pick<Task, 'due_date' | 'completed'>, frame: DueFrame): DueGroup {
  if (task.completed) return 'done';
  const due = task.due_date;
  if (!due) return 'none';
  // ISO days compare as strings.
  if (due < frame.today) return 'overdue';
  if (due === frame.today) return 'today';
  if (due <= frame.weekEnd) return 'thisWeek';
  return 'later';
}

/** The tasks by group, every group present (empty or not), each in the order of `tasks`. */
export function groupByDue(tasks: readonly Task[], frame: DueFrame): Record<DueGroup, Task[]> {
  const groups = Object.fromEntries(DUE_GROUPS.map((g) => [g, [] as Task[]])) as Record<DueGroup, Task[]>;
  for (const task of tasks) groups[dueGroupOf(task, frame)].push(task);
  return groups;
}

/**
 * The tasks that link to entry `entryId` (#42: the "Tasks" section of an
 * entry's sidebar), in the order of `tasks`. Only those in `tasks` — the
 * store holds the active ones and their links.
 */
export function tasksLinkingTo(tasks: readonly Task[], links: readonly TaskLink[], entryId: string): Task[] {
  const linking = new Set(links.filter((l) => l.target_type === 'entry' && l.target_id === entryId).map((l) => l.task_id));
  return linking.size ? tasks.filter((t) => linking.has(t.id)) : [];
}
