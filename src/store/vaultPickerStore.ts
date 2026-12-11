import { create } from 'zustand';
import { resolveOpenEdits } from '../lib/openEdits';
import type { CockpitPageId } from '../components/layout/start/cockpitPages';
import { stopViewingVaultSettings } from './viewedSettingsStore';

/** What the start page turns to when it opens: a check for updates. */
type StartFocus = 'updates';

/**
 * Whether the start page — the cockpit: vaults, settings, design, backup —
 * was asked for while a vault is open, what it should turn to, and which of
 * its pages is open.
 *
 * Without an open vault `AppShell` shows it anyway — on a first start, after
 * the last vault was removed, or when the vault to start with could not be
 * opened. `open` is only the way in by hand: menu Emerald → "Switch vault…",
 * "About Emerald App", "Check for Updates…", and the cockpit button at the
 * bottom of the rail (with its update dot, the page opens checking; with the
 * backup's failure dot, on the backup page).
 */
interface VaultPickerStore {
  open: boolean;
  /** Taken by the part it names (`takeStartFocus`), so it acts once. */
  focus: StartFocus | null;
  /** The cockpit page open beside the overview (`start/cockpitPages.ts`); `null`: the overview. */
  page: CockpitPageId | null;
  /** Said once at the top of the list: why it came up instead of the vault. */
  notice: string | null;
  /**
   * The cockpit was opened straight from the open vault on a page (the rail's
   * button set to "Settings"): the way back — the crumb, Escape — leads to the
   * vault, not to the overview. Kept across its pages; cleared on the
   * overview and when the cockpit closes.
   */
  fromVault: boolean;
}

export const useVaultPickerStore = create<VaultPickerStore>(() => ({ open: false, focus: null, page: null, notice: null, fromVault: false }));

/**
 * Settles the open edits first, as a switch does — the start page hides every
 * page, and a vault chosen there closes them all. `false` if someone keeps
 * editing. `'updates'` turns to the check for updates, which sits in the foot
 * of every page; `'backup'` opens the backup page.
 */
export async function openVaultPicker(target?: StartFocus | 'backup'): Promise<boolean> {
  const state = useVaultPickerStore.getState();
  const focus = target === 'updates' ? target : null;
  const page = target === 'backup' ? target : state.page;
  if (state.open) {
    useVaultPickerStore.setState({ page, ...(focus && { focus }) });
    return true;
  }
  if (!(await resolveOpenEdits())) return false;
  useVaultPickerStore.setState({ open: true, notice: null, page, focus, fromVault: false });
  return true;
}

/**
 * The rail's cockpit button set to "Settings" (`cockpitButton`): the open
 * vault's settings at their first section, with the way back to the vault.
 */
export async function openVaultSettings(): Promise<boolean> {
  if (useVaultPickerStore.getState().open) return true;
  if (!(await resolveOpenEdits())) return false;
  useVaultPickerStore.setState({ open: true, notice: null, page: 'vault', focus: null, fromVault: true });
  return true;
}

/** Opens a page of the cockpit; `null` goes back to the overview, which shows the open vault's settings again. */
export function openCockpitPage(page: CockpitPageId | null): void {
  if (page === null) {
    stopViewingVaultSettings();
    useVaultPickerStore.setState({ page, fromVault: false });
    return;
  }
  useVaultPickerStore.setState({ page });
}

/** Clears the focus once its part has acted on it. */
export function takeStartFocus(): void {
  useVaultPickerStore.setState({ focus: null });
}

export function closeVaultPicker(): void {
  stopViewingVaultSettings();
  useVaultPickerStore.setState({ open: false, notice: null, focus: null, page: null, fromVault: false });
}
