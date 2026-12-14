import i18n from '../i18n';
import { generateId } from '../lib/helpers';
import { useEntryStore, type EntryBulkPatch } from './entryStore';
import { getDb } from '../lib/db';
import { useUndoStore } from './undoStore';
import { baselineOf } from './entryEdit';
import { reportSaveError } from './saveNoticeStore';
import { leaveEntryPages } from './entryActions';
import type { Entry } from '../types';

/**
 * What the Entries collection does to many entries at once: change their
 * category, add or remove a tag, put them into the trash. Each in one
 * transaction, with one Undo for all of them.
 *
 * An entry being edited somewhere is left out — by the action and by its
 * Undo: Cancel there would bring the old category or tags back, and the trash
 * would get it without the edit. The notice says how many were left out;
 * they stay selected.
 */

/** The selected entries being edited somewhere, and the rest. */
function split(ids: Iterable<string>): { free: string[]; editing: number } {
  const free: string[] = [];
  let editing = 0;
  for (const id of ids) {
    if (baselineOf(id)) editing++; else free.push(id);
  }
  return { free, editing };
}

/** The notice's words: what was done (if anything), and how many were left out. */
function describe(key: string, count: number, editing: number): string {
  const skipped = editing ? i18n.t('entriesCollection.skippedEditing', { count: editing }) : '';
  if (!count) return skipped;
  const done = i18n.t(key, { count });
  return skipped ? `${done} · ${skipped}` : done;
}

/** Tells what happened: with an Undo when something changed, else only that entries were left out. */
function notify(key: string, count: number, editing: number, undo: () => Promise<void>): void {
  if (!count && !editing) return;
  useUndoStore.getState().push({
    id: generateId(),
    description: describe(key, count, editing),
    undo: count ? undo : undefined,
  });
}

/**
 * Writes `plan` for the entries not being edited, with one Undo that puts back
 * what was there — the old values and the old "Last modified". A category
 * deleted for good meanwhile comes back as none: it would fail the write; one
 * only in the trash is kept.
 */
async function applyWithUndo(
  ids: Iterable<string>,
  plan: (entry: Entry) => Omit<EntryBulkPatch, 'touch'> | null,
  noticeKey: string,
): Promise<void> {
  const { free, editing } = split(ids);
  let before: Map<string, EntryBulkPatch>;
  try {
    before = await useEntryStore.getState().updateEntries(free, plan);
  } catch (err) {
    reportSaveError(err, 'entries');
    return;
  }
  notify(noticeKey, before.size, editing, async () => {
    const back = [...before.keys()].filter((id) => !baselineOf(id));
    try {
      // Every stored category, trashed ones too: an entry keeps pointing at a
      // category in the trash and comes back with it when it is restored.
      const db = await getDb();
      const stored = new Set((await db.select<{ id: string }[]>('SELECT id FROM categories')).map((c) => c.id));
      await useEntryStore.getState().updateEntries(back, (entry) => {
        const old = before.get(entry.id);
        if (!old) return null;
        const gone = old.category_id && !stored.has(old.category_id);
        return gone ? { ...old, category_id: null } : old;
      });
    } catch (err) {
      reportSaveError(err, 'entries');
    }
  });
}

/** The entries into category `categoryId` (`null`: none). */
export function setCategoryOf(ids: Iterable<string>, categoryId: string | null): Promise<void> {
  return applyWithUndo(ids,
    (entry) => (entry.category_id === categoryId ? null : { category_id: categoryId }),
    'entriesCollection.categoryChanged');
}

/** Tag `tagId` onto every entry that does not carry it yet. */
export function addTagTo(ids: Iterable<string>, tagId: string): Promise<void> {
  return applyWithUndo(ids,
    (entry) => (entry.tags.includes(tagId) ? null : { tags: [...entry.tags, tagId] }),
    'entriesCollection.tagAdded');
}

/**
 * Tag `tagId` off every entry that carries it as its own. One a block gives
 * stays: it goes only with the block's value.
 */
export function removeTagFrom(ids: Iterable<string>, tagId: string): Promise<void> {
  return applyWithUndo(ids,
    (entry) => (entry.tags.includes(tagId) ? { tags: entry.tags.filter((t) => t !== tagId) } : null),
    'entriesCollection.tagRemoved');
}

/** The entries into the trash, with one Undo; pages showing them go back to their view. */
export async function trashEntries(ids: Iterable<string>): Promise<void> {
  const { free, editing } = split(ids);
  if (free.length) {
    try {
      await useEntryStore.getState().deleteEntries(free);
    } catch (err) {
      reportSaveError(err, 'entries');
      return;
    }
    leaveEntryPages(free);
  }
  notify('entriesCollection.trashed', free.length, editing, async () => {
    try {
      await useEntryStore.getState().restoreEntries(free);
    } catch (err) {
      reportSaveError(err, 'entries');
    }
  });
}
