import i18n from '../i18n';
import { generateId } from '../lib/helpers';
import { useViewStore } from './viewStore';
import { useUndoStore } from './undoStore';
import { confirmLeave } from './leaveGuardStore';
import { openViewSettings } from './viewSettingsStore';
import { useUIStore } from './uiStore';
import { areasShowing, getFocusedArea, setAreaView } from './tabStore';
import { ALL_ENTRIES_VIEW } from '../lib/tabs';
import type { ActiveView } from '../types';

/** Does the view show the list of view `id`? An entry opened from it stays open (it falls back to "All entries"). */
function showsView(view: ActiveView, id: string): boolean {
  return view.type === 'view' && (view.id ?? 'all') === id;
}

/**
 * A view into the trash, with Undo — from its settings and the rail's
 * menu. A page showing its list goes to "All entries". "All entries" itself
 * cannot go.
 */
export async function deleteViewWithUndo(id: string): Promise<void> {
  const store = useViewStore.getState();
  const savedView = store.savedViews.find((d) => d.id === id);
  if (!savedView || savedView.builtin === 'all') return;
  // The write failed and the store kept it: nothing to undo, nothing to leave.
  if (!(await store.deleteView(id))) return;
  useUndoStore.getState().push({
    id: generateId(),
    description: i18n.t('undo.viewDeleted'),
    undo: () => useViewStore.getState().restoreView(id, { keepPlace: true }),
  });
  for (const areaId of areasShowing((view) => showsView(view, id))) setAreaView(areaId, ALL_ENTRIES_VIEW);
}

/**
 * A new view: created, opened, and its settings shown for name and
 * filter, in `areaId` or else the focused area. The question about an open
 * edit comes first, as in `createItem`.
 */
export async function createViewAndOpen(options: { areaId?: string } = {}): Promise<void> {
  const areaId = options.areaId ?? getFocusedArea();
  if (useUIStore.getState().editLocked || !(await confirmLeave(areaId))) return;
  const savedView = await useViewStore.getState().createView(i18n.t('views.defaultName'));
  if (!savedView) return;
  setAreaView(areaId, { type: 'view', id: savedView.id }, { focus: true });
  openViewSettings(savedView.id);
}
