import { create } from 'zustand';
import { resolveOpenEdits } from '../lib/openEdits';
import type { SettingsPageId } from '../components/layout/start/settingsPages';

const VAULTS_PAGE = 'vaults';

/** What the start page turns to when it opens: a check for updates. */
type StartFocus = 'updates';

/**
 * Whether the start page — the settings page: one page of the app's and the open
 * vault's settings, and the choice of vault — was asked for while a vault is
 * open, what it should turn to, and which of its pages is open.
 *
 * Without an open vault `AppShell` shows it anyway — on a first start, after
 * the last vault was removed, or when the vault to start with could not be
 * opened. `open` is only the way in by hand: menu Emerald → "Switch vault…",
 * "About Emerald App", "Check for Updates…", and the Settings button at the
 * bottom of the rail (with its update dot, the page opens checking; with the
 * backup's failure dot, on the open vault's Backup section when that vault
 * failed, else on the Backup plan).
 */
interface VaultPickerStore {
  open: boolean;
  /** Taken by the part it names (`takeStartFocus`), so it acts once. */
  focus: StartFocus | null;
  /** The open page of Settings (`start/settingsPages.ts`); "Vaults" unless asked otherwise. */
  page: SettingsPageId;
  /** Said once above the vaults: why the settings page came up instead of the vault. */
  notice: string | null;
  /**
   * The open page must not be left: a recovery key not yet stored, a
   * re-encryption or an update install under way. Held here, not in the
   * picker, so the menu's ways in (About, Switch vault, Check for Updates)
   * cannot turn the page away either.
   */
  blocked: boolean;
}

export const useVaultPickerStore = create<VaultPickerStore>(() => ({
  open: false, focus: null, page: VAULTS_PAGE, notice: null, blocked: false,
}));

/**
 * Settles the open edits first, as a switch does — the start page hides every
 * page, and a vault chosen there closes them all. `false` if someone keeps
 * editing. `'updates'` turns to the check for updates on the Updates page; `'backup'` opens the vault's backup page, `'backupPlan'` the
 * backup plan with every vault's failure.
 */
export async function openVaultPicker(target?: StartFocus | 'backup' | 'backupPlan'): Promise<boolean> {
  const focus = target === 'updates' ? target : null;
  const page: SettingsPageId = target === 'updates' ? 'updates' : target === 'backup' || target === 'backupPlan' ? target : VAULTS_PAGE;
  const state = useVaultPickerStore.getState();
  if (state.open) {
    // Already up: a way in without a target leaves the page as it is, and a
    // page that must not be left stays.
    if (target && !state.blocked) useVaultPickerStore.setState({ page, ...(focus && { focus }) });
    return true;
  }
  if (!(await resolveOpenEdits())) return false;
  useVaultPickerStore.setState({ open: true, notice: null, page, focus });
  return true;
}

/** The rail's Settings button: the settings page, opened on General. */
export async function openSettings(): Promise<boolean> {
  if (useVaultPickerStore.getState().open) return true;
  if (!(await resolveOpenEdits())) return false;
  useVaultPickerStore.setState({ open: true, notice: null, page: 'general', focus: null });
  return true;
}

/** Opens a page of Settings. */
export function openSettingsPage(page: SettingsPageId): void {
  const state = useVaultPickerStore.getState();
  if (state.blocked && page !== state.page) return;
  useVaultPickerStore.setState({ page });
}

/** Holds the open page (`blocked`) or lets it go. */
export function setSettingsBlocked(blocked: boolean): void {
  useVaultPickerStore.setState({ blocked });
}

/** Clears the focus once its part has acted on it. */
export function takeStartFocus(): void {
  useVaultPickerStore.setState({ focus: null });
}

export function closeVaultPicker(): void {
  useVaultPickerStore.setState({ open: false, notice: null, focus: null, page: VAULTS_PAGE, blocked: false });
}
