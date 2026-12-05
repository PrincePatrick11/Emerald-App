import { isRecord } from '../lib/helpers';
import { parseSavedLayout, tabAreaIds, type Layout } from '../lib/areaLayout';
import { parseSavedTabs, serializeTabs, type SavedTabs } from '../lib/tabs';
import { restoreTabs, useTabStore, type TabsState } from './tabStore';
import { restoreLayout, useLayoutStore } from './layoutStore';

/**
 * Every vault keeps its own workspace — the layout of the window (the areas,
 * their widths, which are open, the rail, the properties windows) and the tabs
 * of each area with their histories: a switch brings back the target vault's
 * workspace instead of closing it. Kept like the vault's preferences
 * (`vaultPrefs`) on this machine, in localStorage under `vault-workspace:<id>`
 * — not in the vault folder, so it does not travel with a backup.
 *
 * Writing is bundled: a change is written `SAVE_DELAY_MS` later, together with
 * whatever else changed by then. Nothing is lost on the way out — switching
 * vaults, closing the window and installing an update write at once
 * (`flushVaultWorkspace`), and so does the page going away.
 */

const storageKey = (vaultId: string) => `vault-workspace:${vaultId}`;

/** Version of the saved shape: anything else is dropped instead of half read. */
const SAVED_VERSION = 2;

/** Long enough to bundle a burst of clicks, short enough that a crash loses next to nothing. */
const SAVE_DELAY_MS = 300;

/** The vault whose workspace is in the stores — `null` while none is loaded. Then nothing is written. */
let workspaceVaultId: string | null = null;
/** While `loadVaultWorkspace` fills the stores: the filling itself writes nothing back. */
let hydrating = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

// What earlier versions kept: the tabs alone per vault, the widths and open
// sidebars for the whole app. No way into the workspace — dropped once.
try {
  const stale = ['open-tabs', 'active-tab-id', 'entry-list-width', 'sidebar-right-width', 'rail-open', 'left-list-open', 'right-sidebar-open'];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith('vault-tabs:')) stale.push(key);
  }
  for (const key of stale) localStorage.removeItem(key);
} catch {
  // Without storage there is nothing to drop.
}

/** The tabs as the store holds them, in the saved shape. */
function savedTabsOf(s: TabsState): SavedTabs {
  const areas: SavedTabs['areas'] = {};
  for (const [areaId, area] of Object.entries(s.areas)) {
    areas[areaId] = { tabs: area.order.map((id) => s.byId[id]), activeTabId: area.activeTabId };
  }
  return { areas, focused: s.focused };
}

/**
 * `layout` with only the stacks a saved tab leads to, on its page or through
 * Back/Forward: a closed stack tab leaves nothing behind.
 */
function withUsedStacks(layout: Layout, tabs: SavedTabs): Layout {
  const used = new Set<string>();
  for (const area of Object.values(tabs.areas)) {
    for (const tab of area.tabs) {
      for (const view of [tab.view, ...tab.history.views]) if (view.type === 'stack' && view.id) used.add(view.id);
    }
  }
  const ids = Object.keys(layout.stacks);
  if (ids.every((id) => used.has(id))) return layout;
  return { ...layout, stacks: Object.fromEntries(ids.filter((id) => used.has(id)).map((id) => [id, layout.stacks[id]])) };
}

export function serializeWorkspace(layout: Layout, tabs: SavedTabs): string {
  return JSON.stringify({ v: SAVED_VERSION, layout: withUsedStacks(layout, tabs), tabs: serializeTabs(tabs) });
}

/** A saved workspace, checked rather than trusted: an unreadable layout is the default, unreadable tabs are none. */
export function parseSavedWorkspace(raw: string | null): { layout: Layout; tabs: SavedTabs } {
  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    // Unreadable: as if nothing was saved.
  }
  const current = isRecord(parsed) && parsed.v === SAVED_VERSION ? parsed : {};
  const layout = parseSavedLayout(current.layout);
  return { layout, tabs: parseSavedTabs(current.tabs, tabAreaIds(layout.root)) };
}

function write(vaultId: string): void {
  try {
    localStorage.setItem(storageKey(vaultId), serializeWorkspace(useLayoutStore.getState().layout, savedTabsOf(useTabStore.getState())));
  } catch (e) {
    console.warn('[workspace] saving the layout and tabs failed', e);
  }
}

function cancelPending(): void {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = null;
}

/** Writes a pending change now — before the vault changes and before the app ends. */
export function flushVaultWorkspace(): void {
  if (saveTimer === null) return;
  cancelPending();
  if (workspaceVaultId) write(workspaceVaultId);
}

/** Loads the workspace of `vaultId` into the stores — at startup and on every vault switch. */
export function loadVaultWorkspace(vaultId: string): void {
  flushVaultWorkspace();
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(storageKey(vaultId));
  } catch {
    // Without storage the vault starts with the default layout and no tabs.
  }
  const { layout, tabs } = parseSavedWorkspace(raw);
  hydrating = true;
  try {
    restoreLayout(layout);
    restoreTabs(tabs, layout.main);
  } finally {
    hydrating = false;
  }
  workspaceVaultId = vaultId || null;
}

/** Stops writing the open vault's workspace (pending changes are written first) — on closing it, and before another vault's load. */
export function detachVaultWorkspace(): void {
  flushVaultWorkspace();
  workspaceVaultId = null;
}

/** A vault is removed: its workspace goes with it. */
export function forgetVaultWorkspace(vaultId: string): void {
  if (workspaceVaultId === vaultId) {
    cancelPending();
    workspaceVaultId = null;
  }
  try {
    localStorage.removeItem(storageKey(vaultId));
  } catch {
    // Nothing to do.
  }
}

function changed(): void {
  if (hydrating || !workspaceVaultId) return;
  if (saveTimer === null) saveTimer = setTimeout(flushVaultWorkspace, SAVE_DELAY_MS);
}

// Only what is saved counts: the tabless pages and the pointing are not.
useTabStore.subscribe((s, prev) => {
  if (s.byId === prev.byId && s.focused === prev.focused && s.areas === prev.areas) return;
  if (s.byId === prev.byId && s.focused === prev.focused && sameSavedAreas(s, prev)) return;
  changed();
});
useLayoutStore.subscribe((s, prev) => {
  if (s.layout !== prev.layout) changed();
});

/** Whether the areas differ only in their tabless pages. */
function sameSavedAreas(s: TabsState, prev: TabsState): boolean {
  const ids = Object.keys(s.areas);
  if (ids.length !== Object.keys(prev.areas).length) return false;
  return ids.every((id) => {
    const a = s.areas[id];
    const b = prev.areas[id];
    return !!b && a.order === b.order && a.activeTabId === b.activeTabId;
  });
}

// A reload or a window going away without the close handler (it ends the app
// after `settleBeforeExit`, which flushes): the last change still gets written.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushVaultWorkspace);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushVaultWorkspace();
  });
}
