import { invoke } from '@tauri-apps/api/core';
import { isTauri } from './platform';
import { FONT_OPTIONS, parseFontChoice, systemFontChoice } from '../themes/theme';

/**
 * The family names of the fonts installed on this machine, for the font
 * choices (Settings, the export menu). Asked for once per start, like the
 * Rust side reads them once: a font installed meanwhile shows after a
 * restart (`useSystemFonts` for a component). The app's own fonts are left out — under their name the page
 * draws the shipped files anyway. Empty outside Tauri and on a failure.
 */
let families: Promise<string[]> | null = null;

export function loadSystemFonts(): Promise<string[]> {
  families ??= (isTauri ? invoke<string[]>('system_font_families') : Promise.resolve([]))
    .then((names) => {
      const own = new Set(FONT_OPTIONS.map(({ label }) => label.toLowerCase()));
      // Only names a setting can keep: one `parseFontChoice` refuses would be lost on the next start.
      return names.filter((name) => !own.has(name.toLowerCase()) && parseFontChoice(systemFontChoice(name)) !== null);
    })
    .catch((err: unknown) => {
      console.warn('[fonts] installed fonts not read', err);
      return [];
    });
  return families;
}

/** Whether `family` is among the installed ones, as the WebView matches names: ignoring case. */
export function isInstalled(family: string, installed: readonly string[]): boolean {
  const wanted = family.toLowerCase();
  return installed.some((name) => name.toLowerCase() === wanted);
}
