import { create } from 'zustand';
import {
  clampPanelHeight, clampPanelWidth, clampSideWidth, defaultLayout, findArea, panelOf, withArea,
  type AreaLeaf, type Layout, type PropertiesPanel,
} from '../lib/areaLayout';

/**
 * The window's layout: the tree of areas with the side areas' widths and open
 * state, whether the rail shows, and each area's floating properties window.
 * One per vault, saved with its tabs on this machine (`vaultWorkspace.ts`);
 * this store only holds the state.
 *
 * A width is set once, when a drag ends: while dragging, `AppShell` keeps the
 * width in its own state, so neither the store nor the views re-render on every move.
 */
interface LayoutState {
  layout: Layout;
}

export const useLayoutStore = create<LayoutState>(() => ({ layout: defaultLayout() }));

const get = () => useLayoutStore.getState().layout;
const setLayout = (layout: Layout) => {
  if (layout !== get()) useLayoutStore.setState({ layout });
};

/** Area `id` as a subscription — the same object until that area changes. */
export function useArea(id: string): AreaLeaf | undefined {
  return useLayoutStore((s) => findArea(s.layout.root, id));
}

/** The properties window of area `areaId` as a subscription. */
export function usePropertiesPanel(areaId: string): PropertiesPanel {
  return useLayoutStore((s) => panelOf(s.layout, areaId));
}

export function isAreaOpen(id: string): boolean {
  return findArea(get().root, id)?.open ?? false;
}

export function isPropertiesPanelOpen(areaId: string): boolean {
  return panelOf(get(), areaId).open;
}

export function toggleRail(): void {
  setLayout({ ...get(), rail: !get().rail });
}

/** Opens or closes side area `id`. */
export function toggleArea(id: string): void {
  const layout = get();
  const area = findArea(layout.root, id);
  if (!area || area.open === undefined) return;
  setLayout({ ...layout, root: withArea(layout.root, id, { open: !area.open }) });
}

export function setAreaWidth(id: string, width: number): void {
  const layout = get();
  const root = withArea(layout.root, id, { width: clampSideWidth(width) });
  if (root !== layout.root) setLayout({ ...layout, root });
}

/** Changes the properties window of area `areaId`. */
export function setPropertiesPanel(areaId: string, patch: Partial<PropertiesPanel>): void {
  const layout = get();
  const current = panelOf(layout, areaId);
  const next: PropertiesPanel = {
    open: patch.open ?? current.open,
    width: patch.width === undefined ? current.width : clampPanelWidth(patch.width),
    height: patch.height === undefined ? current.height : patch.height === null ? null : clampPanelHeight(patch.height),
  };
  if (next.open === current.open && next.width === current.width && next.height === current.height) return;
  setLayout({ ...layout, panels: { ...layout.panels, [areaId]: next } });
}

export function togglePropertiesPanel(areaId: string): void {
  setPropertiesPanel(areaId, { open: !isPropertiesPanelOpen(areaId) });
}

/** Replaces the layout — a vault's when it opens. */
export function restoreLayout(layout: Layout): void {
  useLayoutStore.setState({ layout });
}

/** "Reset layout": the default — rail and both sides shown, default widths, the properties windows open. */
export function resetLayout(): void {
  useLayoutStore.setState({ layout: defaultLayout() });
}
