import { parseSavedTabs, serializeTabs } from '../lib/tabs';
import { restoreTabs, useTabStore, type TabsState } from './tabStore';

/**
 * Every vault keeps its own tabs, with their histories: a switch brings back
 * the target vault's tabs instead of closing all of them. Kept like the vault's
 * preferences (`vaultPrefs`) on this machine, in localStorage under
 * `vault-tabs:<id>` — not in the vault folder, so they do not travel with a
 * backup.
 *
 * Writing is bundled: a change is written `SAVE_DELAY_MS` later, together with
 * whatever else changed by then. Nothing is lost on the way out — switching
 * vaults, closing the window and installing an update write at once
 * (`flushVaultTabs`), and so does the page going away.
 */

const storageKey = (vaultId: string) => `vault-tabs:${vaultId}`;

/** Long enough to bundle a burst of clicks, short enough that a crash loses next to nothing. */
const SAVE_DELAY_MS = 300;

/** The vault whose tabs are in the store — `null` while none is loaded. Then nothing is written. */
let tabsVaultId: string | null = null;
/** While `loadVaultTabs` fills the store: the filling itself writes nothing back. */
let hydrating = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

// The app-wide tabs of earlier versions: no way back to a vault, dropped once.
try {
  localStorage.removeItem('open-tabs');
  localStorage.removeItem('active-tab-id');
} catch {
  // Without storage there is nothing to drop.
}

function write(vaultId: string, s: TabsState): void {
  try {
    localStorage.setItem(storageKey(vaultId), serializeTabs(s.order.map((id) => s.byId[id]), s.activeTabId));
  } catch (e) {
    console.warn('[tabs] saving the tabs failed', e);
  }
}

function cancelPending(): void {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = null;
}

/** Writes a pending change now — before the vault changes and before the app ends. */
export function flushVaultTabs(): void {
  if (saveTimer === null) return;
  cancelPending();
  if (tabsVaultId) write(tabsVaultId, useTabStore.getState());
}

/** Loads the tabs of `vaultId` into the store — at startup and on every vault switch. */
export function loadVaultTabs(vaultId: string): void {
  flushVaultTabs();
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(storageKey(vaultId));
  } catch {
    // Without storage the vault starts without tabs.
  }
  hydrating = true;
  try {
    restoreTabs(parseSavedTabs(raw));
  } finally {
    hydrating = false;
  }
  tabsVaultId = vaultId || null;
}

/** Stops writing the open vault's tabs (pending changes are written first) — on closing it, and before another vault's load. */
export function detachVaultTabs(): void {
  flushVaultTabs();
  tabsVaultId = null;
}

/** A vault is removed: its tabs go with it. */
export function forgetVaultTabs(vaultId: string): void {
  if (tabsVaultId === vaultId) {
    cancelPending();
    tabsVaultId = null;
  }
  try {
    localStorage.removeItem(storageKey(vaultId));
  } catch {
    // Nothing to do.
  }
}

// Only what is saved counts: the tabless page is not.
useTabStore.subscribe((s, prev) => {
  if (hydrating || !tabsVaultId) return;
  if (s.order === prev.order && s.byId === prev.byId && s.activeTabId === prev.activeTabId) return;
  if (saveTimer === null) saveTimer = setTimeout(flushVaultTabs, SAVE_DELAY_MS);
});

// A reload or a window going away without the close handler (it ends the app
// after `settleBeforeExit`, which flushes): the last change still gets written.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushVaultTabs);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushVaultTabs();
  });
}
