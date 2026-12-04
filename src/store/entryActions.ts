import i18n from '../i18n';
import { generateId } from '../lib/helpers';
import { dashboardOrAll, useDashboardStore } from './dashboardStore';
import { useEntryStore } from './entryStore';
import { useTaskStore } from './taskStore';
import { useUndoStore } from './undoStore';
import { areasShowing, getAreaView, setAreaView } from './tabStore';

/**
 * An entry into the trash, with Undo — from every list and from the entry
 * page itself. A page showing the entry goes back to the dashboard it was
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
  // Every area showing it — one edits it, others may read it.
  for (const areaId of areasShowing((view) => view.type === 'entry' && view.id === id)) {
    // A dashboard deleted meanwhile falls back to "All entries", as on the page.
    const view = getAreaView(areaId);
    const dashboard = dashboardOrAll(useDashboardStore.getState().dashboards, view.dashboard ?? 'all');
    setAreaView(areaId, { type: 'dashboard', id: dashboard?.id ?? 'all' });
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
