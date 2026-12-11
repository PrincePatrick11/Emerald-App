import { TASK_PRIORITIES, type LinkTargetKind, type Task, type TaskLink, type TaskPriority } from '../types';
import { localIsoDay } from './helpers';
import { sortItems } from './sortItems';
import { weekdaysInLocaleOrder } from './formatDate';
import { extractInternalLinks, isValidLinkTarget, linkTargetKindOf } from './internalLinkHtml';
import { linkItemKey } from './linkItems';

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

/** "Priority: High" — the tooltip of a priority's flag. */
export function priorityLabel(t: (key: string) => string, priority: TaskPriority): string {
  return `${t('tasks.filter.priority')}: ${t('tasks.priority.' + priority)}`;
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

/** The frame for now, the week starting on the chosen day (Settings → General) or as the app's language has it. */
export function currentDueFrame(): DueFrame {
  return dueFrame(new Date(), weekdaysInLocaleOrder()[0]);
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
 * One link of a task as the app shows and counts it. A task has two kinds:
 * those set by hand (`task_links`, `link` is the row) and those that stand in
 * its description as link chips (#222, `link` absent). A target that is both
 * counts as set by hand — removing the chip from the text leaves it.
 */
export interface TaskLinkTarget {
  target_id: string;
  target_type: LinkTargetKind;
  /** The hand-set row; absent for a link that stands only in the description. */
  link?: TaskLink;
  /** The title the chip stored, for a target that is gone. */
  label?: string;
}

/** A link's target as the key link items and chips are looked up by (`linkItemKey`): `entry:id` or `task:id`. */
export function taskLinkKey(link: Pick<TaskLinkTarget, 'target_id' | 'target_type'>): string {
  return linkItemKey({ id: link.target_id, targetKind: link.target_type });
}

/**
 * A link as a chip's target: a target in the trash or gone for good reads the
 * title its chip stored, else `goneLabel` ("Deleted") — a hand-set row stores none.
 */
export function taskLinkTarget(link: TaskLinkTarget, goneLabel: string): { id: string; targetKind: LinkTargetKind; label: string } {
  return { id: link.target_id, targetKind: link.target_type, label: link.label || goneLabel };
}

/** How many descriptions `descriptionLinks` remembers before it starts over: they change while typing. */
const TEXT_LINK_CACHE_LIMIT = 500;
const textLinkCache = new Map<string, TaskLinkTarget[]>();

/** The link chips of a description, each target once, in text order. Cached per text. */
export function descriptionLinks(description: string): TaskLinkTarget[] {
  if (!description) return [];
  let found = textLinkCache.get(description);
  if (!found) {
    const seen = new Set<string>();
    found = [];
    for (const chip of extractInternalLinks(description)) {
      if (!isValidLinkTarget(chip)) continue;
      const link: TaskLinkTarget = { target_id: chip.id, target_type: linkTargetKindOf(chip.targetKind), label: chip.label };
      const key = taskLinkKey(link);
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(link);
    }
    if (textLinkCache.size > TEXT_LINK_CACHE_LIMIT) textLinkCache.clear();
    textLinkCache.set(description, found);
  }
  return found;
}

/**
 * The links of `task`: the hand-set ones first, then those only its
 * description holds. A chip pointing at the task itself is left out.
 */
export function linksOfTask(task: Pick<Task, 'id' | 'description'>, links: readonly TaskLink[]): TaskLinkTarget[] {
  const own = links.filter((l) => l.task_id === task.id);
  const hand = new Set(own.map(taskLinkKey));
  return [
    ...own.map((link) => ({ target_id: link.target_id, target_type: link.target_type, link })),
    ...descriptionLinks(task.description).filter((l) =>
      !hand.has(taskLinkKey(l)) && !(l.target_type === 'task' && l.target_id === task.id)),
  ];
}

/**
 * The tasks that link to entry `entryId` (#42: the "Tasks" section of an
 * entry's sidebar), by hand or in their description, in the order of
 * `tasks`. Only those in `tasks` — the store holds the active ones and their links.
 */
export function tasksLinkingTo(tasks: readonly Task[], links: readonly TaskLink[], entryId: string): Task[] {
  const linking = new Set(links.filter((l) => l.target_type === 'entry' && l.target_id === entryId).map((l) => l.task_id));
  return tasks.filter((t) => linking.has(t.id)
    || descriptionLinks(t.description).some((l) => l.target_type === 'entry' && l.target_id === entryId));
}

/**
 * The order of an entry's "Tasks" section: the open ones first, the soonest
 * due on top (those without a date after them), then by priority, high
 * first; the done ones at the end. Otherwise the order of `tasks` stays.
 */
export function sortLinkedTasks(tasks: readonly Task[]): Task[] {
  const open = sortItems(tasks.filter((t) => !t.completed), 'due_asc', {
    date: (t) => t.created_at,
    due: (t) => t.due_date,
    tiebreak: (a, b) => PRIORITIES_HIGH_FIRST.indexOf(a.priority) - PRIORITIES_HIGH_FIRST.indexOf(b.priority),
  });
  return [...open, ...tasks.filter((t) => t.completed)];
}
