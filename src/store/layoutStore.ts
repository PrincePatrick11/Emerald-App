import { create } from 'zustand';
import {
  centreOf, clampPanelHeight, clampPanelWidth, clampSideWidth, createAreaId, defaultLayout, findArea, isTabArea,
  LEFT_AREA, panelOf, SIDE_DEFAULT_VIEW, toSideView, withArea, withCentre, withValidMarks, type AreaLeaf, type Layout, type PropertiesPanel,
} from '../lib/areaLayout';
import type { ActiveView } from '../types';
import { insertBeside, removeLeaf, withLeaf, withSizes, type SplitSide } from '../lib/areaTree';
import {
  createStackId, EMPTY_STACK, withSection, withSectionCollapsed, withSectionMoved, withoutSection, type Stack, type StackContent,
} from '../lib/viewStacks';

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

/** Is area `id` locked against new tabs, as a subscription. */
export function useAreaLocked(id: string): boolean {
  return useLayoutStore((s) => !!findArea(s.layout.root, id)?.locked);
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

/** What the left side area shows: a view's list or the tasks — the switch at the top of the bar. */
export function setSideView(view: ActiveView): void {
  const next = toSideView(view);
  if (!next) return;
  const layout = get();
  const current = findArea(layout.root, LEFT_AREA)?.view;
  if (current?.type === next.type && current.id === next.id) return;
  const root = withArea(layout.root, LEFT_AREA, { view: next });
  if (root !== layout.root) setLayout({ ...layout, root });
}

/** The view the left side area shows, as a subscription. */
export function useSideView(): ActiveView {
  return useLayoutStore((s) => findArea(s.layout.root, LEFT_AREA)?.view ?? SIDE_DEFAULT_VIEW);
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

/** The id of the main area. */
export const getMainArea = (): string => get().main;
export const useMainArea = (): string => useLayoutStore((s) => s.layout.main);

/**
 * Adds a new area with tabs beside area `targetId` on `side` and returns its
 * id; `null` if `targetId` is no area with tabs. Its tabs are the tab
 * store's business — an area without any is removed again (`removeArea`).
 */
export function splitArea(targetId: string, side: SplitSide): string | null {
  const layout = get();
  if (!isTabArea(layout, targetId)) return null;
  const id = createAreaId();
  const centre = insertBeside(centreOf(layout.root), targetId, side, { kind: 'area', id, content: 'tabs' }, createAreaId());
  setLayout(withCentre(layout, centre));
  return id;
}

/** Removes area `id` and its properties window. The main area stays. */
export function removeArea(id: string): void {
  const layout = get();
  if (id === layout.main || !isTabArea(layout, id)) return;
  const centre = removeLeaf(centreOf(layout.root), id);
  if (!centre) return;
  const { [id]: _gone, ...panels } = layout.panels;
  // Links to the area go with it.
  setLayout(withValidMarks({ ...withCentre(layout, centre), panels }));
}

/** Sets the shares of split `splitId` — once, when a divider drag ends. */
export function setSplitSizes(splitId: string, sizes: readonly number[]): void {
  const layout = get();
  setLayout(withCentre(layout, withSizes(centreOf(layout.root), splitId, sizes)));
}

/** Makes area `id` the main area; the one before becomes an area like the others. */
export function setMainArea(id: string): void {
  const layout = get();
  // The main area takes everything that opens elsewhere: a locked one is unlocked.
  if (layout.main !== id && isTabArea(layout, id)) setLayout(withValidMarks({ ...layout, main: id }));
}

/** Locks area `id` against new tabs, or unlocks it. The main area is never locked. */
export function setAreaLocked(id: string, locked: boolean): void {
  const layout = get();
  if (locked && id === layout.main) return;
  const centre = withLeaf(centreOf(layout.root), id, (leaf) => {
    if (!!leaf.locked === locked) return leaf;
    const { locked: _locked, ...rest } = leaf;
    return locked ? { ...rest, locked: true } : rest;
  });
  setLayout(withCentre(layout, centre));
}

/** Links area `id` to area `target`, or unlinks it (`null`). Not to itself, only to an area with tabs. */
export function setAreaLink(id: string, target: string | null): void {
  const layout = get();
  if (target !== null && (target === id || !isTabArea(layout, target))) return;
  const centre = withLeaf(centreOf(layout.root), id, (leaf) => {
    if ((leaf.link ?? null) === target) return leaf;
    const { link: _link, ...rest } = leaf;
    return target ? { ...rest, link: target } : rest;
  });
  setLayout(withCentre(layout, centre));
}

/** Stack `id` as a subscription — the empty one while it has no section yet. */
export function useStack(id: string | undefined): Stack {
  return useLayoutStore((s) => (id && s.layout.stacks[id]) || EMPTY_STACK);
}

function changeStack(id: string, change: (stack: Stack) => Stack): void {
  const layout = get();
  const current = layout.stacks[id] ?? EMPTY_STACK;
  const next = change(current);
  if (next !== current) setLayout({ ...layout, stacks: { ...layout.stacks, [id]: next } });
}

/** A copy of stack `id` under a new id, which it returns — for a duplicated tab. */
export function copyStack(id: string): string {
  const layout = get();
  const copy = createStackId();
  setLayout({ ...layout, stacks: { ...layout.stacks, [copy]: layout.stacks[id] ?? EMPTY_STACK } });
  return copy;
}

export const addStackSection = (id: string, content: StackContent) => changeStack(id, (stack) => withSection(stack, content));
export const removeStackSection = (id: string, sectionId: string) => changeStack(id, (stack) => withoutSection(stack, sectionId));
export const setStackSectionCollapsed = (id: string, sectionId: string, collapsed: boolean) =>
  changeStack(id, (stack) => withSectionCollapsed(stack, sectionId, collapsed));
export const moveStackSection = (id: string, sectionId: string, delta: -1 | 1) =>
  changeStack(id, (stack) => withSectionMoved(stack, sectionId, delta));

/** Shows or hides the tab strip of area `id`. */
export function setTabBarShown(id: string, shown: boolean): void {
  const layout = get();
  const centre = withLeaf(centreOf(layout.root), id, (leaf) => {
    if ((leaf.tabBar !== false) === shown) return leaf;
    const { tabBar: _tabBar, ...rest } = leaf;
    return shown ? rest : { ...rest, tabBar: false };
  });
  setLayout(withCentre(layout, centre));
}

/** Replaces the layout — a vault's when it opens. */
export function restoreLayout(layout: Layout): void {
  useLayoutStore.setState({ layout });
}

/**
 * "Reset layout": the default — one area with tabs, rail and both sides shown,
 * default widths, the properties windows open, no locks or links. The tabs of the areas that go
 * are the tab store's to move (`resetAreas`).
 */
export function resetLayout(): void {
  // The stacks stay: their tabs do too (`resetAreas`).
  useLayoutStore.setState({ layout: { ...defaultLayout(), stacks: get().stacks } });
}
