import { create } from 'zustand';
import { changeAppLanguage, type AppLanguage } from '../i18n';
import { applyTheme, customThemeSelection, DEFAULT_THEME_ID, type ThemeSelection } from '../themes/theme';
import { MAX_CUSTOM_THEMES, type CustomTheme } from '../themes/customTheme';
import { serialized } from '../lib/serialize';
import {
  readDeviceMirror, readDeviceSettings, writeDeviceMirror, writeDeviceSettings, type DeviceSettings,
} from '../lib/deviceSettings';

/**
 * Language and theme of this installation (`lib/deviceSettings.ts`). Applied
 * the moment they change, written to `device.json` and its mirror.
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
  setTheme: (theme: ThemeSelection) => void;
  /** Adds one theme and selects it. `false` when the list is full. */
  addCustomTheme: (theme: CustomTheme) => boolean;
  removeCustomTheme: (id: string) => void;
}

async function apply(settings: DeviceSettings): Promise<void> {
  applyTheme(settings.theme, settings.customThemes);
  writeDeviceMirror(settings);
  await changeAppLanguage(settings.language).catch((err) => {
    console.error('[device] language switch failed', err);
  });
}

function persist(settings: DeviceSettings): void {
  // Logging already happens in `serialized`.
  void serialized('device-settings', () => writeDeviceSettings(settings)).catch(() => {});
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

    setTheme: (theme) => { void commit({ ...get().settings, theme }); },

    addCustomTheme: (theme) => {
      const current = get().settings;
      if (current.customThemes.length >= MAX_CUSTOM_THEMES) return false;
      void commit({ ...current, customThemes: [...current.customThemes, theme], theme: customThemeSelection(theme.id) });
      return true;
    },

    removeCustomTheme: (id) => {
      const current = get().settings;
      const wasActive = current.theme === customThemeSelection(id);
      void commit({
        ...current,
        customThemes: current.customThemes.filter((theme) => theme.id !== id),
        theme: wasActive ? DEFAULT_THEME_ID : current.theme,
      });
    },
  };
});
