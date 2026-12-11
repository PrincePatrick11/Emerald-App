import { useEffect, useState } from 'react';
import { getDb } from '../lib/db';
import { linkSourcesOf, type LinkEnd } from '../lib/linkDirectory';
import { useEntryStore } from '../store/entryStore';
import { useTaskStore } from '../store/taskStore';

const NONE: LinkEnd[] = [];

/**
 * Who links to `target` — the entries and tasks outside the trash with a link
 * to it, from the link directory (`linkSourcesOf`). Asked again whenever an
 * entry or a task is saved, trashed, restored or imported: each of those
 * changes the stores' lists, and the directory was written in the same batch.
 * An empty list until the first answer.
 */
export function useLinkSources(kind: LinkEnd['kind'], id: string): LinkEnd[] {
  const entries = useEntryStore((s) => s.entries);
  const tasks = useTaskStore((s) => s.tasks);
  const taskLinks = useTaskStore((s) => s.links);
  const [sources, setSources] = useState<{ key: string; list: LinkEnd[] }>({ key: '', list: NONE });
  const key = `${kind}:${id}`;

  useEffect(() => {
    let live = true;
    void getDb()
      .then((db) => linkSourcesOf(db, { kind, id }))
      .then((list) => { if (live) setSources({ key, list }); })
      .catch((e: unknown) => console.error('[links] reading who links here failed:', e));
    return () => { live = false; };
  }, [kind, id, key, entries, tasks, taskLinks]);

  // Another target's answer is not this one's.
  return sources.key === key ? sources.list : NONE;
}
