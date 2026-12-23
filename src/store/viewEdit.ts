import { useViewStore } from './viewStore';
import { useTabStore, type TabsState } from './tabStore';
import { useViewEditStore, type ViewBaseline } from './viewEditState';
import type { View } from '../types';

export { useViewEditStore, rebaseViewEdits } from './viewEditState';

/**
 * The baselines of the open view pages — how the view looked when its page
 * opened, and which view was the start view then. A view's page saves every
 * change at once, like an entry being edited; its baseline is what Cancel
 * goes back to and what "unsaved changes" are measured against (the dot
 * beside "Done" and on its tab). Outside the page, because the page unmounts when its
 * tab is left: coming back, Cancel still goes back to the beginning.
 *
 * A baseline lives as long as a tab or area shows the page; "Done" and
 * Cancel end it, and so does deleting the view. A page still shown in another
 * area then starts a new one (`ViewEditor`). In memory only; the state itself
 * is in `viewEditState.ts`.
 */

const startIdOf = (views: View[]) => views.find((d) => d.is_start)?.id;

/**
 * How often view `id` was put back by Cancel. A write that only lands after
 * some work of its own (an image icon is shrunk first) remembers the count
 * from its start and drops itself if it has moved on, or it would undo the
 * Cancel.
 */
const cancels = new Map<string, number>();

export const viewCancels = (id: string): number => cancels.get(id) ?? 0;

/**
 * The page of view `id` is shown: its baseline, unless one is running (back
 * from another tab, or shown in another area too). `isNew`: the view was just
 * made — kept here and not in the tab, so "Done" in one tab ends it for all.
 */
export function beginViewEdit(id: string, isNew = false): void {
  const running = useViewEditStore.getState().baselines[id];
  if (running && (!isNew || running.isNew)) return;
  const { savedViews } = useViewStore.getState();
  const view = savedViews.find((d) => d.id === id);
  if (!view) return;
  const baseline: ViewBaseline = running ?? { view, startId: startIdOf(savedViews) };
  const next = isNew ? { ...baseline, isNew: true as const } : baseline;
  useViewEditStore.setState((s) => ({ baselines: { ...s.baselines, [id]: next } }));
}

/** "Done", Cancel or the view gone: the edit ends, what is saved stays. */
export function endViewEdit(id: string): void {
  useViewEditStore.setState((s) => {
    if (!(id in s.baselines)) return s;
    const { [id]: _ended, ...baselines } = s.baselines;
    return { baselines };
  });
}

/** JSON with the keys of every object in order: the same settings compare equal whatever order a change left them in. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => (
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : v
  ));
}

/** What the page can change besides the start view, in one comparable shape. The order of a collection's filter chips means nothing. */
function editable({ name, icon, color, in_rail, sections }: View) {
  return canonical([name, icon, color, in_rail, sections.map((s) => (s.kind === 'collection' ? { ...s, filter: [...s.filter].sort() } : s))]);
}

/** Did view `id` become the start view since its page opened? Losing the mark to another view is that page's change. */
const tookStart = (id: string, views: View[], baseline: ViewBaseline) => startIdOf(views) === id && baseline.startId !== id;

/** Does view `view` differ from its baseline — in what Cancel would put back? */
export function viewEditIsDirty(view: View | undefined, views: View[], baseline: ViewBaseline | undefined): boolean {
  if (!view || !baseline) return false;
  return tookStart(view.id, views, baseline) || editable(view) !== editable(baseline.view);
}

/** The dot of view `id`'s page: changes since it opened. */
export function useViewUnsaved(id: string | undefined): boolean {
  const baseline = useViewEditStore((s) => (id ? s.baselines[id] : undefined));
  return useViewStore((s) => viewEditIsDirty(s.savedViews.find((d) => d.id === id), s.savedViews, baseline));
}

/**
 * Cancel: the view back to its baseline. The start view goes back only if
 * this view took it over meanwhile (a move made on another view's page stays),
 * and first, so a view that is still the start keeps its place in the rail.
 * `false` if it could not be saved: the baseline stays, for another try.
 */
export async function cancelViewEdit(id: string): Promise<boolean> {
  const baseline = useViewEditStore.getState().baselines[id];
  cancels.set(id, viewCancels(id) + 1);
  if (!baseline) return true;
  const store = useViewStore.getState();
  const before = store.savedViews;
  if (baseline.startId && tookStart(id, before, baseline) && before.some((d) => d.id === baseline.startId)) {
    if (!(await store.setStartView(baseline.startId))) return false;
  }
  const stillStart = startIdOf(useViewStore.getState().savedViews) === id;
  const { name, icon, color, in_rail, sections } = baseline.view;
  if (!(await store.updateView(id, { name, icon, color, in_rail: in_rail || stillStart, sections }))) return false;
  endViewEdit(id);
  return true;
}

/** Does any tab or tab-less area show view `id`'s page? */
function pageShown(s: TabsState, id: string): boolean {
  const isPage = (view: { type: string; id?: string }) => view.type === 'views' && view.id === id;
  return Object.values(s.areas).some((area) => (!area.activeTabId && isPage(area.tabless.view)) || area.order.some((tabId) => isPage(s.byId[tabId].view)));
}

useTabStore.subscribe((s) => {
  for (const id of Object.keys(useViewEditStore.getState().baselines)) {
    if (!pageShown(s, id)) endViewEdit(id);
  }
});
