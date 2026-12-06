import { create } from 'zustand';
import type { SplitSide } from '../../../lib/areaTree';
import { areaOfTab, canSplitWithTab, canTakeTab, moveTabToArea, splitWithTab, useTabStore } from '../../../store/tabStore';

/**
 * A tab dragged out of its strip: where it would land. Over a tab strip it
 * goes in among the tabs there; over an area, its middle takes it in as a
 * tab, its edges split the area and put it beside (`splitWithTab`). Hit
 * testing is plain geometry on the elements under the pointer, so it holds
 * for every area, the floating ones included.
 */
export type DockTarget =
  | { kind: 'strip'; areaId: string; index: number; marker: Box }
  | { kind: 'area'; areaId: string; zone: 'center' | SplitSide; highlight: Box };

export interface Box { left: number; top: number; width: number; height: number }

interface DockState {
  tabId: string | null;
  label: string;
  x: number;
  y: number;
  target: DockTarget | null;
}

/** Drawn by `TabDockOverlay`; only it subscribes. */
export const useTabDock = create<DockState>(() => ({ tabId: null, label: '', x: 0, y: 0, target: null }));

/** How far into an area, as a share of its width or height, its edges split it. */
const EDGE_SHARE = 0.25;

const boxOf = (rect: DOMRect): Box => ({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });

/** The zone of a point in an area's box: the nearest edge within `EDGE_SHARE`, otherwise the middle. */
export function zoneAt(box: Box, x: number, y: number): 'center' | SplitSide {
  const fx = (x - box.left) / box.width;
  const fy = (y - box.top) / box.height;
  const edges: [SplitSide, number][] = [['left', fx], ['right', 1 - fx], ['top', fy], ['bottom', 1 - fy]];
  const [side, distance] = edges.reduce((best, edge) => (edge[1] < best[1] ? edge : best));
  return distance < EDGE_SHARE ? side : 'center';
}

/** The part of `box` a zone stands for — the half beside, or all of it. */
export function highlightOf(box: Box, zone: 'center' | SplitSide): Box {
  const halfW = box.width / 2;
  const halfH = box.height / 2;
  switch (zone) {
    case 'left': return { ...box, width: halfW };
    case 'right': return { ...box, left: box.left + halfW, width: halfW };
    case 'top': return { ...box, height: halfH };
    case 'bottom': return { ...box, top: box.top + halfH, height: halfH };
    default: return box;
  }
}

function targetAt(tabId: string, x: number, y: number): DockTarget | null {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  const strip = el.closest<HTMLElement>('[data-tabbar-area]');
  // An area locked against new tabs takes none dropped into it — beside it, it still splits.
  if (strip?.dataset.tabbarArea) {
    if (!canTakeTab(useTabStore.getState(), tabId, strip.dataset.tabbarArea)) return null;
    const pills = Array.from(strip.querySelectorAll<HTMLElement>('li[data-tab-id]'));
    let index = pills.findIndex((pill) => {
      const r = pill.getBoundingClientRect();
      return x < r.left + r.width / 2;
    });
    if (index < 0) index = pills.length;
    const stripBox = strip.getBoundingClientRect();
    const edge = pills[index]?.getBoundingClientRect().left ?? (pills.length ? pills[pills.length - 1].getBoundingClientRect().right : stripBox.left);
    return {
      kind: 'strip', areaId: strip.dataset.tabbarArea, index,
      marker: { left: edge - 1, top: stripBox.top + 6, width: 2, height: stripBox.height - 12 },
    };
  }
  const area = el.closest<HTMLElement>('[data-area-id]');
  const areaId = area?.dataset.areaId;
  if (!area || !areaId) return null;
  const box = boxOf(area.getBoundingClientRect());
  let zone = zoneAt(box, x, y);
  // A split that would change nothing is offered as the middle.
  if (zone !== 'center' && !canSplitWithTab(useTabStore.getState(), tabId, areaId)) zone = 'center';
  if (zone === 'center' && !canTakeTab(useTabStore.getState(), tabId, areaId)) return null;
  return { kind: 'area', areaId, zone, highlight: highlightOf(box, zone) };
}

export function startDock(tabId: string, label: string, x: number, y: number): void {
  useTabDock.setState({ tabId, label, x, y, target: targetAt(tabId, x, y) });
  document.body.classList.add('tab-docking');
}

export function moveDock(x: number, y: number): void {
  const { tabId } = useTabDock.getState();
  if (tabId) useTabDock.setState({ x, y, target: targetAt(tabId, x, y) });
}

/** Ends the drag; with `drop`, the tab lands where the target says. */
export function endDock(drop: boolean): void {
  const { tabId, target } = useTabDock.getState();
  useTabDock.setState({ tabId: null, target: null });
  document.body.classList.remove('tab-docking');
  if (!drop || !tabId || !target) return;
  if (target.kind === 'strip') {
    const from = areaOfTab(useTabStore.getState(), tabId);
    const order = useTabStore.getState().areas[target.areaId]?.order ?? [];
    // Within its own strip the index counts the tab itself: one less once it stood before.
    const own = from === target.areaId ? order.indexOf(tabId) : -1;
    moveTabToArea(tabId, target.areaId, own >= 0 && own < target.index ? target.index - 1 : target.index);
  } else if (target.zone === 'center') {
    moveTabToArea(tabId, target.areaId);
  } else {
    splitWithTab(tabId, target.areaId, target.zone);
  }
}
