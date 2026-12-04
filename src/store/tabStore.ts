import { create } from 'zustand';
import {
  ALL_ENTRIES_VIEW, createTabId, freshHistory, freshPage, moveInOrder, pinnedCount, pinnedFirst, pushHistory,
  stepPage, stripSessionFlags, successorOf, tabsToClose, type NavHistory, type Page, type SavedTabs, type Tab,
} from '../lib/tabs';
import type { TabColor } from '../lib/tabColors';
import { MAIN_AREA } from '../lib/areaLayout';
import { isContentView } from '../lib/modules';
import type { ActiveView } from '../types';
import {
  confirmLeave, guardKey, guardRegistered, holdsOpenEdit, leaveNeedsConfirm, useLeaveGuardStore,
} from './leaveGuardStore';
import { useSettingsStore } from './settingsStore';
import { useUIStore } from './uiStore';

/**
 * The tabs of one area (`lib/areaLayout.ts`): which are open there, in which
 * order, which is active, and the page while none is open.
 */
export interface AreaTabs {
  /** Tab ids, left to right. */
  order: readonly string[];
  activeTabId: string | null;
  /** The page while no tab is open. Not saved. */
  tabless: Page;
}

/**
 * The tabs: which are open in which area, in which order, which is active
 * there, and what each shows with its back/forward history. The rest of the
 * app talks to the tabs only through the functions exported here — it
 * navigates (`setActiveView`, `navigateBack`), opens, selects, moves and
 * closes tabs, and reads the active view. What a tab is titled and which icon
 * it carries is not known here: each kind of view supplies that itself
 * (`moduleTabLabels`).
 *
 * Every area keeps its own row of tabs; a tab is in exactly one. Navigating,
 * opening and Back/Forward act in the focused area (`focused`); selecting a
 * tab focuses its area. The active view is not held twice: it is the focused
 * area's active tab's page, or its `tabless` page while it has no tab open
 * (`selectActiveView`).
 *
 * Saving per vault is `vaultWorkspace.ts`'s business; this store only holds state.
 */
export interface TabsState {
  /** Per area id. */
  areas: Readonly<Record<string, AreaTabs>>;
  byId: Readonly<Record<string, Tab>>;
  /** The area navigating and opening act in. */
  focused: string;
  /** A tab just opened in the background, for the strip to point at; clears itself. Not saved. */
  attention: string | null;
}

const emptyArea = (): AreaTabs => ({ order: [], activeTabId: null, tabless: freshPage(ALL_ENTRIES_VIEW) });
/** What an area id with no row of tabs reads as. Never written. */
const NO_AREA: AreaTabs = emptyArea();

export const useTabStore = create<TabsState>(() => ({
  areas: { [MAIN_AREA]: emptyArea() },
  byId: {},
  focused: MAIN_AREA,
  attention: null,
}));

const get = useTabStore.getState;
const set = useTabStore.setState;

// ---------------------------------------------------------------------------
// Reading

/** The tabs of area `areaId`. */
export function selectArea(s: TabsState, areaId: string): AreaTabs {
  return s.areas[areaId] ?? NO_AREA;
}

/** The focused area's tabs. */
export function selectFocusedArea(s: TabsState): AreaTabs {
  return selectArea(s, s.focused);
}

/** The id of the area tab `tabId` is in, `null` if it is in none. */
export function areaOfTab(s: TabsState, tabId: string): string | null {
  for (const [areaId, area] of Object.entries(s.areas)) if (area.order.includes(tabId)) return areaId;
  return null;
}

/** The page area `areaId` shows: its active tab's, otherwise its tabless one. */
export function selectAreaPage(s: TabsState, areaId: string): Page {
  const area = selectArea(s, areaId);
  return (area.activeTabId ? s.byId[area.activeTabId] : undefined) ?? area.tabless;
}

/** The page Back and Forward walk through: the focused area's. */
export function selectActivePage(s: TabsState): Page {
  return selectAreaPage(s, s.focused);
}

export function selectActiveView(s: TabsState): ActiveView {
  return selectActivePage(s).view;
}

/** The view of the focused area, as a subscription. */
export function useActiveView(): ActiveView {
  return useTabStore(selectActiveView);
}

export function getActiveView(): ActiveView {
  return selectActiveView(get());
}

/** The focused area's active tab. */
export function getActiveTabId(): string | null {
  return selectFocusedArea(get()).activeTabId;
}

/** Every open tab — area by area, each left to right. */
export function openTabs(): Tab[] {
  const { areas, byId } = get();
  return Object.values(areas).flatMap((area) => area.order.map((id) => byId[id]));
}

/** Does any tab — or a page without a tab — show `type`/`id` in edit mode? */
export function isInEdit(s: TabsState, type: string, id: string): boolean {
  const inEdit = (view: ActiveView) => view.type === type && view.id === id && view.mode === 'edit';
  return Object.values(s.areas).some((area) =>
    (!area.activeTabId && inEdit(area.tabless.view)) || area.order.some((tabId) => inEdit(s.byId[tabId].view)));
}

// ---------------------------------------------------------------------------
// Leaving a page

/** The same page in the same mode is not leaving. */
function leavesPage(current: ActiveView, next: ActiveView): boolean {
  return !(current.type === next.type && current.id === next.id && current.mode === next.mode);
}

/**
 * May the open page be left? `true` right away when nothing is at stake,
 * `false` while editing is locked (`editLocked`: the question would go to a
 * view that is being torn down — the step is dropped, like a click on a locked
 * button), otherwise the answer to the question about unsaved changes.
 */
function mayLeave(leaves: boolean): boolean | Promise<boolean> {
  if (!leaves) return true;
  if (useUIStore.getState().editLocked) return false;
  if (!leaveNeedsConfirm()) return true;
  return confirmLeave();
}

/**
 * Runs `run` — immediately, or only after the question if the open page
 * carries unsaved changes and `leaves` leaves it. On "Keep editing", `run`
 * is dropped.
 */
function whenLeaveConfirmed(leaves: boolean, run: () => void): void {
  const ok = mayLeave(leaves);
  if (ok === true) run();
  else if (ok !== false) void ok.then((confirmed) => { if (confirmed) run(); });
}

/**
 * Asks about the edit in tab `tabId` if it carries changes: first
 * look — switch there and wait until the page has registered its guard
 * (it only mounts after the switch) —, then ask.
 * `true`: the tab may go. `false`: keep editing, or one is
 * somewhere else by now and the question would concern another page.
 */
export async function askInTab(tabId: string): Promise<boolean> {
  const tab = get().byId[tabId];
  if (!tab || !holdsOpenEdit(tab.view)) return true;
  const key = guardKey(tab.view.type, tab.view.id);
  if (getActiveTabId() !== tabId) selectTab(tabId);
  const registered = await guardRegistered(key);
  if (getActiveTabId() !== tabId) return false;
  // If the page does not register, there is nobody to ask — its work
  // is saved (autosave) or persisted along (draft).
  if (!registered) return true;
  if (useLeaveGuardStore.getState().guard?.key !== key) return false;
  if (useUIStore.getState().editLocked) return false;
  return confirmLeave();
}

// ---------------------------------------------------------------------------
// Navigating inside the active tab

/** `s` with area `areaId` changed by `patch`. */
function withAreaTabs(s: TabsState, areaId: string, patch: Partial<AreaTabs>): Partial<TabsState> {
  return { areas: { ...s.areas, [areaId]: { ...selectArea(s, areaId), ...patch } } };
}

/** `s` with `page` written into tab `tabId`, or into the focused area's tabless page for `null`. */
function withPage(s: TabsState, tabId: string | null, page: Page): Partial<TabsState> {
  if (!tabId) return withAreaTabs(s, s.focused, { tabless: page });
  return { byId: { ...s.byId, [tabId]: { ...s.byId[tabId], ...page } } };
}

/** `s` with `page` as the focused area's page — its active tab's, otherwise its tabless one. */
function withActivePage(s: TabsState, page: Page): Partial<TabsState> {
  return withPage(s, selectFocusedArea(s).activeTabId, page);
}

/**
 * Shows `view` in the active tab, as a step in its history. Without a tab, a
 * content view (an entry, a library page) opens one, which continues the path
 * before it: Back leads to where the entry was opened from.
 */
export function setActiveView(view: ActiveView): void {
  whenLeaveConfirmed(leavesPage(getActiveView(), view), () => {
    set((s) => {
      const area = selectFocusedArea(s);
      if (area.activeTabId || !isContentView(view)) {
        const page = selectActivePage(s);
        return withActivePage(s, { view, history: pushHistory(page.history, view) });
      }
      const id = createTabId();
      return {
        ...withAreaTabs(s, s.focused, { order: [id], activeTabId: id, tabless: freshPage(ALL_ENTRIES_VIEW) }),
        byId: { ...s.byId, [id]: { id, view, history: pushHistory(area.tabless.history, view) } },
      };
    });
  });
}

/**
 * The page from which a Back/Forward proceeds while its confirmation is open.
 * On "Keep editing" — and for a step that fell into the lock — it stays until
 * the next step replaces it; it is read only by whoever set it.
 */
let heldPage: Page | null = null;

/**
 * Back or Forward. The step proceeds from the history as it was before the question:
 * "Save" and "Discard" switch the page themselves (back to the list)
 * and would otherwise have shifted it by exactly that step — one would be back
 * on the page one wanted to leave.
 */
function stepGuarded(delta: -1 | 1): void {
  // A step into the void does not ask about unsaved changes: the
  // arrows are greyed out there, but the mouse buttons arrive anyway.
  const page = selectActivePage(get());
  if (!stepPage(page, delta)) return;
  const { focused } = get();
  const tabId = getActiveTabId();
  heldPage = page;
  whenLeaveConfirmed(true, () => {
    const before = heldPage;
    heldPage = null;
    set((s) => {
      if (s.focused !== focused || selectFocusedArea(s).activeTabId !== tabId || !before) return {};
      const next = stepPage(before, delta);
      return next ? withActivePage(s, next) : {};
    });
  });
}

export function navigateBack(): void {
  stepGuarded(-1);
}

export function navigateForward(): void {
  stepGuarded(1);
}

/**
 * Ends the editing of entry `id` in exactly this tab (`null` = the focused
 * area's page without a tab) — for a cancel whose tab is no longer the open
 * one when writing back. Not a step in the history.
 */
export function endEditInTab(tabId: string | null, id: string): void {
  set((s) => {
    const page = tabId ? s.byId[tabId] : selectFocusedArea(s).tabless;
    if (!page || page.view.id !== id || page.view.mode !== 'edit') return {};
    return withPage(s, tabId, { history: page.history, view: stripSessionFlags({ ...page.view, mode: 'view' }) });
  });
}

// ---------------------------------------------------------------------------
// Tabs

export interface OpenTabOptions {
  /** Insert right of this tab, in its area; at the end of its group without it (or if it is gone). */
  after?: string;
  /** The area to open it in, without `after`; the focused one by default. */
  area?: string;
  /** Make it the active tab — the default, and always while no tab is active. */
  activate?: boolean;
  /** Start with this history instead of a fresh one (duplicating a tab). */
  history?: NavHistory;
  /** Open it pinned, among the pinned tabs. */
  pinned?: boolean;
  /** Mark it with this colour. */
  color?: TabColor;
}

/**
 * The insertion slots of a group in `order` — within the pinned tabs, or
 * within the others —, end inclusive: a new tab may go right after the last
 * one. A move clamps to `end - 1`.
 */
function groupRange(order: readonly string[], byId: TabsState['byId'], pinned: boolean): [number, number] {
  const count = pinnedCount(order, byId);
  return pinned ? [0, count] : [count, order.length];
}

const clamp = (value: number, [min, max]: [number, number]) => Math.max(min, Math.min(max, value));

/** `tab` with `pinned` set, or without the field — it is `true` or absent, as it is saved. */
function withPinned(tab: Tab, pinned: boolean): Tab {
  const { pinned: _pinned, ...rest } = tab;
  return pinned ? { ...rest, pinned: true } : rest;
}

/** `tab` with `color`, or without the field for none — as it is saved. */
function withColor(tab: Tab, color: TabColor | null | undefined): Tab {
  const { color: _color, ...rest } = tab;
  return color ? { ...rest, color } : rest;
}

/**
 * Opens `view` in a new tab — right of `after` in its area, else in `area` or
 * the focused one —, with a fresh history unless one is given. Opening is not
 * leaving: the page that was open stays in its tab. A tab stays in its group:
 * a normal one opened after a pinned tab lands first among the normal ones.
 * Returns the new tab's id.
 */
export function openTab(view: ActiveView = ALL_ENTRIES_VIEW, options: OpenTabOptions = {}): string {
  const { after, activate = true, history, pinned = false, color } = options;
  const id = createTabId();
  set((s) => {
    const areaId = (after && areaOfTab(s, after)) || options.area || s.focused;
    const area = selectArea(s, areaId);
    const anchor = after ? area.order.indexOf(after) : -1;
    const range = groupRange(area.order, s.byId, pinned);
    const at = clamp(anchor < 0 ? range[1] : anchor + 1, range);
    const order = [...area.order.slice(0, at), id, ...area.order.slice(at)];
    const tab = withColor(withPinned({ id, view, history: history ?? freshHistory(view) }, pinned), color);
    const shown = activate || !area.activeTabId;
    return {
      ...withAreaTabs(s, areaId, { order, ...(shown ? { activeTabId: id } : {}) }),
      byId: { ...s.byId, [id]: tab },
      // A tab opened to be seen takes its area the focus, as selecting it would.
      ...(activate ? { focused: areaId } : {}),
    };
  });
  return id;
}

/** How long the strip points at a tab that opened in the background. */
// The same length as the `tab-attention` animation in index.css.
const ATTENTION_MS = 1600;
let attentionTimer: ReturnType<typeof setTimeout> | null = null;

function pointAt(id: string): void {
  if (attentionTimer !== null) clearTimeout(attentionTimer);
  set({ attention: id });
  attentionTimer = setTimeout(() => {
    attentionTimer = null;
    if (get().attention === id) set({ attention: null });
  }, ATTENTION_MS);
}

/**
 * Opens `view` in a new tab on the user's wish ("Open new tabs in the
 * background", a vault setting): the single place that decides whether such a
 * tab takes over or waits. A tab that waits is pointed at (`attention`) so it
 * is noticed. For everything that says "in a new tab" — middle click, the menu,
 * the search, Duplicate; the plus button and restoring tabs use `openTab`, whose
 * tab is always the one to show.
 */
export function openInNewTab(view: ActiveView, options: Omit<OpenTabOptions, 'activate'> = {}): string {
  const background = useSettingsStore.getState().settings.tabs.openInBackground;
  const id = openTab(view, { ...options, activate: !background });
  // With no active tab `openTab` shows the new one whatever the wish — then there is nothing to point at.
  const s = get();
  const areaId = areaOfTab(s, id);
  if (areaId && selectArea(s, areaId).activeTabId !== id) pointAt(id);
  return id;
}

/** `view` in read mode if it is the page `of` in edit mode — otherwise `view` itself. */
function readModeOf(view: ActiveView, of: ActiveView): ActiveView {
  if (view.mode !== 'edit' || view.type !== of.type || view.id !== of.id) return view;
  return { ...view, mode: 'view' };
}

/**
 * Opens a copy of tab `id` right next to it (`openInNewTab`), with the same page and the
 * same history — shared as is, or a copy if edit visits had to change. A
 * pinned tab's copy is pinned too, and the copy carries the same colour. A
 * page being edited opens in read mode in the copy, in its history as well —
 * one edit of an entry, not two. `isNew` stays behind: Cancel in the copy would delete what
 * the original still edits. Returns the new tab's id, `null` if `id` is gone.
 */
export function duplicateTab(id: string): string | null {
  const tab = get().byId[id];
  if (!tab) return null;
  const page = stripSessionFlags(tab.view);
  const view = readModeOf(page, page);
  // Histories are never changed in place, so the copy may share one that needs no change.
  const history = view === page ? tab.history : { ...tab.history, views: tab.history.views.map((v) => readModeOf(v, page)) };
  return openInNewTab(view, { after: id, history, pinned: !!tab.pinned, color: tab.color });
}

/**
 * Switching tabs is not a step in the history — it only changes which history
 * applies. The tab's area takes the focus.
 */
export function selectTab(id: string): void {
  const s = get();
  const areaId = areaOfTab(s, id);
  if (!areaId || (s.focused === areaId && selectArea(s, areaId).activeTabId === id)) return;
  // A deliberate switch ends the pointing: the strip follows the tab chosen, not the one that was pointed at.
  set({ ...withAreaTabs(s, areaId, { activeTabId: id }), focused: areaId, attention: null });
}

/**
 * Moves tab `id` to position `index` (0 = far left) — within its group:
 * a pinned tab stays among the pinned ones, a normal one among the others.
 */
export function moveTab(id: string, index: number): void {
  set((s) => {
    const tab = s.byId[id];
    const areaId = areaOfTab(s, id);
    if (!tab || !areaId) return {};
    const area = selectArea(s, areaId);
    const [first, end] = groupRange(area.order, s.byId, !!tab.pinned);
    const order = moveInOrder(area.order, id, clamp(index, [first, end - 1]));
    return order === area.order ? {} : withAreaTabs(s, areaId, { order });
  });
}

/**
 * Pins or unpins tab `id`. A pinned tab goes to the end of the pinned ones,
 * an unpinned one to the start of the others.
 */
export function setTabPinned(id: string, pinned: boolean): void {
  set((s) => {
    const tab = s.byId[id];
    const areaId = areaOfTab(s, id);
    if (!tab || !areaId || !!tab.pinned === pinned) return {};
    const byId = { ...s.byId, [id]: withPinned(tab, pinned) };
    const others = selectArea(s, areaId).order.filter((other) => other !== id);
    const at = pinnedCount(others, byId);
    return { ...withAreaTabs(s, areaId, { order: [...others.slice(0, at), id, ...others.slice(at)] }), byId };
  });
}

/**
 * Marks tab `id` with `color`, or takes the mark off (`null`). Only that tab
 * changes: the order and every other tab object stay as they are.
 */
export function setTabColor(id: string, color: TabColor | null): void {
  set((s) => {
    const tab = s.byId[id];
    if (!tab || (tab.color ?? null) === color) return {};
    return { byId: { ...s.byId, [id]: withColor(tab, color) } };
  });
}

/**
 * Closes the tabs without asking — `closeTabs` handles the asking. `land`:
 * the tab to end up in, if it stays; otherwise the neighbour takes over.
 */
function closeTabsNow(ids: readonly string[], land?: string): void {
  set((s) => {
    const closing = new Set(ids.filter((id) => s.byId[id]));
    if (!closing.size) return {};
    const byId = { ...s.byId };
    for (const id of closing) delete byId[id];
    const areas: Record<string, AreaTabs> = {};
    for (const [areaId, area] of Object.entries(s.areas)) {
      if (!area.order.some((id) => closing.has(id))) {
        areas[areaId] = area;
        continue;
      }
      const order = area.order.filter((id) => !closing.has(id));
      const activeTabId = land && order.includes(land) ? land : successorOf(area.order, area.activeTabId, closing);
      // The closed tabs' histories go with them; without a tab the tabless one starts fresh.
      const tabless = activeTabId ? area.tabless : freshPage(ALL_ENTRIES_VIEW);
      areas[areaId] = { order, activeTabId, tabless };
    }
    return { areas, byId };
  });
}

/**
 * Closes the tabs `ids`. The active one asks first if it carries unsaved
 * changes, each background tab with an open edit is shown and asked about in
 * turn (`askInTab`); "Keep editing" anywhere keeps every tab open and leaves
 * one on that page. Afterwards one is in `land` if given and still open,
 * otherwise back in the tab one closed from.
 */
export function closeTabs(ids: readonly string[], land?: string): void {
  const { byId } = get();
  const origin = getActiveTabId();
  const targets = ids.filter((id) => byId[id]);
  if (!targets.length) return;
  const closesActive = origin !== null && targets.includes(origin);
  const asking = targets.filter((id) => id !== origin && holdsOpenEdit(byId[id].view));

  const first = closesActive ? mayLeave(true) : true;
  if (first === false) return;
  if (first === true && !asking.length) {
    closeTabsNow(targets, land);
    return;
  }
  void (async () => {
    if (!(await first)) return;
    for (const id of asking) {
      if (!(await askInTab(id))) return;
    }
    closeTabsNow(targets, land ?? (origin && !closesActive ? origin : undefined));
  })();
}

/** Asks first if the tab is still being edited (`leaveGuardStore`). */
export function closeTab(id: string): void {
  closeTabs([id]);
}

/**
 * "Close others" (`'others'`) and "Close to the right" (`'right'`) of tab
 * `id`: pinned tabs stay. The edits among them are asked about as when
 * closing one (`closeTabs`) — the active tab through its own guard, which
 * also sees typing not yet saved; afterwards one is in tab `id`.
 */
export function closeTabsBeside(id: string, which: 'others' | 'right'): void {
  const s = get();
  const areaId = areaOfTab(s, id);
  if (!areaId) return;
  closeTabs(tabsToClose(selectArea(s, areaId).order, s.byId, id, which), id);
}

/**
 * Replaces every tab with `saved` — a vault's tabs when it opens, one row per
 * area it names (the main area always has one). Each tabless page starts
 * fresh at "All entries"; the focus goes to the saved area, otherwise to the
 * main area.
 */
export function restoreTabs(saved: SavedTabs): void {
  heldPage = null;
  const byId: Record<string, Tab> = {};
  const areas: Record<string, AreaTabs> = { [MAIN_AREA]: emptyArea() };
  for (const [areaId, area] of Object.entries(saved.areas)) {
    // A tab id is in one area only: the first to name it keeps it.
    const tabs = area.tabs.filter((tab) => !byId[tab.id]);
    for (const tab of tabs) byId[tab.id] = tab;
    const ids = tabs.map((tab) => tab.id);
    const activeTabId = area.activeTabId && ids.includes(area.activeTabId) ? area.activeTabId : null;
    // Pinned tabs stand at the front, whatever was saved.
    areas[areaId] = { order: pinnedFirst(ids, byId), activeTabId, tabless: freshPage(ALL_ENTRIES_VIEW) };
  }
  const focused = saved.focused && areas[saved.focused] ? saved.focused : MAIN_AREA;
  set({ areas, byId, focused, attention: null });
}

/** Closes every tab without asking: the start state, "All entries" without a tab. */
export function resetTabs(): void {
  restoreTabs({ areas: {}, focused: null });
}
