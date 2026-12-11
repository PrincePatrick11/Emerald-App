import { create } from 'zustand';
import { settled } from '../lib/serialize';
import { readVaultSettings, type SettingsGroup, type VaultSettings } from '../lib/vaultSettings';
import { mergeSettingsGroup, persistVaultSettings, settingsAsRead, useSettingsStore } from './settingsStore';

/**
 * The settings of a vault the cockpit shows without opening it — chosen in
 * the crumb above a page, or by a vault tile's pencil. Kept apart from
 * `settingsStore` on purpose: that one is the open vault's, and the backup,
 * the trash's purge and the fonts' start mirror read it. A change made here
 * goes into this vault's `settings.json` alone and applies nothing on screen.
 *
 * `vaultId` and `settings` are set together once the file is read, so the
 * cockpit switches over in one step and never shows one vault's name over
 * another's values. `settings` stays `null` for a vault whose file cannot be
 * read (its folder missing or denied): only a section that needs no settings
 * file opens for it, and nothing is written. Empty `vaultId` (`null`): the
 * cockpit shows `settingsStore`'s vault.
 */
interface ViewedSettingsState {
  vaultId: string | null;
  settings: VaultSettings | null;
}

export const useViewedSettingsStore = create<ViewedSettingsState>(() => ({ vaultId: null, settings: null }));

/** `false` while a viewed vault's settings cannot be read (its folder missing or denied). */
export const selectSettingsReadable = (s: ViewedSettingsState): boolean => s.vaultId === null || s.settings !== null;

/** Counts the requests: a slow read must not overtake a later choice. */
let request = 0;

/**
 * Shows the settings of `vaultId` in the cockpit — or, for the vault whose
 * settings `settingsStore` holds already, those again. `false` when a later
 * choice overtook this one and it was dropped.
 */
export async function viewVaultSettings(vaultId: string): Promise<boolean> {
  const mine = ++request;
  if (vaultId === useSettingsStore.getState().vaultId) {
    useViewedSettingsStore.setState({ vaultId: null, settings: null });
    return true;
  }
  let settings: VaultSettings | null = null;
  try {
    // After every write still queued, so a change made a moment ago is read back.
    await settled('settings');
    settings = settingsAsRead(await readVaultSettings(vaultId));
  } catch (e) {
    console.warn('[cockpit] the settings of this vault cannot be read', e);
  }
  if (mine !== request) return false;
  useViewedSettingsStore.setState({ vaultId, settings });
  return true;
}

/** Back to the open vault's settings, at once — leaving a page, leaving the cockpit. */
export function stopViewingVaultSettings(): void {
  request++;
  useViewedSettingsStore.setState({ vaultId: null, settings: null });
}

/**
 * Changes a vault setting of the vault the settings UI shows: the viewed one,
 * or else the open one. A viewed vault whose file cannot be read takes nothing.
 */
export function updateShownVaultSettings<G extends SettingsGroup>(group: G, patch: Partial<VaultSettings[G]>): void {
  const { vaultId, settings: prev } = useViewedSettingsStore.getState();
  if (!vaultId) {
    useSettingsStore.getState().update(group, patch);
    return;
  }
  if (!prev) return; // unreadable: nothing is written
  const settings = mergeSettingsGroup(prev, group, patch);
  useViewedSettingsStore.setState({ settings });
  void persistVaultSettings(vaultId, settings);
}
