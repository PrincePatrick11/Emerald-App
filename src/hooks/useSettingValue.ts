import { useCallback } from 'react';
import { useSettingsStore } from '../store/settingsStore';
import { useDeviceStore } from '../store/deviceStore';
import { splitSettingKey, type SettingDef } from '../lib/settings/define';
import type { SettingsGroup } from '../lib/vaultSettings';

/**
 * A setting's current value and its setter, wherever its scope keeps it: a
 * vault setting in the open vault's `settings.json` (`settingsStore`) — the
 * settings page shows no other vault's —, a device setting in `device.json`
 * (`deviceStore`). A `vaultLocal` one is kept by its section itself and has
 * no value here.
 */
export function useSettingValue(def: SettingDef): [unknown, (value: unknown) => void] {
  // `null` for a key without a group: not a vault setting.
  const parts = splitSettingKey(def.key);
  const group = parts?.group ?? '';
  const field = parts?.field;
  const value = useSettingsStore((s) => (def.scope === 'vault' && field
    ? (s.settings[group as SettingsGroup] as Record<string, unknown>)[field]
    : undefined));
  const deviceValue = useDeviceStore((s) => (def.scope === 'device'
    ? (s.settings as Record<string, unknown>)[def.key]
    : undefined));
  const set = useCallback((next: unknown) => {
    if (def.scope === 'vault' && field) {
      useSettingsStore.getState().update(group as SettingsGroup, { [field]: next });
    } else if (def.scope === 'device') {
      const { setValue } = useDeviceStore.getState();
      (setValue as (key: string, value: unknown) => void)(def.key, next);
    }
  }, [def.scope, def.key, group, field]);
  return [def.scope === 'device' ? deviceValue : value, set];
}
