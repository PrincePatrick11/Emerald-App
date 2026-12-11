import { create } from 'zustand';
import { applyAreaFocus, applyEditorFont, applyEditorFontSize } from '../themes/theme';
import { serialized, settled } from '../lib/serialize';
import { takeVaultAppearance } from '../lib/deviceSettings';
import { useDeviceStore } from './deviceStore';
import {
  APPEARANCE_MIRROR_KEYS, DEFAULT_VAULT_SETTINGS, normalizeVaultSettings,
  readVaultSettings, writeVaultSettings,
  type AppearanceSettings, type SettingsGroup, type VaultSettings,
} from '../lib/vaultSettings';

interface SettingsState {
  /** The vault that `settings` belongs to; `null` before the first load. */
  vaultId: string | null;
  settings: VaultSettings;

  /** Reads a vault's settings and applies them. Runs at startup
   *  and on every vault switch after the gate has checked the database and
   *  before `getDb()`: its purge of the trash needs the retention period. */
  loadForVault: (vaultId: string) => Promise<void>;
  /** No vault open any more (failed switch, last vault removed):
   *  back to the defaults. Otherwise the interface would keep running with the
   *  settings of a vault that is no longer being written to. */
  clear: () => Promise<void>;
  /** Adopts a complete set of settings, e.g. from a backup, and writes them. */
  replaceSettings: (settings: VaultSettings) => Promise<void>;
  update: <G extends SettingsGroup>(group: G, patch: Partial<VaultSettings[G]>) => void;
}

/**
 * The vault's editor font and size apply immediately — and are additionally
 * stored under the old localStorage keys, which startup reads before a vault
 * is open (`main.tsx`). The interface's font and size, language and theme
 * belong to the device (`deviceStore`).
 */
async function applyAppearance(appearance: AppearanceSettings): Promise<void> {
  applyEditorFont(appearance.editorFont);
  applyEditorFontSize(appearance.editorFontSize);
  applyAreaFocus(appearance.areaFocus);
  try {
    localStorage.setItem(APPEARANCE_MIRROR_KEYS.editorFont, appearance.editorFont);
    localStorage.setItem(APPEARANCE_MIRROR_KEYS.editorFontSize, String(appearance.editorFontSize));
  } catch {
    // Without the mirror, at worst the default fonts flash on the next start.
  }
}

/**
 * What applies after reading a vault's `settings.json`. For an unreadable file
 * the defaults step in — except for the trash retention period: 30 days that
 * nobody chose must not empty a trash set to "never", neither now nor after
 * the next change has rewritten the file along with these values.
 */
export function settingsAsRead({ settings: stored, corrupt }: Awaited<ReturnType<typeof readVaultSettings>>): VaultSettings {
  const fallback = structuredClone(DEFAULT_VAULT_SETTINGS);
  return stored ?? (corrupt ? { ...fallback, trash: { ...fallback.trash, retentionDays: null } } : fallback);
}

/** A change to one group of a vault's settings, the rest kept. */
export function mergeSettingsGroup<G extends SettingsGroup>(prev: VaultSettings, group: G, patch: Partial<VaultSettings[G]>): VaultSettings {
  return { ...prev, [group]: { ...prev[group], ...patch } } as VaultSettings;
}

/** Writes a vault's `settings.json`. Write jobs run one after another, otherwise an early state overtakes a later one. */
export function persistVaultSettings(vaultId: string, settings: VaultSettings): Promise<void> {
  // Logging already happens in `serialized`.
  return serialized('settings', () => writeVaultSettings(vaultId, settings)).catch(() => {});
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  vaultId: null,
  settings: DEFAULT_VAULT_SETTINGS,

  loadForVault: async (vaultId) => {
    // After every write still queued — the settings page may just have changed this
    // vault's settings, and the file must say so first.
    await settled('settings');
    const read = await readVaultSettings(vaultId);
    const settings = settingsAsRead(read);
    set({ vaultId, settings });
    // After the update from 0.2.x: the interface font and size this vault kept.
    const taken = takeVaultAppearance(read.settings?.appearance);
    for (const [key, value] of Object.entries(taken)) {
      useDeviceStore.getState().setValue(key as keyof typeof taken, value as never);
    }
    await applyAppearance(settings.appearance);
    // A vault without a file gets the defaults written, so the file says what applies.
    if (!read.settings && !read.corrupt) await persistVaultSettings(vaultId, settings);
  },

  clear: async () => {
    const settings = structuredClone(DEFAULT_VAULT_SETTINGS);
    set({ vaultId: null, settings });
    await applyAppearance(settings.appearance);
  },

  replaceSettings: async (next) => {
    const { vaultId } = get();
    const settings = normalizeVaultSettings(next);
    set({ settings });
    await applyAppearance(settings.appearance);
    if (vaultId) await persistVaultSettings(vaultId, settings);
  },

  update: (group, patch) => {
    const { vaultId, settings: prev } = get();
    const settings = mergeSettingsGroup(prev, group, patch);
    set({ settings });
    if (group === 'appearance') void applyAppearance(settings.appearance);
    if (vaultId) void persistVaultSettings(vaultId, settings);
  },
}));
