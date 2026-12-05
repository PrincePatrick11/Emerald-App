import { create } from 'zustand';
import {
  ALL_ENTRIES_VIEW, createTabId, freshHistory, freshPage, moveInOrder, pinnedCount, pinnedFirst, pushHistory,
  stepPage, stripSessionFlags, successorOf, tabsToClose, type NavHistory, type Page, type SavedTabs, type Tab,
} from '../lib/tabs';
import type { TabColor } from '../lib/tabColors';
import {
  isTabArea, linkOf, listTargetOf, MAIN_AREA, openingAreaOf, tabAreaIds, type Layout,
} from '../lib/areaLayout';
import type { SplitSide } from '../lib/areaTree';
import { isContentView } from '../lib/modules';
import type { ActiveView } from '../types';
import {
  confirmLeave, guardKey, guardOf, guardRegistered, holdsOpenEdit, leaveNeedsConfirm,
} from './leaveGuardStore';
import { copyStack, getMainArea, removeArea, splitArea, useLayoutStore } from './layoutStore';
import { floatArea } from './foldStore';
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
 * opening and Back/Forward act in the focused area (`focused`) — the one
 * worked in last; selecting a tab or clicking into an area focuses it. A page
 * acts in its own area (`setAreaView`), the lists in the main area or the
 * area theirs is linked to (`openFromList`); what would open in an area locked
 * against new tabs opens where its lists open (`getOpeningArea`). The active view is not held twice: it is the focused
 * area's active tab's page, or its `tabless` page while it has no tab open
 * (`selectActiveView`). An area other than the main one that loses its last
 * tab goes away (`layoutStore.removeArea`).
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
  /** The area that showed an entry when it was worked in last — what context views follow without a link. Not saved. */
  lastEntryArea: string | null;
}

const emptyArea = (): AreaTabs => ({ order: [], activeTabId: null, tabless: freshPage(ALL_ENTRIES_VIEW) });
/** What an area id with no row of tabs reads as. Never written. */
const NO_AREA: AreaTabs = emptyArea();

export const useTabStore = create<TabsState>(() => ({
  areas: { [MAIN_AREA]: emptyArea() },
  byId: {},
  focused: MAIN_AREA,
  attention: null,
  lastEntryArea: null,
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

/** The view area `areaId` shows. */
export function selectAreaView(s: TabsState, areaId: string): ActiveView {
  return selectAreaPage(s, areaId).view;
}

/** The view of the focused area, as a subscription. */
export function useActiveView(): ActiveView {
  return useTabStore(selectActiveView);
}

/** The view of area `areaId`, as a subscription — what a page reads about itself. */
export function useAreaView(areaId: string): ActiveView {
  return useTabStore((s) => selectAreaView(s, areaId));
}

export function getActiveView(): ActiveView {
  return selectActiveView(get());
}

export function getAreaView(areaId: string): ActiveView {
  return selectAreaView(get(), areaId);
}

/** The focused area's active tab. */
export function getActiveTabId(): string | null {
  return selectFocusedArea(get()).activeTabId;
}

/** Area `areaId`'s active tab. */
export function getAreaActiveTabId(areaId: string): string | null {
  return selectArea(get(), areaId).activeTabId;
}

/** The areas whose page shows a view for which `test` holds. */
export function areasShowing(test: (view: ActiveView) => boolean): string[] {
  const s = get();
  return Object.keys(s.areas).filter((areaId) => test(selectAreaView(s, areaId)));
}

/** The area worked in last. */
export function getFocusedArea(): string {
  return get().focused;
}

const layoutNow = (): Layout => useLayoutStore.getState().layout;

/**
 * Where a link, a new item or a new tab from area `from` (the one worked in by
 * default) opens: there — unless it is locked against new tabs, then in the
 * area it is linked to, else in the main one.
 */
export function getOpeningArea(from: string = get().focused): string {
  return openingAreaOf(layoutNow(), from);
}

/** Where a click in a list of area `from` opens: the area it is linked to, else the main one. */
export function getListTarget(from: string | null): string {
  return listTargetOf(layoutNow(), from);
}

/**
 * The area whose entry the context views of area `areaId` show: the area it
 * is linked to, whatever that shows; without a link the first area other than
 * `areaId` that shows an entry — the focused one, the one that showed an
 * entry when last worked in, the main one, then any. `null` if none does.
 */
export function selectContextSource(s: TabsState, layout: Layout, areaId: string): string | null {
  const link = linkOf(layout, areaId);
  if (link) return link;
  const candidates = [s.focused, s.lastEntryArea, layout.main, ...Object.keys(s.areas)];
  return candidates.find((id): id is string => !!id && id !== areaId && !!s.areas[id] && selectAreaView(s, id).type === 'entry') ?? null;
}

/** Every open tab — area by area, each left to right. */
export function openTabs(): Tab[] {
  const { areas, byId } = get();
  return Object.values(areas).flatMap((area) => area.order.map((id) => byId[id]));
}

/** Does any tab — or a page without a tab — show `type`/`id` in edit mode? */
export function isInEdit(s: TabsState, type: string, id: string): boolean {
  return editingPageOf(s, type, id) !== null;
}

/**
 * Where `type`/`id` is shown in edit mode: the area and the tab (`null`: the
 * area's page without a tab); `null` if nowhere. A record is edited in one
 * place at a time — a second area shows it for reading.
 */
export function editingPageOf(s: TabsState, type: string, id: string): { areaId: string; tabId: string | null } | null {
  const inEdit = (view: ActiveView) => view.type === type && view.id === id && view.mode === 'edit';
  for (const [areaId, area] of Object.entries(s.areas)) {
    if (!area.activeTabId && inEdit(area.tabless.view)) return { areaId, tabId: null };
    const tabId = area.order.find((other) => inEdit(s.byId[other].view));
    if (tabId) return { areaId, tabId };
  }
  return null;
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
function mayLeave(areaId: string, leaves: boolean): boolean | Promise<boolean> {
  if (!leaves) return true;
  if (useUIStore.getState().editLocked) return false;
  if (!leaveNeedsConfirm(areaId)) return true;
  return confirmLeave(areaId);
}

/**
 * Runs `run` — immediately, or only after the question if area `areaId`'s
 * page carries unsaved changes and `leaves` leaves it. On "Keep editing",
 * `run` is dropped.
 */
function whenLeaveConfirmed(areaId: string, leaves: boolean, run: () => void): void {
  const ok = mayLeave(areaId, leaves);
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
  const areaId = areaOfTab(get(), tabId);
  if (!tab || !areaId || !holdsOpenEdit(tab.view)) return true;
  const key = guardKey(tab.view.type, tab.view.id);
  const shown = () => get().focused === areaId && getAreaActiveTabId(areaId) === tabId;
  if (!shown()) selectTab(tabId);
  // A folded area's page is not mounted and could not be asked.
  floatArea(areaId);
  const registered = await guardRegistered(areaId, key);
  if (!shown()) return false;
  // If the page does not register, there is nobody to ask — its work
  // is saved (autosave) or persisted along (draft).
  if (!registered) return true;
  if (guardOf(areaId)?.key !== key) return false;
  if (useUIStore.getState().editLocked) return false;
  return confirmLeave(areaId);
}

// ---------------------------------------------------------------------------
// Navigating inside the active tab

/** `s` with area `areaId` changed by `patch`. */
function withAreaTabs(s: TabsState, areaId: string, patch: Partial<AreaTabs>): Partial<TabsState> {
  return { areas: { ...s.areas, [areaId]: { ...selectArea(s, areaId), ...patch } } };
}

/** `s` with `page` written into tab `tabId`, or into area `areaId`'s tabless page for `null`. */
function withPage(s: TabsState, areaId: string, tabId: string | null, page: Page): Partial<TabsState> {
  if (!tabId) return withAreaTabs(s, areaId, { tabless: page });
  return { byId: { ...s.byId, [tabId]: { ...s.byId[tabId], ...page } } };
}

/** `s` with `page` as area `areaId`'s page — its active tab's, otherwise its tabless one. */
function withAreaPage(s: TabsState, areaId: string, page: Page): Partial<TabsState> {
  return withPage(s, areaId, selectArea(s, areaId).activeTabId, page);
}

/**
 * `view`, or — if it asks for editing what another place is editing
 * already — the same in read mode: one record is edited in one place.
 */
function oneEditAtATime(s: TabsState, areaId: string, view: ActiveView): ActiveView {
  if (view.mode !== 'edit' || !view.id) return view;
  const editing = editingPageOf(s, view.type, view.id);
  if (!editing) return view;
  const here = editing.areaId === areaId && editing.tabId === selectArea(s, areaId).activeTabId;
  return here ? view : stripSessionFlags({ ...view, mode: 'view' });
}

/**
 * Shows `view` in area `areaId`'s active tab, as a step in its history.
 * Without a tab, a content view (an entry, a library page) opens one, which
 * continues the path before it: Back leads to where the entry was opened
 * from. `focus`: the area becomes the one worked in.
 */
export function setAreaView(areaId: string, view: ActiveView, { focus = false }: { focus?: boolean } = {}): void {
  whenLeaveConfirmed(areaId, leavesPage(getAreaView(areaId), view), () => {
    set((s) => {
      // An area closed while the step waited (a save, a question) takes nothing in.
      if (!s.areas[areaId] && !isTabArea(useLayoutStore.getState().layout, areaId)) return {};
      const area = selectArea(s, areaId);
      const shown = oneEditAtATime(s, areaId, view);
      const focusPatch = focus && s.areas[areaId] ? { focused: areaId } : {};
      if (area.activeTabId || !isContentView(shown)) {
        const page = selectAreaPage(s, areaId);
        return { ...withAreaPage(s, areaId, { view: shown, history: pushHistory(page.history, shown) }), ...focusPatch };
      }
      const id = createTabId();
      return {
        ...withAreaTabs(s, areaId, { order: [id], activeTabId: id, tabless: freshPage(ALL_ENTRIES_VIEW) }),
        byId: { ...s.byId, [id]: { id, view: shown, history: pushHistory(area.tabless.history, shown) } },
        ...focusPatch,
      };
    });
  });
}

/**
 * Shows `view` in the area worked in last — links, new items, the rail. A
 * locked area stays as it is: then where its lists open, which takes the focus.
 */
export function setActiveView(view: ActiveView): void {
  openLinkFrom(view, get().focused);
}

/**
 * Shows `view` coming from area `from` — a link in its page or its
 * properties: there, unless it is locked (`getOpeningArea`); an area it goes
 * to instead takes the focus.
 */
export function openLinkFrom(view: ActiveView, from: string): void {
  const areaId = getOpeningArea(from);
  setAreaView(areaId, view, { focus: areaId !== from });
}

/**
 * Shows `view` where a click in a list of area `from` opens — the area it
 * is linked to, else the main area —, which takes the focus. Without `from`
 * (the entry list beside the rail, a window): the main area.
 */
export function openFromList(view: ActiveView, from: string | null = null): void {
  setAreaView(listTargetOf(layoutNow(), from), view, { focus: true });
}

/** Opens `view` in a new tab where a click in a list of area `from` opens — a middle click in a list. */
export function openFromListNewTab(view: ActiveView, from: string | null = null): string {
  return openInNewTab(view, { area: listTargetOf(layoutNow(), from) });
}

/**
 * Shows `type`/`id` in edit mode in area `areaId` — or, if another place
 * edits it already, goes there: one record is edited in one place.
 */
export function editInArea(areaId: string, view: ActiveView): void {
  const s = get();
  const editing = view.id ? editingPageOf(s, view.type, view.id) : null;
  if (!editing) {
    setAreaView(areaId, { ...view, mode: 'edit' }, { focus: true });
    return;
  }
  if (editing.tabId) selectTab(editing.tabId);
  else focusArea(editing.areaId);
}

/** Makes area `areaId` the one worked in — a click into it. */
export function focusArea(areaId: string): void {
  if (get().focused !== areaId && get().areas[areaId]) set({ focused: areaId });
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
  whenLeaveConfirmed(focused, true, () => {
    const before = heldPage;
    heldPage = null;
    set((s) => {
      if (s.focused !== focused || selectFocusedArea(s).activeTabId !== tabId || !before) return {};
      const next = stepPage(before, delta);
      // A step back into an edit another place holds by now shows it for reading.
      return next ? withAreaPage(s, focused, { ...next, view: oneEditAtATime(s, focused, next.view) }) : {};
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
 * Ends the editing of entry `id` in exactly this tab (`null` = area
 * `areaId`'s page without a tab) — for a cancel whose tab is no longer the
 * open one when writing back. Not a step in the history.
 */
export function endEditInTab(tabId: string | null, id: string, areaId: string): void {
  set((s) => {
    const page = tabId ? s.byId[tabId] : selectArea(s, areaId).tabless;
    if (!page || page.view.id !== id || page.view.mode !== 'edit') return {};
    return withPage(s, areaId, tabId, { history: page.history, view: stripSessionFlags({ ...page.view, mode: 'view' }) });
  });
}

// ---------------------------------------------------------------------------
// Tabs

export interface OpenTabOptions {
  /** Insert right of this tab, in its area; at the end of its group without it (or if it is gone). */
  after?: string;
  /** The area to open it in, without `after`; by default the focused one, or where it opens if that is locked. */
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
    const areaId = (after && areaOfTab(s, after)) || options.area || openingAreaOf(layoutNow(), s.focused);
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
  const from = areaOfTab(get(), id);
  if (!tab || !from) return null;
  const page = stripSessionFlags(tab.view);
  let view = readModeOf(page, page);
  // Histories are never changed in place, so the copy may share one that needs no change.
  let history = view === page ? tab.history : { ...tab.history, views: tab.history.views.map((v) => readModeOf(v, page)) };
  // Every stack it shows or leads back to is copied with its sections: the two tabs fold and change theirs apart.
  const copies = new Map<string, string>();
  for (const v of [view, ...history.views]) {
    if (v.type === 'stack' && v.id && !copies.has(v.id)) copies.set(v.id, copyStack(v.id));
  }
  if (copies.size) {
    const swap = (v: ActiveView) => (v.type === 'stack' && v.id && copies.has(v.id) ? { ...v, id: copies.get(v.id)! } : v);
    view = swap(view);
    history = { ...history, views: history.views.map(swap) };
  }
  // Beside the original — unless its area is locked: then where that one's new tabs go.
  const area = getOpeningArea(from);
  const place = area === from ? { after: id } : { area };
  return openInNewTab(view, { ...place, history, pinned: !!tab.pinned, color: tab.color });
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
  dropEmptyAreas();
}

/**
 * An area other than the main one without a tab goes away, in the layout as
 * well; the focus then goes to the main area.
 */
export function dropEmptyAreas(): void {
  const main = getMainArea();
  const s = get();
  // The layout's areas too: one saved without tabs has no row here at all.
  const known = new Set([...Object.keys(s.areas), ...tabAreaIds(useLayoutStore.getState().layout.root)]);
  const empty = [...known].filter((areaId) => areaId !== main && !s.areas[areaId]?.order.length);
  if (!empty.length) return;
  const areas = { ...s.areas };
  for (const areaId of empty) delete areas[areaId];
  if (!areas[main]) areas[main] = emptyArea();
  set({ areas, focused: areas[s.focused] ? s.focused : main });
  for (const areaId of empty) removeArea(areaId);
}

/**
 * Closes the tabs `ids`. The active one asks first if it carries unsaved
 * changes, each background tab with an open edit is shown and asked about in
 * turn (`askInTab`); "Keep editing" anywhere keeps every tab open and leaves
 * one on that page. Afterwards one is in `land` if given and still open,
 * otherwise back in the tab one closed from.
 */
export function closeTabs(ids: readonly string[], land?: string): void {
  const { byId, focused } = get();
  const origin = getActiveTabId();
  const targets = ids.filter((id) => byId[id]);
  if (!targets.length) return;
  const closesActive = origin !== null && targets.includes(origin);
  // The page another area shows asks through its own guard, which also sees typing not yet saved.
  const shownElsewhere = targets.flatMap((id) => {
    const areaId = id === origin ? null : areaOfTab(get(), id);
    return areaId && selectArea(get(), areaId).activeTabId === id && leaveNeedsConfirm(areaId) ? [areaId] : [];
  });
  const asking = targets.filter((id) => {
    if (id === origin || !holdsOpenEdit(byId[id].view)) return false;
    const areaId = areaOfTab(get(), id);
    return !(areaId && shownElsewhere.includes(areaId) && selectArea(get(), areaId).activeTabId === id);
  });

  const first = closesActive ? mayLeave(focused, true) : true;
  if (first === false) return;
  if (first === true && !asking.length && !shownElsewhere.length) {
    closeTabsNow(targets, land);
    return;
  }
  void (async () => {
    if (!(await first)) return;
    for (const areaId of shownElsewhere) {
      if (!(await mayLeave(areaId, true))) return;
    }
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
 * Closes area `areaId`: its tabs, asking about their edits as closing them
 * does (`closeTabs`); the area goes with its last tab. "Keep editing" keeps
 * it. The main area is not closed.
 */
export function closeArea(areaId: string): void {
  if (areaId === getMainArea()) return;
  const { order } = selectArea(get(), areaId);
  if (order.length) closeTabs(order);
  else dropEmptyAreas();
}

/**
 * Moves tab `id` into area `areaId` at `index` (the end of its group without
 * one) and shows it there; that area takes the focus. Not leaving: the page
 * goes along with its history, an edit included. The area it came from goes
 * if that was its last tab.
 */
export function moveTabToArea(id: string, areaId: string, index?: number): void {
  const s = get();
  const tab = s.byId[id];
  const from = areaOfTab(s, id);
  if (!tab || !from) return;
  if (from === areaId) {
    if (index !== undefined) moveTab(id, index);
    selectTab(id);
    return;
  }
  set((state) => {
    const source = selectArea(state, from);
    const order = source.order.filter((other) => other !== id);
    const activeTabId = source.activeTabId === id ? successorOf(source.order, id, new Set([id])) : source.activeTabId;
    const sourcePatch: AreaTabs = { order, activeTabId, tabless: activeTabId ? source.tabless : freshPage(ALL_ENTRIES_VIEW) };
    const target = selectArea(state, areaId);
    const range = groupRange(target.order, state.byId, !!tab.pinned);
    const at = clamp(index ?? range[1], range);
    const targetOrder = [...target.order.slice(0, at), id, ...target.order.slice(at)];
    return {
      areas: { ...state.areas, [from]: sourcePatch, [areaId]: { ...target, order: targetOrder, activeTabId: id } },
      focused: areaId,
      attention: null,
    };
  });
  dropEmptyAreas();
}

/**
 * Splits area `targetId` on `side` and moves tab `id` into the new area.
 * Nothing happens for the only tab of an area other than the main one split
 * beside itself — it would leave its area only to land beside where it was.
 * Returns the new area's id.
 */
export function splitWithTab(id: string, targetId: string, side: SplitSide): string | null {
  const s = get();
  const from = areaOfTab(s, id);
  if (!from || !canSplitWithTab(s, id, targetId)) return null;
  const areaId = splitArea(targetId, side);
  if (!areaId) return null;
  set((state) => ({ areas: { ...state.areas, [areaId]: emptyArea() } }));
  moveTabToArea(id, areaId);
  return areaId;
}

/** Splits area `targetId` on `side`; the new area opens with a fresh tab at "All entries". */
export function splitAreaWithNewTab(targetId: string, side: SplitSide): string | null {
  const areaId = splitArea(targetId, side);
  if (!areaId) return null;
  openTab(ALL_ENTRIES_VIEW, { area: areaId });
  return areaId;
}

/** Would `splitWithTab(id, targetId, …)` change anything? */
export function canSplitWithTab(s: TabsState, id: string, targetId: string): boolean {
  const from = areaOfTab(s, id);
  if (!from) return false;
  return !(from === targetId && from !== getMainArea() && selectArea(s, from).order.length === 1);
}

/**
 * "Reset layout": every tab goes into the area `into` (the main area of the
 * fresh layout), area by area in `areaIds`' order, the active one of the
 * focused area stays active.
 */
export function resetAreas(into: string, areaIds: readonly string[]): void {
  set((s) => {
    const ids = [...areaIds, ...Object.keys(s.areas).filter((areaId) => !areaIds.includes(areaId))];
    const order = pinnedFirst(ids.flatMap((areaId) => selectArea(s, areaId).order), s.byId);
    const activeTabId = selectFocusedArea(s).activeTabId ?? order[0] ?? null;
    const area: AreaTabs = { order, activeTabId, tabless: freshPage(ALL_ENTRIES_VIEW) };
    return { areas: { [into]: area }, focused: into, attention: null };
  });
}

/**
 * Replaces every tab with `saved` — a vault's tabs when it opens, one row per
 * area it names; `main` always has one. Each tabless page starts fresh at
 * "All entries"; the focus goes to the saved area, otherwise to the main area.
 */
export function restoreTabs(saved: SavedTabs, main: string = MAIN_AREA): void {
  heldPage = null;
  const byId: Record<string, Tab> = {};
  const areas: Record<string, AreaTabs> = { [main]: emptyArea() };
  for (const [areaId, area] of Object.entries(saved.areas)) {
    // A tab id is in one area only: the first to name it keeps it.
    const tabs = area.tabs.filter((tab) => !byId[tab.id]);
    for (const tab of tabs) byId[tab.id] = tab;
    const ids = tabs.map((tab) => tab.id);
    const activeTabId = area.activeTabId && ids.includes(area.activeTabId) ? area.activeTabId : null;
    // Pinned tabs stand at the front, whatever was saved.
    areas[areaId] = { order: pinnedFirst(ids, byId), activeTabId, tabless: freshPage(ALL_ENTRIES_VIEW) };
  }
  const focused = saved.focused && areas[saved.focused] ? saved.focused : main;
  set({ areas, byId, focused, attention: null, lastEntryArea: null });
  dropEmptyAreas();
}

/**
 * Closes every tab without asking: the start state, "All entries" without a
 * tab. The areas other than the main one go with their tabs.
 */
export function resetTabs(): void {
  restoreTabs({ areas: {}, focused: null }, getMainArea());
}

// The area that showed an entry when last worked in — kept for the context views.
useTabStore.subscribe((s) => {
  if (s.lastEntryArea === s.focused || selectAreaView(s, s.focused).type !== 'entry') return;
  set({ lastEntryArea: s.focused });
});
