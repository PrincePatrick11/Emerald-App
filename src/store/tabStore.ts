import { create } from 'zustand';
import {
  ALL_ENTRIES_VIEW, createTabId, freshHistory, freshPage, moveInOrder, pinnedCount, pinnedFirst, pushHistory,
  stepPage, stripSessionFlags, successorOf, tabsToClose, type NavHistory, type Page, type SavedTabs, type Tab,
} from '../lib/tabs';
import type { TabColor } from '../lib/tabColors';
import { isContentView, needsRightSidebar } from '../lib/modules';
import type { ActiveView } from '../types';
import {
  confirmLeave, guardKey, guardRegistered, holdsOpenEdit, leaveNeedsConfirm, useLeaveGuardStore,
} from './leaveGuardStore';
import { useSettingsStore } from './settingsStore';
import { useUIStore } from './uiStore';

/**
 * The tabs: which are open, in which order, which is active, and what each
 * shows with its back/forward history. The rest of the app talks to the tabs
 * only through the functions exported here — it navigates (`setActiveView`,
 * `navigateBack`), opens, selects, moves and closes tabs, and reads the active
 * view. What a tab is titled and which icon it carries is not known here: each
 * kind of view supplies that itself (`moduleTabLabels`).
 *
 * The active view is not held twice: it is the active tab's page, or
 * `tabless` while no tab is open (`selectActiveView`).
 *
 * Saving per vault is `vaultTabs.ts`'s business; this store only holds state.
 */
export interface TabsState {
  /** Tab ids, left to right. */
  order: readonly string[];
  byId: Readonly<Record<string, Tab>>;
  activeTabId: string | null;
  /** The page while no tab is open. Not saved. */
  tabless: Page;
  /** A tab just opened in the background, for the strip to point at; clears itself. Not saved. */
  attention: string | null;
}

export const useTabStore = create<TabsState>(() => ({
  order: [],
  byId: {},
  activeTabId: null,
  tabless: freshPage(ALL_ENTRIES_VIEW),
  attention: null,
}));

const get = useTabStore.getState;
const set = useTabStore.setState;

// ---------------------------------------------------------------------------
// Reading

/** The page Back and Forward walk through: the active tab's, otherwise the tabless one. */
export function selectActivePage(s: TabsState): Page {
  return (s.activeTabId ? s.byId[s.activeTabId] : undefined) ?? s.tabless;
}

export function selectActiveView(s: TabsState): ActiveView {
  return selectActivePage(s).view;
}

/** The view in the main area, as a subscription. */
export function useActiveView(): ActiveView {
  return useTabStore(selectActiveView);
}

export function getActiveView(): ActiveView {
  return selectActiveView(get());
}

export function getActiveTabId(): string | null {
  return get().activeTabId;
}

/** The open tabs, left to right. */
export function openTabs(): Tab[] {
  const { order, byId } = get();
  return order.map((id) => byId[id]);
}

/** Does any tab — or the view without a tab — show `type`/`id` in edit mode? */
export function isInEdit(s: TabsState, type: string, id: string): boolean {
  const inEdit = (view: ActiveView) => view.type === type && view.id === id && view.mode === 'edit';
  if (!s.activeTabId && inEdit(s.tabless.view)) return true;
  return s.order.some((tabId) => inEdit(s.byId[tabId].view));
}

// ---------------------------------------------------------------------------
// Leaving a page

/** Opens the right sidebar for `view` if it needs it (`needsRightSidebar`) — without saving that as the user's choice. */
function showSidebarFor(view: ActiveView): void {
  if (needsRightSidebar(view) && !useUIStore.getState().rightSidebarOpen) {
    useUIStore.setState({ rightSidebarOpen: true });
  }
}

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
  if (get().activeTabId !== tabId) selectTab(tabId);
  const registered = await guardRegistered(key);
  if (get().activeTabId !== tabId) return false;
  // If the page does not register, there is nobody to ask — its work
  // is saved (autosave) or persisted along (draft).
  if (!registered) return true;
  if (useLeaveGuardStore.getState().guard?.key !== key) return false;
  if (useUIStore.getState().editLocked) return false;
  return confirmLeave();
}

// ---------------------------------------------------------------------------
// Navigating inside the active tab

/** `s` with `page` written into tab `tabId`, or into the tabless page for `null`. */
function withPage(s: TabsState, tabId: string | null, page: Page): Partial<TabsState> {
  if (!tabId) return { tabless: page };
  return { byId: { ...s.byId, [tabId]: { ...s.byId[tabId], ...page } } };
}

/** `s` with `page` as the active page — the active tab's, otherwise the tabless one. */
function withActivePage(s: TabsState, page: Page): Partial<TabsState> {
  return withPage(s, s.activeTabId, page);
}

/**
 * Shows `view` in the active tab, as a step in its history. Without a tab, a
 * content view (an entry, a library page) opens one, which continues the path
 * before it: Back leads to where the entry was opened from.
 */
export function setActiveView(view: ActiveView): void {
  whenLeaveConfirmed(leavesPage(getActiveView(), view), () => {
    showSidebarFor(view);
    set((s) => {
      if (s.activeTabId || !isContentView(view)) {
        const page = selectActivePage(s);
        return withActivePage(s, { view, history: pushHistory(page.history, view) });
      }
      const id = createTabId();
      return {
        order: [id],
        byId: { [id]: { id, view, history: pushHistory(s.tabless.history, view) } },
        activeTabId: id,
        tabless: freshPage(ALL_ENTRIES_VIEW),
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
  const tabId = get().activeTabId;
  heldPage = page;
  whenLeaveConfirmed(true, () => {
    const before = heldPage;
    heldPage = null;
    set((s) => {
      if (s.activeTabId !== tabId || !before) return {};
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
 * Ends the editing of entry `id` in exactly this tab (`null` = the view
 * without a tab) — for a cancel whose tab is no longer the open one when
 * writing back. Not a step in the history.
 */
export function endEditInTab(tabId: string | null, id: string): void {
  set((s) => {
    const page = tabId ? s.byId[tabId] : s.tabless;
    if (!page || page.view.id !== id || page.view.mode !== 'edit') return {};
    return withPage(s, tabId, { history: page.history, view: stripSessionFlags({ ...page.view, mode: 'view' }) });
  });
}

// ---------------------------------------------------------------------------
// Tabs

export interface OpenTabOptions {
  /** Insert right of this tab; at the end of its group without it (or if it is gone). */
  after?: string;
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
function groupRange(s: TabsState, pinned: boolean): [number, number] {
  const count = pinnedCount(s.order, s.byId);
  return pinned ? [0, count] : [count, s.order.length];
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
 * Opens `view` in a new tab, with a fresh history unless one is given.
 * Opening is not leaving: the page that was open stays in its tab. A tab
 * stays in its group: a normal one opened after a pinned tab lands first
 * among the normal ones. Returns the new tab's id.
 */
export function openTab(view: ActiveView = ALL_ENTRIES_VIEW, options: OpenTabOptions = {}): string {
  const { after, activate = true, history, pinned = false, color } = options;
  const id = createTabId();
  set((s) => {
    const anchor = after ? s.order.indexOf(after) : -1;
    const range = groupRange(s, pinned);
    const at = clamp(anchor < 0 ? range[1] : anchor + 1, range);
    const order = [...s.order.slice(0, at), id, ...s.order.slice(at)];
    const tab = withColor(withPinned({ id, view, history: history ?? freshHistory(view) }, pinned), color);
    return { order, byId: { ...s.byId, [id]: tab }, ...(activate || !s.activeTabId ? { activeTabId: id } : {}) };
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
  if (get().activeTabId !== id) pointAt(id);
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

/** Switching tabs is not a step in the history — it only changes which history applies. */
export function selectTab(id: string): void {
  const tab = get().byId[id];
  if (!tab || get().activeTabId === id) return;
  // A deliberate switch ends the pointing: the strip follows the tab chosen, not the one that was pointed at.
  set({ activeTabId: id, attention: null });
}

/**
 * Moves tab `id` to position `index` (0 = far left) — within its group:
 * a pinned tab stays among the pinned ones, a normal one among the others.
 */
export function moveTab(id: string, index: number): void {
  set((s) => {
    const tab = s.byId[id];
    if (!tab) return {};
    const [first, end] = groupRange(s, !!tab.pinned);
    const order = moveInOrder(s.order, id, clamp(index, [first, end - 1]));
    return order === s.order ? {} : { order };
  });
}

/**
 * Pins or unpins tab `id`. A pinned tab goes to the end of the pinned ones,
 * an unpinned one to the start of the others.
 */
export function setTabPinned(id: string, pinned: boolean): void {
  set((s) => {
    const tab = s.byId[id];
    if (!tab || !!tab.pinned === pinned) return {};
    const byId = { ...s.byId, [id]: withPinned(tab, pinned) };
    const others = s.order.filter((other) => other !== id);
    const at = pinnedCount(others, byId);
    return { byId, order: [...others.slice(0, at), id, ...others.slice(at)] };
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
    const order = s.order.filter((id) => !closing.has(id));
    const byId = { ...s.byId };
    for (const id of closing) delete byId[id];
    const activeTabId = land && byId[land] ? land : successorOf(s.order, s.activeTabId, closing);
    // The closed tabs' histories go with them; without a tab the tabless one starts fresh.
    const tabless = activeTabId ? s.tabless : freshPage(ALL_ENTRIES_VIEW);
    return { order, byId, activeTabId, tabless };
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
  const { byId, activeTabId: origin } = get();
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
  const { order, byId } = get();
  closeTabs(tabsToClose(order, byId, id, which), id);
}

/**
 * Replaces every tab with `saved` — a vault's tabs when it opens. The
 * tabless page starts fresh at "All entries". A restored tab in edit mode
 * needs the sidebar, even if it was last collapsed.
 */
export function restoreTabs(saved: SavedTabs): void {
  heldPage = null;
  const byId: Record<string, Tab> = {};
  for (const tab of saved.tabs) byId[tab.id] = tab;
  const activeTabId = saved.activeTabId && byId[saved.activeTabId] ? saved.activeTabId : null;
  // Pinned tabs stand at the front, whatever was saved.
  set({ order: pinnedFirst(saved.tabs.map((tab) => tab.id), byId), byId, activeTabId, tabless: freshPage(ALL_ENTRIES_VIEW), attention: null });
  showSidebarFor(getActiveView());
}

/** Closes every tab without asking: the start state, "All entries" without a tab. */
export function resetTabs(): void {
  restoreTabs({ tabs: [], activeTabId: null });
}
