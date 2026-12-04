import i18n from '../i18n';
import { generateId } from '../lib/helpers';
import { useDashboardStore } from './dashboardStore';
import { useUndoStore } from './undoStore';
import { confirmLeave } from './leaveGuardStore';
import { openDashboardSettings } from './dashboardSettingsStore';
import { useUIStore } from './uiStore';
import { areasShowing, getFocusedArea, setAreaView } from './tabStore';
import { ALL_ENTRIES_VIEW } from '../lib/tabs';
import type { ActiveView } from '../types';

/** Does the view show the list of dashboard `id`? An entry opened from it stays open (it falls back to "All entries"). */
function showsDashboard(view: ActiveView, id: string): boolean {
  return view.type === 'dashboard' && (view.id ?? 'all') === id;
}

/**
 * A dashboard into the trash, with Undo — from its settings and the rail's
 * menu. A page showing its list goes to "All entries". "All entries" itself
 * cannot go.
 */
export async function deleteDashboardWithUndo(id: string): Promise<void> {
  const store = useDashboardStore.getState();
  const dashboard = store.dashboards.find((d) => d.id === id);
  if (!dashboard || dashboard.builtin === 'all') return;
  // The write failed and the store kept it: nothing to undo, nothing to leave.
  if (!(await store.deleteDashboard(id))) return;
  useUndoStore.getState().push({
    id: generateId(),
    description: i18n.t('undo.dashboardDeleted'),
    undo: () => useDashboardStore.getState().restoreDashboard(id, { keepPlace: true }),
  });
  for (const areaId of areasShowing((view) => showsDashboard(view, id))) setAreaView(areaId, ALL_ENTRIES_VIEW);
}

/**
 * A new dashboard: created, opened, and its settings shown for name and
 * filter. The question about an open edit comes first, as in `createItem`.
 */
export async function createDashboardAndOpen(): Promise<void> {
  const areaId = getFocusedArea();
  if (useUIStore.getState().editLocked || !(await confirmLeave(areaId))) return;
  const dashboard = await useDashboardStore.getState().createDashboard(i18n.t('dashboards.defaultName'));
  if (!dashboard) return;
  setAreaView(areaId, { type: 'dashboard', id: dashboard.id }, { focus: true });
  openDashboardSettings(dashboard.id);
}
