import { isRecord } from './helpers';
import { normalizeSizes } from './areaTree';

/**
 * The layout of the window below the title bar, without React and without a
 * store: the space right of the rail is a tree of splits whose leaves are
 * areas. An area that shows tabs has its own tab strip (`tabStore` keeps one
 * row of tabs per area id); a side area shows one fixed thing — the entry list
 * on the left, the tools of the open list on the right.
 *
 * The root is a row of the left side area, the centre and the right side
 * area. The centre is a tree of areas with tabs that the user splits, joins and
 * resizes (`lib/areaTree.ts`); one of them is the main area (`Layout.main`), a
 * role that any of them can take. `isKnownShape` holds a saved tree to that.
 * The rail and the title bar are not part of the tree.
 */

/** What an area shows. */
export type AreaContent = 'tabs' | 'entryList' | 'listTools';

/**
 * A leaf: one area. `width` and `open` only for side areas, which have a fixed
 * width and fold away. `tabBar: false` only for an area with tabs whose strip
 * is hidden.
 */
export interface AreaLeaf {
  kind: 'area';
  id: string;
  content: AreaContent;
  width?: number;
  open?: boolean;
  tabBar?: false;
}

/**
 * A split: its children side by side (`row`) or one above the other
 * (`column`). `sizes`: each child's share of the room, adding up to 1 —
 * inside the centre; the root row's side areas have pixel widths instead.
 */
export interface AreaSplit {
  kind: 'split';
  id: string;
  direction: 'row' | 'column';
  children: AreaNode[];
  sizes?: number[];
}

export type AreaNode = AreaLeaf | AreaSplit;

/** The floating properties window of an area that shows tabs. `height: null` = as tall as its content. */
export interface PropertiesPanel {
  open: boolean;
  width: number;
  height: number | null;
}

export interface Layout {
  /** The rail beside the tree — fixed, but it can be hidden. */
  rail: boolean;
  root: AreaNode;
  /** The id of the main area: never closed, never folded away, where lists open what is clicked in them. */
  main: string;
  /** Per area id; an area without an entry has `DEFAULT_PANEL`. */
  panels: Record<string, PropertiesPanel>;
}

export const LEFT_AREA = 'left';
/** The id of the main area of a fresh layout — the main area may later be another one (`Layout.main`). */
export const MAIN_AREA = 'main';
export const RIGHT_AREA = 'right';

export const SIDE_MIN_WIDTH = 180;
/** Width of the rail (fixed, not an area): the 32px buttons with 6px of air
 *  each, tight, so the list moves close to the icons
 *  (`.app-sidebar-left-with-rail` in index.css). `AppShell` works out the
 *  width of the left aside with it, the title bar the width of the logo, and
 *  the right side's default width follows from it — one number, never
 *  repeated as a literal or a class: two truths would yield a clipped rail
 *  *and* wrong widths next to it. */
export const RAIL_WIDTH = 44;
/** Together with the rail (`RAIL_WIDTH`), wider than the title bar's tool group on
 *  Windows/Linux — logo at rail width + menu + three navigation and two
 *  export/import buttons with their gaps, about 238px — so the tabs there
 *  start flush above the sheet. */
export const LEFT_DEFAULT_WIDTH = 226;
/** As wide as the left side as a whole — rail (`RAIL_WIDTH`) plus entry list. */
export const RIGHT_DEFAULT_WIDTH = RAIL_WIDTH + LEFT_DEFAULT_WIDTH;

export const PANEL_MIN_WIDTH = 220;
export const PANEL_MAX_WIDTH = 560;
export const PANEL_MIN_HEIGHT = 120;
export const DEFAULT_PANEL: PropertiesPanel = { open: true, width: 288, height: null };

/** The narrowest an area with tabs is drawn before areas fold away to the rail. */
export const AREA_MIN_WIDTH = 320;
/** The narrowest the main area is drawn; it never folds. */
export const MAIN_MIN_WIDTH = 380;
/** The smallest share a split gives one of its children while its divider is dragged. */
export const MIN_SHARE = 0.1;

/** A new area's id — unique enough within one layout. */
export const createAreaId = (): string => `area-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** The layout of a vault that has none saved, and what "Reset layout" returns to. */
export function defaultLayout(): Layout {
  return {
    rail: true,
    root: {
      kind: 'split',
      id: 'root',
      direction: 'row',
      children: [
        { kind: 'area', id: LEFT_AREA, content: 'entryList', width: LEFT_DEFAULT_WIDTH, open: true },
        { kind: 'area', id: MAIN_AREA, content: 'tabs' },
        { kind: 'area', id: RIGHT_AREA, content: 'listTools', width: RIGHT_DEFAULT_WIDTH, open: true },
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

/** `root` with area `id` changed by `patch`; `root` itself if nothing changes. */
export function withArea(root: AreaNode, id: string, patch: Partial<Pick<AreaLeaf, 'width' | 'open'>>): AreaNode {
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

const CONTENTS: ReadonlySet<string> = new Set<AreaContent>(['tabs', 'entryList', 'listTools']);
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
 * The tree this version can show: a row of the entry list, the centre and
 * the list tools, the side areas with a width and an open state, the centre
 * made of areas with tabs only, one of them `main`.
 */
function isKnownShape(root: AreaNode, main: string): boolean {
  if (root.kind !== 'split' || root.direction !== 'row' || root.children.length !== 3) return false;
  const [left, centre, right] = root.children;
  const side = (node: AreaNode, id: string, content: AreaContent) =>
    node.kind === 'area' && node.id === id && node.content === content && node.width !== undefined && node.open !== undefined;
  const centreAreas = areaLeaves(centre);
  return side(left, LEFT_AREA, 'entryList')
    && centreAreas.every((leaf) => leaf.content === 'tabs' && leaf.width === undefined && leaf.open === undefined)
    && centreAreas.some((leaf) => leaf.id === main)
    && side(right, RIGHT_AREA, 'listTools');
}

/** The tree between the side areas: the areas with tabs. */
export function centreOf(root: AreaNode): AreaNode {
  return root.kind === 'split' && root.children.length === 3 ? root.children[1] : root;
}

/** `layout` with a new centre. */
export function withCentre(layout: Layout, centre: AreaNode): Layout {
  const { root } = layout;
  if (root.kind !== 'split' || root.children.length !== 3 || root.children[1] === centre) return layout;
  return { ...layout, root: { ...root, children: [root.children[0], centre, root.children[2]] } };
}

function savedPanel(raw: unknown): PropertiesPanel | null {
  if (!isRecord(raw) || typeof raw.open !== 'boolean' || !isFiniteNumber(raw.width)) return null;
  const height = isFiniteNumber(raw.height) ? clampPanelHeight(raw.height) : null;
  return { open: raw.open, width: clampPanelWidth(raw.width), height };
}

/** A saved layout, checked rather than trusted; anything this version cannot show means the default. */
export function parseSavedLayout(raw: unknown): Layout {
  if (!isRecord(raw) || typeof raw.rail !== 'boolean') return defaultLayout();
  const root = savedNode(raw.root, new Set());
  // Saved before the main area became a role: it was the area called so.
  const main = typeof raw.main === 'string' ? raw.main : MAIN_AREA;
  if (!root || !isKnownShape(root, main)) return defaultLayout();
  const panels: Record<string, PropertiesPanel> = {};
  const tabAreas = new Set(tabAreaIds(root));
  if (isRecord(raw.panels)) {
    for (const [areaId, value] of Object.entries(raw.panels)) {
      const panel = savedPanel(value);
      if (panel && tabAreas.has(areaId)) panels[areaId] = panel;
    }
  }
  return { rail: raw.rail, root, main, panels };
}
