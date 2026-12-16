import i18n from '../i18n';
import { generateId } from '../lib/helpers';
import { findEntry, useEntryStore, type EntryBulkPatch } from './entryStore';
import { getDb } from '../lib/db';
import { useUndoStore } from './undoStore';
import { baselineOf } from './entryEdit';
import { reportSaveError } from './saveNoticeStore';
import { leaveEntryPages } from './entryActions';
import { entryBlockSummary } from '../lib/blocks/entrySummary';
import type { Entry } from '../types';

/**
 * What the Entries collection does to many entries at once: change their
 * category, add or remove a tag, put them into the trash. Each in one
 * transaction, with one Undo for all of them.
 *
 * An entry being edited somewhere is left out — by the action and by its
 * Undo: Cancel there would bring the old category or tags back, and the trash
 * would get it without the edit. The notice says how many were left out;
 * they stay selected. An entry a block locks (a loaded sigil) is left out
 * too when its category or tags would change — nothing else may change them
 * while it is locked. Trashing it is allowed, as a single delete is.
 */

interface Skipped { editing: number; locked: number }

function isLocked(id: string): boolean {
  const entry = findEntry(useEntryStore.getState().entries, id);
  return !!entry && !!entryBlockSummary(entry).effects.lockEntry;
}

/**
 * Loads the content of selected entries still waiting for it (startup loads
 * it in the background): the lock lives in the blocks, and an entry without
 * them would pass as unlocked.
 */
async function loadPendingContent(ids: readonly string[]): Promise<void> {
  const { pendingContent, ensureEntryContent } = useEntryStore.getState();
  if (pendingContent) await Promise.all(ids.filter((id) => pendingContent.has(id)).map((id) => ensureEntryContent(id)));
}

/** The selected entries being edited somewhere (or, with `respectLock`, locked), and the rest. */
function split(ids: Iterable<string>, { respectLock }: { respectLock: boolean }): { free: string[]; skipped: Skipped } {
  const free: string[] = [];
  const skipped: Skipped = { editing: 0, locked: 0 };
  for (const id of ids) {
    if (baselineOf(id)) skipped.editing++;
    else if (respectLock && isLocked(id)) skipped.locked++;
    else free.push(id);
  }
  return { free, skipped };
}

/** The notice's words: what was done (if anything), and how many were left out. */
function describe(key: string, count: number, { editing, locked }: Skipped): string {
  const parts = [
    count ? i18n.t(key, { count }) : '',
    editing ? i18n.t('entriesCollection.skippedEditing', { count: editing }) : '',
    locked ? i18n.t('entriesCollection.skippedLocked', { count: locked }) : '',
  ];
  return parts.filter(Boolean).join(' · ');
}

/** Tells what happened: with an Undo when something changed, else only that entries were left out. */
function notify(key: string, count: number, skipped: Skipped, undo: () => Promise<void>): void {
  if (!count && !skipped.editing && !skipped.locked) return;
  useUndoStore.getState().push({
    id: generateId(),
    description: describe(key, count, skipped),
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
  const list = [...ids];
  try {
    await loadPendingContent(list);
  } catch (err) {
    reportSaveError(err, 'entries');
    return;
  }
  const { free, skipped } = split(list, { respectLock: true });
  let before: Map<string, EntryBulkPatch>;
  try {
    before = await useEntryStore.getState().updateEntries(free, plan);
  } catch (err) {
    reportSaveError(err, 'entries');
    return;
  }
  notify(noticeKey, before.size, skipped, async () => {
    // Not onto an entry edited or locked since: the same rule as the action.
    const back = [...before.keys()].filter((id) => !baselineOf(id) && !isLocked(id));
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
  const { free, skipped } = split(ids, { respectLock: false });
  if (free.length) {
    try {
      await useEntryStore.getState().deleteEntries(free);
    } catch (err) {
      reportSaveError(err, 'entries');
      return;
    }
    leaveEntryPages(free);
  }
  notify('entriesCollection.trashed', free.length, skipped, async () => {
    try {
      await useEntryStore.getState().restoreEntries(free);
    } catch (err) {
      reportSaveError(err, 'entries');
    }
  });
}
