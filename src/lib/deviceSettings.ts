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
 * theme with the custom themes, how the app starts, how dates are written,
 * reduced motion — described in `settings/catalog.ts` with the scope `device`.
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
  reduceMotion: 'reduce-motion',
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
  return normalizeDeviceSettings({
    // No language stored yet: the first start takes the system's.
    language: readMirrorKey(DEVICE_MIRROR_KEYS.language) ?? detectSystemLanguage(),
    theme: readMirrorKey(DEVICE_MIRROR_KEYS.theme),
    lightTheme: readMirrorKey(DEVICE_MIRROR_KEYS.lightTheme),
    darkTheme: readMirrorKey(DEVICE_MIRROR_KEYS.darkTheme),
    customThemes,
    reduceMotion: readMirrorKey(DEVICE_MIRROR_KEYS.reduceMotion) === 'true',
  });
}

/** The language is mirrored by `changeAppLanguage` itself. */
export function writeDeviceMirror(settings: DeviceSettings): void {
  try {
    localStorage.setItem(DEVICE_MIRROR_KEYS.theme, settings.theme);
    localStorage.setItem(DEVICE_MIRROR_KEYS.lightTheme, settings.lightTheme);
    localStorage.setItem(DEVICE_MIRROR_KEYS.darkTheme, settings.darkTheme);
    localStorage.setItem(DEVICE_MIRROR_KEYS.customThemes, JSON.stringify(settings.customThemes));
    localStorage.setItem(DEVICE_MIRROR_KEYS.reduceMotion, String(settings.reduceMotion));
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

export async function readDeviceSettings(): Promise<DeviceSettingsRead> {
  const read = await invoke<VaultFileRead>('read_device_settings');
  if (read.kind === 'missing') return { kind: 'missing' };
  if (read.kind === 'found') {
    try {
      return { kind: 'found', settings: normalizeDeviceSettings(JSON.parse(read.contents)) };
    } catch (err) {
      console.warn('[device] unreadable device.json', err);
    }
  }
  return { kind: 'corrupt' };
}

export function writeDeviceSettings(settings: DeviceSettings): Promise<void> {
  return invoke('write_device_settings', { contents: JSON.stringify(settings, null, 2) });
}
