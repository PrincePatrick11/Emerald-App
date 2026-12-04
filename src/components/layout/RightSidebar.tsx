import { useUIStore } from '../../store/uiStore';
import { COLLECTION_IDS, isLibraryView, type ViewId } from '../../lib/modules';
import type { ActiveView } from '../../types';

/**
 * Views without entries: a deep link from the search (`{ type: 'tags' |
 * 'categories', id }`) carries an id but still shows the list.
 */
const VIEWS_WITHOUT_ENTRIES: ReadonlySet<ViewId> = new Set<ViewId>(['dashboard', ...COLLECTION_IDS]);

/**
 * Does the main area show a list whose tools — actions, toolbar and filters —
 * belong in the right side area? A mounted `Dashboard` decides that, not
 * `view.id`: tasks show their list even with an id (jump target, no open
 * entry), and the id of a deleted entry makes the entry page fall back to its
 * dashboard's list. Views without entries and list views without an id count
 * even before the dashboard registers, so the host is ready while the chunk of
 * a lazily loaded view is still loading.
 *
 * An entry or a library page has nothing there: its properties float in its
 * own area (`PropertiesFrame`), and the right side area makes way. A library
 * view with an id is such a page — unless the id is stale and the view falls
 * back to its list, which mounts the dashboard.
 */
export function showsListTools(view: ActiveView, dashboardMounted: boolean): boolean {
  const isPage = isLibraryView(view.type) && !!view.id;
  return dashboardMounted || (!isPage && (VIEWS_WITHOUT_ENTRIES.has(view.type) || !view.id));
}

/**
 * The right side area: the portal target for the open list's header (see
 * `uiStore.listHeaderHost`). `Dashboard` portals its actions, toolbar and
 * filters into it.
 */
export default function RightSidebar() {
  const setListHeaderHost = useUIStore((s) => s.setListHeaderHost);
  return <div ref={setListHeaderHost} className="flex flex-col h-full" />;
}
