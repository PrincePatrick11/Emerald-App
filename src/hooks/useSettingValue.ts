import { useCallback } from 'react';
import { useSettingsStore } from '../store/settingsStore';
import { useDeviceStore } from '../store/deviceStore';
import { updateShownVaultSettings, useViewedSettingsStore } from '../store/viewedSettingsStore';
import { splitSettingKey, type SettingDef } from '../lib/settings/define';
import { DEFAULT_VAULT_SETTINGS, type SettingsGroup, type VaultSettings } from '../lib/vaultSettings';

/**
 * The vault settings the settings UI shows: those of a vault the cockpit
 * shows without opening it (`viewedSettingsStore`), else the open vault's.
 */
export function useShownVaultSettings(): VaultSettings {
  const open = useSettingsStore((s) => s.settings);
  const viewedId = useViewedSettingsStore((s) => s.vaultId);
  const viewed = useViewedSettingsStore((s) => s.settings);
  // A viewed vault whose file cannot be read shows the defaults, never the open vault's values.
  return viewedId ? viewed ?? DEFAULT_VAULT_SETTINGS : open;
}

/**
 * A setting's current value and its setter, wherever its scope keeps it: a
 * vault setting in the shown vault's `settings.json` (`useShownVaultSettings`),
 * a device setting in `device.json` (`deviceStore`). A `vaultLocal` one is
 * kept by its section itself and has no value here.
 */
export function useSettingValue(def: SettingDef): [unknown, (value: unknown) => void] {
  // `null` for a key without a group: not a vault setting.
  const parts = splitSettingKey(def.key);
  const group = parts?.group ?? '';
  const field = parts?.field;
  const settings = useShownVaultSettings();
  const value = def.scope === 'vault' && field
    ? (settings[group as SettingsGroup] as Record<string, unknown>)[field]
    : undefined;
  const deviceValue = useDeviceStore((s) => (def.scope === 'device'
    ? (s.settings as Record<string, unknown>)[def.key]
    : undefined));
  const set = useCallback((next: unknown) => {
    if (def.scope === 'vault' && field) {
      updateShownVaultSettings(group as SettingsGroup, { [field]: next });
    } else if (def.scope === 'device') {
      const { setValue } = useDeviceStore.getState();
      (setValue as (key: string, value: unknown) => void)(def.key, next);
    }
  }, [def.scope, def.key, group, field]);
  return [def.scope === 'device' ? deviceValue : value, set];
}
