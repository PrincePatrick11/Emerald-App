import { isRecord } from './helpers';
import { normalizeSizes } from './areaTree';
import type { ActiveView } from '../types';

/**
 * The layout of the window below the title bar, without React and without a
 * store: the space right of the rail is a tree of splits whose leaves are
 * areas. An area that shows tabs has its own tab strip (`tabStore` keeps one
 * row of tabs per area id); the side area on the left shows one view without
 * tabs, in its compact form, switched in its own head (`AreaLeaf.view`).
 *
 * The root is a row of the left side area and the centre. The centre is a
 * tree of areas with tabs that the user splits, joins and
 * resizes (`lib/areaTree.ts`); one of them is the main area (`Layout.main`), a
 * role that any of them can take. `isKnownShape` holds a saved tree to that.
 * The rail and the title bar are not part of the tree.
 *
 * An area can be locked against new tabs (`AreaLeaf.locked`): what it shows
 * still changes in place, but a new tab from it opens in the main area
 * (`newTabAreaOf` below, applied in `openTab` in `tabStore`).
 * `withValidLocks` keeps the main area unlocked whenever the tree changes.
 */

/**
 * What an area shows: tabs, or one view without tabs (`view`, the left side
 * area). An area of one view is a leaf like the others and names its view as
 * a tab would, so it can take tabs later without its data changing shape.
 */
export type AreaContent = 'tabs' | 'view';

/**
 * A leaf: one area. `width` and `open` only for the left side area, which has a
 * fixed width and folds away. `tabBar: false` only for an area with tabs whose strip
 * is hidden. `view` only for an area of one view.
 */
export interface AreaLeaf {
  kind: 'area';
  id: string;
  content: AreaContent;
  width?: number;
  open?: boolean;
  /** What an area of one view shows: a view's list (`{ type: 'view', id }`) or the tasks. */
  view?: ActiveView;
  tabBar?: false;
  /** Locked against new tabs: a new tab from it opens in the main area, none is dropped into it. Never the main area. */
  locked?: true;
}

/**
 * A split: its children side by side (`row`) or one above the other
 * (`column`). `sizes`: each child's share of the room, adding up to 1 —
 * inside the centre; the root row's left side area has a pixel width instead.
 */
export interface AreaSplit {
  kind: 'split';
  id: string;
  direction: 'row' | 'column';
  children: AreaNode[];
  sizes?: number[];
}

export type AreaNode = AreaLeaf | AreaSplit;

/**
 * The floating properties window of an area that shows tabs: its size and
 * whether it is folded to the strip of icons. `height: null` = as tall as its
 * content.
 */
export interface PropertiesPanel {
  width: number;
  height: number | null;
  /** Folded to the strip a narrow area shows anyway (its arrow), for every page of the area. */
  collapsed: boolean;
}

export interface Layout {
  /** The rail beside the tree — fixed, but it can be hidden. */
  rail: boolean;
  root: AreaNode;
  /** The id of the main area: never closed, never folded away, where the left side area opens what is clicked in it. */
  main: string;
  /** Per area id; an area without an entry has `DEFAULT_PANEL`. */
  panels: Record<string, PropertiesPanel>;
}

export const LEFT_AREA = 'left';
/** The id of the main area of a fresh layout — the main area may later be another one (`Layout.main`). */
export const MAIN_AREA = 'main';

export const SIDE_MIN_WIDTH = 180;
/** Width of the rail (fixed, not an area): the 32px buttons with 6px of air
 *  each, tight, so the list moves close to the icons
 *  (`.app-sidebar-left-with-rail` in index.css). `AppShell` works out the
 *  width of the left aside with it and the title bar the width of the logo —
 *  one number, never repeated as a literal or a class: two truths would yield
 *  a clipped rail *and* wrong widths next to it. */
export const RAIL_WIDTH = 44;
/** Together with the rail (`RAIL_WIDTH`), wider than the title bar's tool group on
 *  Windows/Linux — logo at rail width + menu + three navigation and two
 *  export/import buttons with their gaps, about 238px — so the tabs there
 *  start flush above the sheet. */
export const LEFT_DEFAULT_WIDTH = 226;

export const PANEL_MIN_WIDTH = 220;
export const PANEL_MAX_WIDTH = 560;
export const PANEL_MIN_HEIGHT = 120;
export const DEFAULT_PANEL: PropertiesPanel = { width: 288, height: null, collapsed: false };

/** The narrowest an area with tabs is drawn before areas fold away to the rail. */
export const AREA_MIN_WIDTH = 320;
/** The narrowest the main area is drawn; it never folds. */
export const MAIN_MIN_WIDTH = 380;

/** A new area's id — unique enough within one layout. */
export const createAreaId = (): string => `area-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** What the left side area shows in a fresh layout: the start view (a view's list without an ID). */
export const SIDE_DEFAULT_VIEW: ActiveView = { type: 'view' };

/** The views an area of one view can show: a view's list (without an ID: the start view), or the tasks. */
export function isSideView(view: unknown): view is ActiveView {
  if (!isRecord(view)) return false;
  if (view.type === 'tasks') return true;
  return view.type === 'view' && (view.id === undefined || (typeof view.id === 'string' && view.id !== ''));
}

/** `view` as an area of one view stores it — only its type and id; `null` if it cannot show it. */
export function toSideView(view: unknown): ActiveView | null {
  if (!isSideView(view)) return null;
  if (view.type === 'tasks') return { type: 'tasks' };
  return view.id ? { type: 'view', id: view.id } : { type: 'view' };
}

/** The layout of a vault that has none saved, and what "Reset layout" returns to. */
export function defaultLayout(): Layout {
  return {
    rail: true,
    root: {
      kind: 'split',
      id: 'root',
      direction: 'row',
      children: [
        { kind: 'area', id: LEFT_AREA, content: 'view', width: LEFT_DEFAULT_WIDTH, open: true, view: SIDE_DEFAULT_VIEW },
        { kind: 'area', id: MAIN_AREA, content: 'tabs' },
      ],
    },
    main: MAIN_AREA,
    panels: {},
  };
}

/** Every area of the tree, left to right and top to bottom. */
export function areaLeaves(node: AreaNode): AreaLeaf[] {
  return node.kind === 'area' ? [node] : node.children.flatMap(areaLeaves);
}

export function findArea(root: AreaNode, id: string): AreaLeaf | undefined {
  return areaLeaves(root).find((leaf) => leaf.id === id);
}

/** Is `id` an area with tabs in this layout? */
export const isTabArea = (layout: Layout, id: string): boolean => findArea(layout.root, id)?.content === 'tabs';

/** The ids of the areas that hold tabs. */
export function tabAreaIds(root: AreaNode): string[] {
  return areaLeaves(root).filter((leaf) => leaf.content === 'tabs').map((leaf) => leaf.id);
}

/**
 * How many areas with tabs are on screen: those of `root` not folded away for
 * a narrow window, plus the folded one floating over them — it is worked in
 * like the others. More than one: the area worked in is marked.
 */
export function drawnTabAreaCount(root: AreaNode, folded: readonly string[], floating: string | null): number {
  return tabAreaIds(root).filter((id) => !folded.includes(id) || id === floating).length;
}

/** `root` with area `id` changed by `patch`; `root` itself if nothing changes. */
export function withArea(root: AreaNode, id: string, patch: Partial<Pick<AreaLeaf, 'width' | 'open' | 'view'>>): AreaNode {
  if (root.kind === 'area') {
    if (root.id !== id) return root;
    const changed = (Object.keys(patch) as (keyof typeof patch)[]).some((key) => root[key] !== patch[key]);
    return changed ? { ...root, ...patch } : root;
  }
  let changed = false;
  const children = root.children.map((child) => {
    const next = withArea(child, id, patch);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...root, children } : root;
}

export function panelOf(layout: Layout, areaId: string): PropertiesPanel {
  return layout.panels[areaId] ?? DEFAULT_PANEL;
}

export const clampSideWidth = (width: number) => Math.max(SIDE_MIN_WIDTH, Math.round(width));
export const clampPanelWidth = (width: number) => Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_MAX_WIDTH, Math.round(width)));
export const clampPanelHeight = (height: number) => Math.max(PANEL_MIN_HEIGHT, Math.round(height));

// ---------------------------------------------------------------------------
// Saving

const CONTENTS: ReadonlySet<string> = new Set<AreaContent>(['tabs', 'view']);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function savedNode(raw: unknown, seen: Set<string>): AreaNode | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id || seen.has(raw.id)) return null;
  seen.add(raw.id);
  if (raw.kind === 'area') {
    if (typeof raw.content !== 'string' || !CONTENTS.has(raw.content)) return null;
    const leaf: AreaLeaf = { kind: 'area', id: raw.id, content: raw.content as AreaContent };
    if (isFiniteNumber(raw.width)) leaf.width = clampSideWidth(raw.width);
    if (typeof raw.open === 'boolean') leaf.open = raw.open;
    if (raw.tabBar === false && leaf.content === 'tabs') leaf.tabBar = false;
    if (raw.locked === true && leaf.content === 'tabs') leaf.locked = true;
    if (leaf.content === 'view') leaf.view = toSideView(raw.view) ?? SIDE_DEFAULT_VIEW;
    return leaf;
  }
  if (raw.kind !== 'split' || (raw.direction !== 'row' && raw.direction !== 'column') || !Array.isArray(raw.children)) return null;
  const children: AreaNode[] = [];
  for (const child of raw.children) {
    const node = savedNode(child, seen);
    if (!node) return null;
    children.push(node);
  }
  if (children.length < 2) return null;
  const split: AreaSplit = { kind: 'split', id: raw.id, direction: raw.direction, children };
  if (Array.isArray(raw.sizes)) split.sizes = normalizeSizes(raw.sizes.filter(isFiniteNumber), children.length);
  return split;
}

/**
 * The tree this version can show: a row of the left side area — one view,
 * with a width and an open state — and the centre, made of areas with tabs
 * only, one of them `main`.
 */
function isKnownShape(root: AreaNode, main: string): boolean {
  if (root.kind !== 'split' || root.direction !== 'row' || root.children.length !== 2) return false;
  const [left, centre] = root.children;
  const centreAreas = areaLeaves(centre);
  return left.kind === 'area' && left.id === LEFT_AREA && left.content === 'view' && left.width !== undefined && left.open !== undefined
    && centreAreas.every((leaf) => leaf.content === 'tabs' && leaf.width === undefined && leaf.open === undefined)
    && centreAreas.some((leaf) => leaf.id === main);
}

/** The tree right of the left side area: the areas with tabs. */
export function centreOf(root: AreaNode): AreaNode {
  return root.kind === 'split' && root.children.length === 2 ? root.children[1] : root;
}

/** `layout` with a new centre. */
export function withCentre(layout: Layout, centre: AreaNode): Layout {
  const { root } = layout;
  if (root.kind !== 'split' || root.children.length !== 2 || root.children[1] === centre) return layout;
  return { ...layout, root: { ...root, children: [root.children[0], centre] } };
}

function savedPanel(raw: unknown): PropertiesPanel | null {
  // An `open` an older version saved is left behind: its folded state meant something else, `collapsed` is the strip.
  if (!isRecord(raw) || !isFiniteNumber(raw.width)) return null;
  const height = isFiniteNumber(raw.height) ? clampPanelHeight(raw.height) : null;
  return { width: clampPanelWidth(raw.width), height, collapsed: raw.collapsed === true };
}

/** A saved layout, checked rather than trusted; anything this version cannot show means the default. */
export function parseSavedLayout(raw: unknown): Layout {
  if (!isRecord(raw) || typeof raw.rail !== 'boolean') return defaultLayout();
  const root = savedNode(raw.root, new Set());
  const main = raw.main;
  if (!root || typeof main !== 'string' || !isKnownShape(root, main)) return defaultLayout();
  const panels: Record<string, PropertiesPanel> = {};
  const tabAreas = new Set(tabAreaIds(root));
  if (isRecord(raw.panels)) {
    for (const [areaId, value] of Object.entries(raw.panels)) {
      const panel = savedPanel(value);
      if (panel && tabAreas.has(areaId)) panels[areaId] = panel;
    }
  }
  return withValidLocks({ rail: raw.rail, root, main, panels });
}

// ---------------------------------------------------------------------------
// Locking

/** `node` with every leaf passed through `patch`; `node` itself if none changes. */
function mapLeaves(node: AreaNode, patch: (leaf: AreaLeaf) => AreaLeaf): AreaNode {
  if (node.kind === 'area') return patch(node);
  let changed = false;
  const children = node.children.map((child) => {
    const next = mapLeaves(child, patch);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...node, children } : node;
}

/**
 * `layout` with its locks made sound: the main area and an area without tabs
 * are not locked. `layout` itself if none is — after a new main area, a load.
 */
export function withValidLocks(layout: Layout): Layout {
  const root = mapLeaves(layout.root, (leaf) => {
    if (!leaf.locked || (leaf.id !== layout.main && leaf.content === 'tabs')) return leaf;
    const { locked: _locked, ...rest } = leaf;
    return rest;
  });
  return root === layout.root ? layout : { ...layout, root };
}

/** Is area `id` locked against new tabs? */
export const isAreaLocked = (layout: Layout, id: string): boolean => !!findArea(layout.root, id)?.locked;

/**
 * Where a new tab coming from area `from` opens — a middle click, "Open in
 * new tab", a duplicate: there, unless it is locked — then in the main area,
 * which is never locked.
 */
export function newTabAreaOf(layout: Layout, from: string): string {
  return isAreaLocked(layout, from) ? layout.main : from;
}
