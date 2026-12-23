import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { changeAppLanguage, type AppLanguage } from '../i18n';
import {
  applyReduceMotion, applyTheme, applyUIFont, applyUIScale, customThemeSelection, systemPrefersDark, watchSystemDark, DEFAULT_LIGHT_THEME_ID, DEFAULT_THEME_ID, SYSTEM_THEME, themeBase,
  type ThemeChoice, type ThemeSelection,
} from '../themes/theme';
import { setDateOptions } from '../lib/formatDate';
import { MAX_CUSTOM_THEMES, type CustomTheme } from '../themes/customTheme';
import {
  DEFAULT_ICON_PACK_ID, MAX_CUSTOM_ICON_PACKS, customIconPackSelection, resolveIconPack,
  type CustomIconPack, type IconPackSelection,
} from '../lib/iconPacks';
import { setActiveIconPack } from '../lib/iconPackState';
import { serialized } from '../lib/serialize';
import {
  dateOptionsOf, readDeviceMirror, readDeviceSettings, shownTheme, writeDeviceMirror, writeDeviceSettings,
  type DeviceSettings,
} from '../lib/deviceSettings';

/**
 * The settings of this installation (`lib/deviceSettings.ts`): language,
 * theme, icon pack, the interface's font and size, start, dates, motion, tab colours,
 * keyboard shortcuts. Applied the moment they change, written to
 * `device.json` and its mirror.
 */
interface DeviceStore {
  settings: DeviceSettings;
  loaded: boolean;
  /**
   * `device.json` did not read (Rust set it aside): the mirror stands in, and
   * nothing is written until the user chooses something.
   */
  corrupt: boolean;
  load: () => Promise<void>;
  /** One value by its key in the catalog — what a generic settings row sets. */
  setValue: <K extends Exclude<keyof DeviceSettings, 'version'>>(key: K, value: DeviceSettings[K]) => void;
  setLanguage: (language: AppLanguage) => void;
  /** A theme — remembered as the light or dark one "like the system" shows — or "like the system" itself. */
  setTheme: (theme: ThemeChoice) => void;
  /** Adds one theme and selects it. `false` when the list is full. */
  addCustomTheme: (theme: CustomTheme) => boolean;
  removeCustomTheme: (id: string) => void;
  setIconPack: (pack: IconPackSelection) => void;
  /** Adds one icon pack and selects it. `false` when the list is full. */
  addCustomIconPack: (pack: CustomIconPack) => boolean;
  removeCustomIconPack: (id: string) => void;
}

async function apply(settings: DeviceSettings): Promise<void> {
  applyTheme(shownTheme(settings), settings.customThemes);
  setActiveIconPack(resolveIconPack(settings.iconPack, settings.customIconPacks));
  applyReduceMotion(settings.reduceMotion);
  applyUIFont(settings.uiFont);
  applyUIScale(settings.uiScale);
  setDateOptions(dateOptionsOf(settings));
  writeDeviceMirror(settings);
  await changeAppLanguage(settings.language).catch((err) => {
    console.error('[device] language switch failed', err);
  });
}

function persist(settings: DeviceSettings): void {
  // Logging already happens in `serialized`.
  void serialized('device-settings', () => writeDeviceSettings(settings)).catch(() => {});
}

/** `settings` with `theme` chosen; a theme is also remembered as the light or dark one "like the system" shows. */
function withTheme(settings: DeviceSettings, theme: ThemeChoice): DeviceSettings {
  if (theme === SYSTEM_THEME) return { ...settings, theme };
  const base = themeBase(theme, settings.customThemes);
  return { ...settings, theme, ...(base === 'light' ? { lightTheme: theme } : { darkTheme: theme }) };
}

export const useDeviceStore = create<DeviceStore>((set, get) => {
  /** A choice made here — it is also what ends a corrupt file's read-only state. */
  const commit = (next: DeviceSettings): Promise<void> => {
    set({ settings: next, corrupt: false });
    persist(next);
    return apply(next);
  };

  async function loadFile(): Promise<void> {
    let read: Awaited<ReturnType<typeof readDeviceSettings>>;
    try {
      read = await readDeviceSettings();
    } catch (err) {
      console.error('[device] reading device.json failed', err);
      set({ loaded: true, corrupt: true });
      return;
    }
    if (read.kind === 'found') {
      set({ settings: read.settings, loaded: true });
      await apply(read.settings);
      return;
    }
    // Unreadable: keep what the mirror says, and keep it there — writing
    // the defaults now would cost the theme and the custom themes.
    if (read.kind === 'corrupt') {
      set({ settings: readDeviceMirror(), loaded: true, corrupt: true });
      return;
    }
    // First start: what `main.tsx` applied from the mirror — on a new
    // installation the system's language and the default theme.
    const initial = readDeviceMirror();
    set({ settings: initial, loaded: true });
    persist(initial);
  }

  let loading: Promise<void> | null = null;

  return {
    // The mirror until the file is read: what `main.tsx` already applied.
    settings: readDeviceMirror(),
    loaded: false,
    corrupt: false,

    // Once per run: StrictMode starts the boot effect twice, and a second read
    // after Rust set an unreadable file aside would find it missing and take
    // that for a first start.
    load: () => (loading ??= loadFile()),

    setValue: (key, value) => { void commit({ ...get().settings, [key]: value }); },

    setLanguage: (language) => { void commit({ ...get().settings, language }); },

    setTheme: (theme) => { void commit(withTheme(get().settings, theme)); },

    addCustomTheme: (theme) => {
      const current = get().settings;
      if (current.customThemes.length >= MAX_CUSTOM_THEMES) return false;
      const customThemes = [...current.customThemes, theme];
      void commit(withTheme({ ...current, customThemes }, customThemeSelection(theme.id)));
      return true;
    },

    removeCustomTheme: (id) => {
      const current = get().settings;
      const removed = customThemeSelection(id);
      void commit({
        ...current,
        customThemes: current.customThemes.filter((theme) => theme.id !== id),
        theme: current.theme === removed ? DEFAULT_THEME_ID : current.theme,
        lightTheme: current.lightTheme === removed ? DEFAULT_LIGHT_THEME_ID : current.lightTheme,
        darkTheme: current.darkTheme === removed ? DEFAULT_THEME_ID : current.darkTheme,
      });
    },

    setIconPack: (iconPack) => { void commit({ ...get().settings, iconPack }); },

    addCustomIconPack: (pack) => {
      const current = get().settings;
      if (current.customIconPacks.length >= MAX_CUSTOM_ICON_PACKS) return false;
      void commit({ ...current, customIconPacks: [...current.customIconPacks, pack], iconPack: customIconPackSelection(pack.id) });
      return true;
    },

    removeCustomIconPack: (id) => {
      const current = get().settings;
      void commit({
        ...current,
        customIconPacks: current.customIconPacks.filter((pack) => pack.id !== id),
        iconPack: current.iconPack === customIconPackSelection(id) ? DEFAULT_ICON_PACK_ID : current.iconPack,
      });
    },
  };
});

// "Like the system" follows the operating system while the app runs.
watchSystemDark(() => {
  const { settings } = useDeviceStore.getState();
  if (settings.theme === SYSTEM_THEME) applyTheme(shownTheme(settings), settings.customThemes);
});

/**
 * The theme shown now — for "like the system" the light or dark one
 * remembered, kept current while the operating system switches.
 */
export function useShownTheme(): ThemeSelection {
  const prefersDark = useSyncExternalStore(watchSystemDark, systemPrefersDark);
  return shownTheme(useDeviceStore((s) => s.settings), prefersDark);
}

/** Whether the theme shown now is a light or a dark one. */
export function useThemeBase(): 'dark' | 'light' {
  const shown = useShownTheme();
  return themeBase(shown, useDeviceStore((s) => s.settings.customThemes));
}
