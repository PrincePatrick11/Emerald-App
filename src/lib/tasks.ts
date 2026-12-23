import type { LinkTargetKind, Task, TaskLink } from '../types';
import { sortItems } from './sortItems';
import { uniqueLinkTargets } from './internalLinkHtml';
import { linkItemKey } from './linkItems';

/**
 * The rules of the Tasks module that need no database: a task's links and the order of an entry's tasks. Pure, so the store,
 * the views and the tests share them.
 */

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
    found = uniqueLinkTargets(description).map((l) => ({ target_id: l.id, target_type: l.targetKind, label: l.label }));
    if (textLinkCache.size > TEXT_LINK_CACHE_LIMIT) textLinkCache.clear();
    textLinkCache.set(description, found);
  }
  return found;
}

/** The hand-set links that start at task `taskId` — not those of the entry it was created in (`incoming`). */
export function ownLinksOf(taskId: string, links: readonly TaskLink[]): TaskLink[] {
  return links.filter((l) => l.task_id === taskId && !l.incoming);
}

/** The links to task `taskId` from the entry it was created in (`incoming`; `target_id` is that entry). */
export function originLinksOf(taskId: string, links: readonly TaskLink[]): TaskLink[] {
  return links.filter((l) => l.task_id === taskId && l.incoming);
}

/**
 * The links of `task`: the hand-set ones first, then those only its
 * description holds. A chip pointing at the task itself is left out.
 */
export function linksOfTask(task: Pick<Task, 'id' | 'description'>, links: readonly TaskLink[]): TaskLinkTarget[] {
  const own = ownLinksOf(task.id, links);
  const hand = new Set(own.map(taskLinkKey));
  return [
    ...own.map((link) => ({ target_id: link.target_id, target_type: link.target_type, link })),
    ...descriptionLinks(task.description).filter((l) =>
      !hand.has(taskLinkKey(l)) && !(l.target_type === 'task' && l.target_id === task.id)),
  ];
}

/**
 * The tasks of an entry: those created in it (`incoming`) and those among
 * `sources`, what links to it (`linkSourcesOf`) — by hand or in their
 * description. In the order of `tasks`.
 */
export function tasksOfEntry(
  entryId: string,
  tasks: readonly Task[],
  links: readonly TaskLink[],
  sources: readonly { kind: LinkTargetKind; id: string }[],
): Task[] {
  const ids = new Set(sources.filter((s) => s.kind === 'task').map((s) => s.id));
  for (const link of links) if (link.incoming && link.target_id === entryId) ids.add(link.task_id);
  return tasks.filter((task) => ids.has(task.id));
}

/** The order of an entry's tasks and of the tag window: the open ones first, then the done ones, each newest first. */
export function sortLinkedTasks(tasks: readonly Task[]): Task[] {
  const newestFirst = (list: Task[]) => sortItems(list, 'date_desc', { date: (t) => t.created_at });
  return [...newestFirst(tasks.filter((t) => !t.completed)), ...newestFirst(tasks.filter((t) => t.completed))];
}
