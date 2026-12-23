import { linkItemKey } from '../lib/linkItems';
import { ownLinksOf, taskLinkKey } from '../lib/tasks';
import type { WriteOptions } from '../lib/stamp';
import type { LinkTargetKind } from '../types';
import { useTaskStore } from './taskStore';

/**
 * A task while its page edits it, in the shape the edit's baseline holds
 * (`entryEdit`, `useEntryEditor`): the description as `content`, and the links
 * set by hand. The tick is not part of the edit — it acts at once, and
 * Cancel leaves it.
 */
export interface TaskEditFields {
  title: string;
  content: string;
  tags: string[];
  category_id: string | null;
  created_at: string;
  /** The links set by hand, sorted: their order means nothing, so it must not count as a change. */
  links: { id: string; targetKind: LinkTargetKind }[];
}

/** A description the editor emptied reads `<p></p>`: saved as empty as one never written. */
const descriptionOf = (html: string): string => (html === '<p></p>' ? '' : html);

/** The saved state of task `id`; `null` once it is gone. */
export function taskEditFields(id: string): TaskEditFields | null {
  const { tasks, links } = useTaskStore.getState();
  const task = tasks.find((t) => t.id === id);
  if (!task) return null;
  return {
    title: task.title,
    content: task.description,
    tags: task.tags,
    category_id: task.category_id,
    created_at: task.created_at,
    links: ownLinksOf(id, links)
      .map((l) => ({ id: l.target_id, targetKind: l.target_type }))
      .sort((a, b) => linkItemKey(a).localeCompare(linkItemKey(b))),
  };
}

/** Saves what `patch` names; `links` is the whole list, brought about by adding and removing what differs. */
export async function saveTaskEdit(id: string, patch: Partial<TaskEditFields>, options?: WriteOptions): Promise<void> {
  const { content, links, ...fields } = patch;
  const { updateTask, addLink, removeLink } = useTaskStore.getState();
  await updateTask(id, { ...fields, ...(content === undefined ? {} : { description: descriptionOf(content) }) }, options);
  if (!links || !taskEditFields(id)) return;
  const current = ownLinksOf(id, useTaskStore.getState().links);
  const wanted = new Set(links.map(linkItemKey));
  const present = new Set(current.map(taskLinkKey));
  for (const row of current) {
    if (!wanted.has(taskLinkKey(row))) await removeLink(row.id);
  }
  for (const link of links) {
    if (!present.has(linkItemKey(link))) await addLink(id, link.id, link.targetKind);
  }
}
