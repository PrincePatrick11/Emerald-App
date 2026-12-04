import { findArea, LEFT_AREA, panelOf, RIGHT_AREA } from '../lib/areaLayout';
import { useLayoutStore } from '../store/layoutStore';
import { useTabStore } from '../store/tabStore';
import { hasPropertiesFrame, useUIStore } from '../store/uiStore';

/**
 * The ticks of the View menu — the title bar's and, kept in sync by
 * `AppShell`, the native one on macOS: the rail, the two side areas, the
 * properties window and the tab strip of the area one works in, the view lock.
 * `propertiesAvailable`: that area shows a page with a properties window (an
 * entry, a library page); elsewhere "Properties" is greyed out and unticked.
 */
export function useViewMenuChecks() {
  const rail = useLayoutStore((s) => s.layout.rail);
  const leftList = useLayoutStore((s) => !!findArea(s.layout.root, LEFT_AREA)?.open);
  const rightSidebar = useLayoutStore((s) => !!findArea(s.layout.root, RIGHT_AREA)?.open);
  const focused = useTabStore((s) => s.focused);
  const propertiesAvailable = useUIStore((s) => hasPropertiesFrame(s, focused));
  const properties = useLayoutStore((s) => propertiesAvailable && panelOf(s.layout, focused).open);
  const tabBar = useLayoutStore((s) => findArea(s.layout.root, focused)?.tabBar !== false);
  const viewLocked = useUIStore((s) => s.viewLocked);
  return { rail, leftList, rightSidebar, properties, propertiesAvailable, tabBar, viewLocked };
}
