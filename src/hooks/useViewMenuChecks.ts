import { findArea, LEFT_AREA } from '../lib/areaLayout';
import { useLayoutStore } from '../store/layoutStore';
import { useTabStore } from '../store/tabStore';
import { useUIStore } from '../store/uiStore';

/**
 * The ticks of the View menu — the title bar's and, kept in sync by
 * `AppShell`, the native one on macOS: the rail, the side area and the tab
 * strip of the area one works in, the view lock.
 */
export function useViewMenuChecks() {
  const rail = useLayoutStore((s) => s.layout.rail);
  const leftList = useLayoutStore((s) => !!findArea(s.layout.root, LEFT_AREA)?.open);
  const focused = useTabStore((s) => s.focused);
  const tabBar = useLayoutStore((s) => findArea(s.layout.root, focused)?.tabBar !== false);
  const viewLocked = useUIStore((s) => s.viewLocked);
  return { rail, leftList, tabBar, viewLocked };
}
