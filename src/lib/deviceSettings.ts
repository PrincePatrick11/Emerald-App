import { invoke } from '@tauri-apps/api/core';
import { detectSystemLanguage, LANGUAGE_STORAGE_KEY } from '../i18n';
import { DEVICE_SETTINGS } from './settings/catalog';
import type { SettingDef, SettingValue } from './settings/define';
import type { VaultFileRead } from './vaultSettings';
import { asRecord } from './helpers';
import type { DateOptions } from './formatDate';
import { resolveThemeChoice, systemPrefersDark, type ThemeSelection } from '../themes/theme';

/**
 * What belongs to this installation rather than to a vault: the language, the
 * theme with the custom themes, the icon pack, the interface's font and size, how the app
 * starts, how dates are written, reduced motion, the tab colours, the keyboard
 * shortcuts — described in `settings/catalog.ts` with the scope `device`.
 *
 * `{appDataDir}/device.json`, next to `vaults.json` and `update.json`, so it
 * is there before any vault is unlocked — the start page and the loading
 * screen already show it — and no vault or backup brings it along.
 * localStorage keeps a mirror of it for the first frame (`index.html` and
 * `main.tsx` read it before the file can be).
 */
type DeviceSettingDef = (typeof DEVICE_SETTINGS)[number];

export type DeviceSettings = { version: 1 } & {
  -readonly [D in DeviceSettingDef as D['key']]: SettingValue<D>;
};

/** The theme the settings show now — for "like the system", the light or dark one as the system is set. */
export function shownTheme(settings: DeviceSettings, prefersDark = systemPrefersDark()): ThemeSelection {
  return resolveThemeChoice(settings.theme, { light: settings.lightTheme, dark: settings.darkTheme }, prefersDark);
}

/** The device's date, time and week choices, as the date helpers take them. */
export function dateOptionsOf(settings: DeviceSettings): DateOptions {
  return { dateFormat: settings.dateFormat, timeFormat: settings.timeFormat, weekStart: settings.weekStart };
}

/**
 * The localStorage keys of the mirror — what the first frame needs. `theme-id`,
 * `theme-light`, `theme-dark` and `reduce-motion` (`'true'`) are read by hand
 * in `index.html`.
 */
const DEVICE_MIRROR_KEYS = {
  language: LANGUAGE_STORAGE_KEY,
  theme: 'theme-id',
  lightTheme: 'theme-light',
  darkTheme: 'theme-dark',
  customThemes: 'custom-themes',
  iconPack: 'icon-pack-id',
  customIconPacks: 'custom-icon-packs',
  reduceMotion: 'reduce-motion',
  // The same keys the vault's mirror used while these were vault settings: an
  // installation from before takes the last vault's font and size from them.
  uiFont: 'ui-font-id',
  uiScale: 'ui-scale',
} as const;

/** The file or the mirror, each value through its description. */
export function normalizeDeviceSettings(raw: unknown): DeviceSettings {
  const root = asRecord(raw);
  const settings: Record<string, unknown> = { version: 1 };
  for (const def of DEVICE_SETTINGS as readonly SettingDef[]) settings[def.key] = def.normalize(root[def.key], root);
  return settings as DeviceSettings;
}

function readMirrorKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Whether the mirror holds anything at all — an installation that ran before. */
export function hasDeviceMirror(): boolean {
  return Object.values(DEVICE_MIRROR_KEYS).some((key) => readMirrorKey(key) !== null);
}

/**
 * Whether a mirror existed when the app started — taken while the modules load,
 * because `main.tsx` writes the language mirror before the first render and a
 * later question would always say yes. `main.tsx` asks this.
 */
export const mirrorExistedAtBoot = hasDeviceMirror();

/**
 * The settings according to the mirror, validated like the file. A language not
 * stored yet falls back to the system's.
 */
export function readDeviceMirror(): DeviceSettings {
  let customThemes: unknown = [];
  try {
    customThemes = JSON.parse(readMirrorKey(DEVICE_MIRROR_KEYS.customThemes) ?? '[]');
  } catch {
    // A broken mirror is no theme.
  }
  let customIconPacks: unknown = [];
  try {
    customIconPacks = JSON.parse(readMirrorKey(DEVICE_MIRROR_KEYS.customIconPacks) ?? '[]');
  } catch {
    // A broken mirror is no pack.
  }
  return normalizeDeviceSettings({
    // No language stored yet: the first start takes the system's.
    language: readMirrorKey(DEVICE_MIRROR_KEYS.language) ?? detectSystemLanguage(),
    theme: readMirrorKey(DEVICE_MIRROR_KEYS.theme),
    lightTheme: readMirrorKey(DEVICE_MIRROR_KEYS.lightTheme),
    darkTheme: readMirrorKey(DEVICE_MIRROR_KEYS.darkTheme),
    customThemes,
    iconPack: readMirrorKey(DEVICE_MIRROR_KEYS.iconPack),
    customIconPacks,
    reduceMotion: readMirrorKey(DEVICE_MIRROR_KEYS.reduceMotion) === 'true',
    uiFont: readMirrorKey(DEVICE_MIRROR_KEYS.uiFont),
    uiScale: readMirrorKey(DEVICE_MIRROR_KEYS.uiScale),
  });
}

/** The language is mirrored by `changeAppLanguage` itself. */
export function writeDeviceMirror(settings: DeviceSettings): void {
  try {
    localStorage.setItem(DEVICE_MIRROR_KEYS.theme, settings.theme);
    localStorage.setItem(DEVICE_MIRROR_KEYS.lightTheme, settings.lightTheme);
    localStorage.setItem(DEVICE_MIRROR_KEYS.darkTheme, settings.darkTheme);
    localStorage.setItem(DEVICE_MIRROR_KEYS.customThemes, JSON.stringify(settings.customThemes));
    localStorage.setItem(DEVICE_MIRROR_KEYS.iconPack, settings.iconPack);
    localStorage.setItem(DEVICE_MIRROR_KEYS.customIconPacks, JSON.stringify(settings.customIconPacks));
    localStorage.setItem(DEVICE_MIRROR_KEYS.reduceMotion, String(settings.reduceMotion));
    localStorage.setItem(DEVICE_MIRROR_KEYS.uiFont, settings.uiFont);
    localStorage.setItem(DEVICE_MIRROR_KEYS.uiScale, String(settings.uiScale));
  } catch {
    // Without the mirror, at worst the default theme flashes on the next start.
  }
}

/**
 * `missing`: the first start with this version. `corrupt`: the file did not
 * read as settings — Rust has set it aside as `device.json.bad`, and the caller
 * stays on the mirror without writing anything until the user chooses.
 */
type DeviceSettingsRead =
  | { kind: 'missing' }
  | { kind: 'found'; settings: DeviceSettings }
  | { kind: 'corrupt' };

/**
 * The file's settings, a setting it does not hold yet taken from the mirror
 * rather than its default — a setting that became the device's after the
 * file was written (the interface's font and size, once each vault's) keeps
 * what the mirror last showed.
 */
function withMirrorFor(raw: unknown): DeviceSettings {
  const file = normalizeDeviceSettings(raw);
  const root = asRecord(raw);
  const mirror = readDeviceMirror();
  const missing = Object.keys(DEVICE_MIRROR_KEYS).filter((key) => !(key in root)) as (keyof typeof DEVICE_MIRROR_KEYS)[];
  takenFromVault = missing.filter((key): key is FromVaultKey => FROM_VAULT_KEYS.includes(key as FromVaultKey));
  return missing.length ? { ...file, ...Object.fromEntries(missing.map((key) => [key, mirror[key]])) } : file;
}

/** The device settings that were each vault's appearance until 0.2.x. */
const FROM_VAULT_KEYS = ['uiFont', 'uiScale'] as const;
type FromVaultKey = (typeof FROM_VAULT_KEYS)[number];
/** Of them, those `device.json` did not hold yet when it was read. */
let takenFromVault: FromVaultKey[] = [];

/**
 * The interface font and size an older vault kept for itself, for those the
 * device has not held yet — once, from the first vault opened after the
 * update. The mirror's value stands in until then, but it may be the
 * defaults: the old version reset it whenever no vault was open.
 * `{}` once taken, or when there is nothing to take.
 */
export function takeVaultAppearance(vaultAppearance: unknown): Partial<Pick<DeviceSettings, FromVaultKey>> {
  if (!takenFromVault.length) return {};
  const old = asRecord(vaultAppearance);
  const keys = takenFromVault.filter((key) => key in old);
  takenFromVault = [];
  if (!keys.length) return {};
  const normalized = normalizeDeviceSettings(Object.fromEntries(keys.map((key) => [key, old[key]])));
  return Object.fromEntries(keys.map((key) => [key, normalized[key]]));
}

export async function readDeviceSettings(): Promise<DeviceSettingsRead> {
  const read = await invoke<VaultFileRead>('read_device_settings');
  if (read.kind === 'missing') return { kind: 'missing' };
  if (read.kind === 'found') {
    try {
      return { kind: 'found', settings: withMirrorFor(JSON.parse(read.contents)) };
    } catch (err) {
      console.warn('[device] unreadable device.json', err);
    }
  }
  return { kind: 'corrupt' };
}

export function writeDeviceSettings(settings: DeviceSettings): Promise<void> {
  return invoke('write_device_settings', { contents: JSON.stringify(settings, null, 2) });
}
