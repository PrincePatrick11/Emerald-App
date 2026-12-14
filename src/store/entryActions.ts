import i18n from '../i18n';
import { generateId } from '../lib/helpers';
import { viewById, useViewStore } from './viewStore';
import { useEntryStore } from './entryStore';
import { useTaskStore } from './taskStore';
import { useUndoStore } from './undoStore';
import { areasShowing, getAreaView, setAreaView } from './tabStore';
import { START_VIEW } from '../lib/tabs';

/**
 * An entry into the trash, with Undo — from every list and from the entry
 * page itself. A page showing the entry goes back to the view it was
 * opened from, in every area. Whoever holds unsaved edits of the entry writes them first
 * (the entry page does), so the trash holds the latest state.
 */
export async function deleteEntryWithUndo(id: string): Promise<void> {
  try {
    await useEntryStore.getState().deleteEntry(id);
  } catch (err) {
    console.error('[entries] deleting failed:', err);
    return;
  }
  useUndoStore.getState().push({
    id: generateId(),
    description: i18n.t('undo.entryDeleted'),
    undo: () => useEntryStore.getState().restoreEntry(id),
  });
  leaveEntryPages([id]);
}

/**
 * Every area showing one of the entries — one edits it, others may read it —
 * goes back to the view it was opened from.
 */
export function leaveEntryPages(ids: readonly string[]): void {
  const gone = new Set(ids);
  for (const areaId of areasShowing((view) => view.type === 'entry' && !!view.id && gone.has(view.id))) {
    // A view deleted meanwhile falls back to the start view, as on the page.
    const view = getAreaView(areaId);
    const savedView = viewById(useViewStore.getState().savedViews, view.savedView);
    setAreaView(areaId, savedView ? { type: 'view', id: savedView.id } : START_VIEW);
  }
}

/** A task into the trash, with Undo — from the left list and from "Tasks". */
export async function deleteTaskWithUndo(id: string): Promise<void> {
  try {
    await useTaskStore.getState().deleteTask(id);
  } catch (err) {
    console.error('[tasks] deleting failed:', err);
    return;
  }
  useUndoStore.getState().push({
    id: generateId(),
    description: i18n.t('undo.taskDeleted'),
    undo: () => useTaskStore.getState().restoreTask(id),
  });
}
