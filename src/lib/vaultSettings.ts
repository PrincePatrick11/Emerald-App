import { invoke } from '@tauri-apps/api/core';
import { isRecord, asRecord } from './helpers';
import { VAULT_SETTINGS, VAULT_SETTING_GROUPS, type SettingsGroup } from './settings/catalog';
import { splitSettingKey, type SettingDef, type SettingValue } from './settings/define';

export type { AreaFocus, SettingsGroup } from './settings/catalog';

/**
 * A vault's settings, as `settings.json` in its folder — derived from the
 * descriptions in `settings/catalog.ts`, which is where a setting is added.
 * Each group is a unit that a backup import can adopt on its own when merging.
 *
 * Language, theme, interface font and interface size are not here: they belong to the installation
 * (`deviceSettings.ts`). Neither is the automatic backup, which belongs to the
 * installation too (`lib/autoBackup.ts`).
 */
type VaultSettingDef = (typeof VAULT_SETTINGS)[number];

type GroupFields<G extends string> = {
  -readonly [D in VaultSettingDef as D['key'] extends `${G}.${infer F}` ? F : never]: SettingValue<D>;
};

export type VaultSettings = {
  /** Not read, like `version` in `vaults.json`: only a shape that needs a
   *  conversion increments it. A higher number from a newer build stays —
   *  otherwise that build would get its own file back as an older one,
   *  although its unknown keys are still in it. */
  version: number;
} & { [G in SettingsGroup]: GroupFields<G> };

/** A description whose key names no group is a type error here. */
type KeyGroup<K> = K extends `${infer G}.${string}` ? G : never;
const _everyKeyHasAGroup: KeyGroup<VaultSettingDef['key']> extends SettingsGroup ? true : never = true;
void _everyKeyHasAGroup;

export type AppearanceSettings = VaultSettings['appearance'];
export type EditorSettings = VaultSettings['editor'];

export const SETTINGS_GROUPS: SettingsGroup[] = VAULT_SETTING_GROUPS.map((g) => g.id);

/** The vault settings by group: each description with the field it fills. */
const FIELDS_BY_GROUP = new Map<SettingsGroup, { field: string; def: SettingDef }[]>(
  SETTINGS_GROUPS.map((group) => [group, []]),
);
for (const def of VAULT_SETTINGS as readonly SettingDef[]) {
  const { group, field } = splitSettingKey(def.key)!;
  FIELDS_BY_GROUP.get(group as SettingsGroup)!.push({ field, def });
}

function buildSettings(valueOf: (def: SettingDef, field: string, group: SettingsGroup) => unknown): VaultSettings {
  const settings: Record<string, unknown> = { version: 1 };
  for (const [group, fields] of FIELDS_BY_GROUP) {
    settings[group] = Object.fromEntries(fields.map(({ field, def }) => [field, valueOf(def, field, group)]));
  }
  return settings as VaultSettings;
}

export const DEFAULT_VAULT_SETTINGS: VaultSettings = buildSettings((def) => def.default);

/**
 * Turns arbitrary JSON into valid settings: every field through its
 * description's `normalize`, so an invalid value becomes the default. Keys
 * that this build does not know stay — a newer version that opened the vault
 * earlier should find its settings again after a detour into an older one.
 */
export function normalizeVaultSettings(raw: unknown): VaultSettings {
  const root = asRecord(raw);
  const version = typeof root.version === 'number' && Number.isInteger(root.version) && root.version > 1
    ? root.version
    : 1;
  const known = buildSettings((def, field, group) => {
    const values = asRecord(root[group]);
    return def.normalize(values[field], values);
  });
  const settings: Record<string, unknown> = { ...root, version };
  for (const group of SETTINGS_GROUPS) {
    settings[group] = { ...asRecord(root[group]), ...(known[group] as Record<string, unknown>) };
  }
  return settings as VaultSettings;
}

/**
 * The settings from a backup — `null` if it brings none.
 *
 * Unlike when reading one's own `settings.json`, unknown keys are dropped
 * here: a foreign file could bloat them arbitrarily, and the
 * ballast would land via the store in every later write (and fail
 * there at the size limit) and in the next export.
 */
export function importableSettings(raw: unknown): VaultSettings | null {
  if (!isRecord(raw)) return null;
  const normalized = normalizeVaultSettings(raw);
  return { ...buildSettings((_def, field, group) => (normalized[group] as Record<string, unknown>)[field]), version: normalized.version };
}

/**
 * `current` with the chosen groups from `incoming` — for merging a backup.
 * Only what the backup's file (`raw`) actually holds comes in: a group or a
 * setting newer than the backup would arrive as its default and overwrite
 * what is set, so it is left alone.
 */
export function withSettingsGroups(current: VaultSettings, incoming: VaultSettings, groups: readonly SettingsGroup[], raw: unknown): VaultSettings {
  const next: Record<string, unknown> = { ...current };
  const file = asRecord(raw);
  for (const group of groups) {
    const fileGroup = file[group];
    if (!isRecord(fileGroup)) continue;
    const from = incoming[group] as Record<string, unknown>;
    const brought = Object.fromEntries(Object.keys(from).filter((field) => field in fileGroup).map((field) => [field, from[field]]));
    next[group] = { ...(current[group] as Record<string, unknown>), ...brought };
  }
  return next as unknown as VaultSettings;
}

/** Mirrors `VaultFileRead` in `src-tauri/src/vault.rs` — the answer of `read_vault_settings` and `read_vault_drafts`. */
export type VaultFileRead = { kind: 'missing' } | { kind: 'found'; contents: string } | { kind: 'unreadable' };

/**
 * `settings: null` if the vault has no usable file. `corrupt` means:
 * something is there, just nothing readable — it is not overwritten before the
 * user changes something themselves. It never locks the vault.
 */
export async function readVaultSettings(vaultId: string): Promise<{ settings: VaultSettings | null; corrupt: boolean }> {
  const read = await invoke<VaultFileRead>('read_vault_settings', { vaultId });
  if (read.kind === 'missing') return { settings: null, corrupt: false };
  if (read.kind === 'found') {
    try {
      return { settings: normalizeVaultSettings(JSON.parse(read.contents)), corrupt: false };
    } catch (err) {
      console.warn('[settings] unreadable settings.json, using defaults', err);
    }
  } else {
    console.warn('[settings] settings.json is not a readable file, using defaults');
  }
  return { settings: null, corrupt: true };
}

export function writeVaultSettings(vaultId: string, settings: VaultSettings): Promise<void> {
  return invoke('write_vault_settings', { vaultId, contents: JSON.stringify(settings, null, 2) });
}

// ── Boot mirror ──────────────────────────────────────────────────────────────

/**
 * The most recently opened vault's editor font and size in localStorage:
 * `main.tsx` starts with them before a vault is loaded. The interface's font
 * and size, language and theme belong to the device and have a mirror of
 * their own (`DEVICE_MIRROR_KEYS` in `deviceSettings.ts`).
 */
export const APPEARANCE_MIRROR_KEYS = {
  editorFont: 'editor-font-id',
  editorFontSize: 'editor-font-size',
} as const;

/** The appearance according to the boot mirror, validated like a file. */
export function readAppearanceMirror(): AppearanceSettings {
  const read = (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  return normalizeVaultSettings({
    appearance: Object.fromEntries(Object.entries(APPEARANCE_MIRROR_KEYS).map(([field, key]) => [field, read(key)])),
  }).appearance;
}
