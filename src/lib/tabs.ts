import type { ActiveView } from '../types';
import { isViewId } from './modules';
import { isRecord } from './helpers';
import { isTabColorId } from './tabColors';

/**
 * The tab model, without React and without a store: what a tab is, its
 * back/forward history, and how both are saved. `store/tabStore.ts` holds the
 * state and the actions on it; nothing here knows a particular kind of view —
 * what differs per kind comes from the module registry (`lib/modules.ts`).
 */

/** A tab's back/forward history: the pages visited and the position one is at. */
export interface NavHistory {
  views: readonly ActiveView[];
  index: number;
}

/**
 * What is shown in one place: the page and the way there. A tab is one; the
 * view while an area has no tab open (`AreaTabs.tabless`) is the other.
 */
export interface Page {
  view: ActiveView;
  history: NavHistory;
}

/**
 * An open tab. Further properties of a tab (pinned, colour) are optional
 * fields here and in `SAVED_TAB_FIELDS`, which saving and restoring carry
 * without knowing them. Opening and duplicating name them: a new one also
 * needs an `OpenTabOptions` field, a `with…` helper beside `withPinned` and
 * `withColor` in `tabStore.ts` for `openTab`, and a line in `duplicateTab`.
 */
export interface Tab extends Page {
  id: string;
  /** Pinned: kept at the far left, narrow, spared by "Close others" and "Close to the right". */
  pinned?: true;
  /**
   * A colour mark: a stripe at the bottom of the pill — the id of one of the
   * settings' tab colours (`lib/tabColors.ts`). Absent, or an id the list no
   * longer has = no colour.
   */
  color?: string;
}

/**
 * Where the app starts, and where it lands without a tab: the start view —
 * a view's list without an ID, which `viewOrStart` resolves to whichever
 * view is start at the time.
 */
export const START_VIEW: ActiveView = { type: 'view' };

/** Upper limit per history: it is saved along with the tabs. */
export const MAX_HISTORY_LENGTH = 50;

export function createTabId(): string {
  return crypto.randomUUID();
}

/**
 * isNew does not go into the history: if one came back to the fresh edit view
 * via Back (or after a restart), Cancel would permanently delete an
 * entry that was autosaved long ago. Returns `view` itself when there is
 * nothing to strip: `useDeepLink` marks handled deep links by object, and a
 * copy would make Back replay them.
 */
export function stripSessionFlags(view: ActiveView): ActiveView {
  if (!('isNew' in view)) return view;
  const { isNew: _isNew, ...rest } = view;
  return rest;
}

export function freshHistory(view: ActiveView): NavHistory {
  return { views: [stripSessionFlags(view)], index: 0 };
}

export function freshPage(view: ActiveView): Page {
  return { view, history: freshHistory(view) };
}

/**
 * Appends a page after the current position and cuts off whatever lay ahead of it.
 * The same page (same type, same id) — e.g. switching into
 * edit mode — is not a new step. Only the view an entry is shown in is
 * taken over, so Back and Forward come back to it as it was left.
 */
export function pushHistory(history: NavHistory, view: ActiveView): NavHistory {
  const current = history.views[history.index];
  if (current && current.type === view.type && current.id === view.id) {
    if (current.savedView === view.savedView) return history;
    const views = history.views.slice();
    views[history.index] = { ...current, savedView: view.savedView };
    return { ...history, views };
  }
  const views = [...history.views.slice(0, history.index + 1), stripSessionFlags(view)]
    .slice(-MAX_HISTORY_LENGTH);
  return { views, index: views.length - 1 };
}

/** One step back (-1) or forward (1); `null` past either end. */
export function stepPage(page: Page, delta: -1 | 1): Page | null {
  const index = page.history.index + delta;
  if (index < 0 || index >= page.history.views.length) return null;
  return { view: page.history.views[index], history: { ...page.history, index } };
}

/** Moves `id` to `index` in `order`; `order` itself if nothing moves or `id` is unknown. */
export function moveInOrder(order: readonly string[], id: string, index: number): readonly string[] {
  const from = order.indexOf(id);
  const to = Math.max(0, Math.min(order.length - 1, Math.floor(index)));
  if (from < 0 || from === to) return order;
  const next = order.slice();
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/**
 * How many tabs at the front of `order` are pinned. The pinned tabs always
 * stand together at the front; everything that changes the order keeps it so.
 */
export function pinnedCount(order: readonly string[], byId: Readonly<Record<string, Tab>>): number {
  let count = 0;
  while (count < order.length && byId[order[count]]?.pinned) count++;
  return count;
}

/** `order` with the pinned tabs moved to the front, each group keeping its own order. */
export function pinnedFirst(order: readonly string[], byId: Readonly<Record<string, Tab>>): readonly string[] {
  const pinned = order.filter((id) => byId[id]?.pinned);
  if (pinned.length === pinnedCount(order, byId)) return order;
  return [...pinned, ...order.filter((id) => !byId[id]?.pinned)];
}

/**
 * The tabs "Close others" (`'others'`) or "Close to the right" (`'right'`)
 * of tab `id` closes: never a pinned one.
 */
export function tabsToClose(
  order: readonly string[], byId: Readonly<Record<string, Tab>>, id: string, which: 'others' | 'right',
): string[] {
  const index = order.indexOf(id);
  if (index < 0) return [];
  return order.filter((other, i) => other !== id && !byId[other]?.pinned && (which === 'others' || i > index));
}

/**
 * The tab that takes over when `closing` go: the right neighbour of the
 * active tab if it closes, else the left one. `null` when none is left.
 */
export function successorOf(order: readonly string[], activeTabId: string | null, closing: ReadonlySet<string>): string | null {
  if (activeTabId && !closing.has(activeTabId)) return activeTabId;
  const index = activeTabId ? order.indexOf(activeTabId) : -1;
  for (let i = index + 1; i < order.length; i++) if (!closing.has(order[i])) return order[i];
  for (let i = index - 1; i >= 0; i--) if (!closing.has(order[i])) return order[i];
  return null;
}

// ---------------------------------------------------------------------------
// Saving

/** The tabs of one area as they are saved and restored. */
export interface SavedAreaTabs {
  tabs: Tab[];
  activeTabId: string | null;
}

/** The tabs of every area of one vault, and the area that had the focus. */
export interface SavedTabs {
  areas: Record<string, SavedAreaTabs>;
  focused: string | null;
}

/**
 * The fields of a tab beyond `id`, `view` and `history` that are saved, each
 * with its check — a field that fails is left out. A new tab property adds
 * its line here.
 */
const SAVED_TAB_FIELDS: Record<string, (value: unknown) => boolean> = {
  pinned: (value) => value === true,
  color: isTabColorId,
};

function savedView(raw: unknown): ActiveView | null {
  // isViewId: a view type a later version dropped falls out cleanly instead of
  // rendering as a ghost view.
  if (!isRecord(raw) || !isViewId(raw.type)) return null;
  // isNew is a session flag, not tab state: if it survived a restart,
  // Cancel would permanently delete an entry that was long since autosaved.
  return stripSessionFlags(raw as unknown as ActiveView);
}

/**
 * Restores a saved history. A malformed shape, an unknown view type or an
 * index outside the list fall back to a history that ends with the tab's page.
 */
export function normalizeSavedHistory(raw: unknown, view: ActiveView): NavHistory {
  if (!isRecord(raw) || !Array.isArray(raw.views) || typeof raw.index !== 'number') return freshHistory(view);
  const views = raw.views.map(savedView).filter((v): v is ActiveView => !!v);
  // Filtering can drop entries before the index — then it no longer
  // matches, and the history would be a mystery. Better to start fresh.
  if (views.length !== raw.views.length || raw.index < 0 || raw.index >= views.length) return freshHistory(view);
  // Longer than the limit (written elsewhere): the oldest pages go, the position stays on its page.
  const dropped = Math.max(0, views.length - MAX_HISTORY_LENGTH);
  return pushHistory({ views: views.slice(dropped), index: Math.max(0, Math.floor(raw.index) - dropped) }, view);
}

function savedTab(raw: unknown): Tab | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id) return null;
  const view = savedView(raw.view);
  if (!view) return null;
  const tab: Tab = { id: raw.id, view, history: normalizeSavedHistory(raw.history, view) };
  for (const [field, valid] of Object.entries(SAVED_TAB_FIELDS)) {
    if (valid(raw[field])) (tab as unknown as Record<string, unknown>)[field] = raw[field];
  }
  return tab;
}

/**
 * The saved tabs of one area (`{ tabs, active }`), checked rather than
 * trusted. `seen` holds the tab ids already taken — by this area or one read
 * before it —, so an id is never in two places.
 */
function parseSavedArea(raw: unknown, seen: Set<string>): SavedAreaTabs {
  if (!isRecord(raw) || !Array.isArray(raw.tabs)) return { tabs: [], activeTabId: null };
  const tabs: Tab[] = [];
  for (const candidate of raw.tabs) {
    const tab = savedTab(candidate);
    if (!tab || seen.has(tab.id)) continue;
    seen.add(tab.id);
    tabs.push(tab);
  }
  const own = new Set(tabs.map((tab) => tab.id));
  const active = typeof raw.active === 'string' && own.has(raw.active) ? raw.active : tabs[0]?.id ?? null;
  return { tabs, activeTabId: active };
}

/**
 * The saved tabs of a vault, for the areas `areaIds` that hold tabs — an area
 * not among them is dropped, one without saved tabs starts empty. Anything
 * unreadable means: no tabs there.
 */
export function parseSavedTabs(raw: unknown, areaIds: readonly string[]): SavedTabs {
  const saved = isRecord(raw) && isRecord(raw.areas) ? raw.areas : {};
  const seen = new Set<string>();
  const areas: Record<string, SavedAreaTabs> = {};
  for (const areaId of areaIds) areas[areaId] = parseSavedArea(saved[areaId], seen);
  const focused = isRecord(raw) && typeof raw.focused === 'string' && areaIds.includes(raw.focused) ? raw.focused : null;
  return { areas, focused };
}

/** The tabs of every area as they are saved — the counterpart of `parseSavedTabs`. */
export function serializeTabs(saved: SavedTabs): unknown {
  const areas: Record<string, { tabs: Tab[]; active: string | null }> = {};
  for (const [areaId, area] of Object.entries(saved.areas)) areas[areaId] = { tabs: area.tabs, active: area.activeTabId };
  return { areas, focused: saved.focused };
}
