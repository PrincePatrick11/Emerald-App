import { getCurrentWebview } from '@tauri-apps/api/webview';
import type { AreaFocus } from '../lib/vaultSettings';
import { isTauri } from '../lib/platform';
import { cssString } from '../lib/helpers';
import { customThemeTokens, type CustomTheme } from './customTheme';
import { syncDockIcon } from './dockIcon';

export type ThemeId = 'emerald-noctis' | 'emerald-parchment';
/** A built-in theme, or an imported one of this vault. */
export type ThemeSelection = ThemeId | `custom:${string}`;
export type FontId = 'inter' | 'source-sans-3' | 'nunito' | 'ibm-plex-sans' | 'alegreya' | 'cormorant-garamond' | 'lora' | 'merriweather';

export const DEFAULT_THEME_ID: ThemeId = 'emerald-noctis';

/** The light theme "like the system" starts with until a light one is chosen. */
export const DEFAULT_LIGHT_THEME_ID: ThemeId = 'emerald-parchment';

/** A new theme additionally needs a branch in the boot script in
 *  `index.html` — it runs before the bundle and cannot call
 *  `normalizeThemeId()`. Without the branch, the new theme starts with the
 *  colours of Noctis's loading screen. */
export const THEME_OPTIONS: Array<{ id: ThemeId; label: string; base: 'dark' | 'light' }> = [
  { id: 'emerald-noctis', label: 'Emerald Noctis', base: 'dark' },
  { id: 'emerald-parchment', label: 'Emerald Parchment', base: 'light' },
];

/** "Like the system": light or dark as the operating system is set, live. */
export const SYSTEM_THEME = 'system';
/** What the design is set to: a theme, or the system's light or dark. */
export type ThemeChoice = ThemeSelection | typeof SYSTEM_THEME;

/** Whether a theme is light or dark — a custom theme says so in its file. */
export function themeBase(selection: ThemeSelection, customThemes: CustomTheme[]): 'dark' | 'light' {
  const custom = customThemes.find((theme) => customThemeSelection(theme.id) === selection);
  if (custom) return custom.base;
  return THEME_OPTIONS.find((option) => option.id === selection)?.base ?? 'dark';
}

const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)';
const canAskSystem = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

/** The operating system's wish, as the WebView reports it. */
export function systemPrefersDark(): boolean {
  return canAskSystem() ? window.matchMedia(DARK_SCHEME_QUERY).matches : true;
}

/** Calls `onChange` whenever the system switches between light and dark; returns the unsubscribe. */
export function watchSystemDark(onChange: () => void): () => void {
  if (!canAskSystem()) return () => {};
  const query = window.matchMedia(DARK_SCHEME_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** The theme a choice shows now: itself, or for "like the system" the light or the dark one remembered. */
export function resolveThemeChoice(
  choice: ThemeChoice,
  remembered: { light: ThemeSelection; dark: ThemeSelection },
  prefersDark: boolean,
): ThemeSelection {
  if (choice !== SYSTEM_THEME) return choice;
  return prefersDark ? remembered.dark : remembered.light;
}

/** A stored choice: "like the system" or a theme as `normalizeThemeSelection` checks it. */
export function normalizeThemeChoice(raw: string | null, customThemes: CustomTheme[]): ThemeChoice {
  return raw === SYSTEM_THEME ? SYSTEM_THEME : normalizeThemeSelection(raw, customThemes);
}

/** The light or dark theme "like the system" shows: one of that base, else the built-in one. */
export function normalizeBaseTheme(raw: string | null, customThemes: CustomTheme[], base: 'dark' | 'light'): ThemeSelection {
  const fallback = base === 'light' ? DEFAULT_LIGHT_THEME_ID : DEFAULT_THEME_ID;
  if (!raw || raw === SYSTEM_THEME) return fallback;
  const selection = normalizeThemeSelection(raw, customThemes);
  return themeBase(selection, customThemes) === base ? selection : fallback;
}

export const DEFAULT_UI_FONT_ID: FontId = 'inter';
export const DEFAULT_EDITOR_FONT_ID: FontId = 'lora';

/** The fonts that ship with the app (`src/fonts.css`); `serif` picks the
 *  fallbacks a system without the font steps down to. */
export const FONT_OPTIONS: Array<{ id: FontId; label: string; serif: boolean }> = [
  { id: 'inter', label: 'Inter', serif: false },
  { id: 'source-sans-3', label: 'Source Sans 3', serif: false },
  { id: 'nunito', label: 'Nunito', serif: false },
  { id: 'ibm-plex-sans', label: 'IBM Plex Sans', serif: false },
  { id: 'alegreya', label: 'Alegreya', serif: true },
  { id: 'cormorant-garamond', label: 'Cormorant Garamond', serif: true },
  { id: 'lora', label: 'Lora', serif: true },
  { id: 'merriweather', label: 'Merriweather', serif: true },
];

/** A font installed on the machine, stored by its family name. */
export type SystemFontChoice = `system:${string}`;
/** A font setting: one of the app's fonts, or one installed on the machine. */
export type FontChoice = FontId | SystemFontChoice;

const SYSTEM_PREFIX = 'system:';
/** Longer than any real family name; keeps a damaged setting out of the CSS. */
const MAX_FAMILY_LENGTH = 200;

export function systemFontChoice(family: string): SystemFontChoice {
  return `${SYSTEM_PREFIX}${family}`;
}

/** The family name of an installed-font choice, `null` for one of the app's fonts. */
export function systemFontFamily(choice: FontChoice): string | null {
  return choice.startsWith(SYSTEM_PREFIX) ? choice.slice(SYSTEM_PREFIX.length) : null;
}

/**
 * The fonts for scripts the selectable fonts lack, shipped with the app
 * (`SCRIPT_FONTS` in `scripts/make-fonts-css.mjs`), each holding only its
 * script: named after the chosen font, they draw only what it cannot — the
 * rune signs of the bindrune block.
 */
export const SCRIPT_FALLBACK_FONTS: readonly string[] = ['Noto Sans Runic'];
export const SCRIPT_FALLBACK = SCRIPT_FALLBACK_FONTS.map((family) => cssString(family)).join(', ');

/** The fallbacks after the chosen font: the editor's (serif) or the interface's (sans). */
export type FontFallback = 'serif' | 'sans';
const FALLBACKS: Record<FontFallback, string> = {
  serif: `${SCRIPT_FALLBACK}, Georgia, serif`,
  sans: `${SCRIPT_FALLBACK}, "Segoe UI", system-ui, sans-serif`,
};

/**
 * The CSS `font-family` of a choice, with fallbacks for a system that lacks
 * it. An app font brings its own (serif or sans); an installed font, whose
 * kind is unknown, the `fallback` of the place it is used in — so a font
 * missing on this machine leaves the editor serif and the interface sans.
 */
export function fontStack(choice: FontChoice, fallback: FontFallback): string {
  const family = systemFontFamily(choice);
  if (family !== null) return `${cssString(family)}, ${FALLBACKS[fallback]}`;
  const font = FONT_OPTIONS.find(({ id }) => id === choice);
  if (!font) return FALLBACKS[fallback];
  return `${cssString(font.label)}, ${FALLBACKS[font.serif ? 'serif' : 'sans']}`;
}

/** Size of the interface in percent, as the WebView's zoom. A root
 *  `font-size` was not enough: columns and bars with a fixed px width did not
 *  grow with it, and the larger text broke out of them. */
export const UI_SCALE_OPTIONS = [90, 100, 110, 120] as const;
export type UIScale = (typeof UI_SCALE_OPTIONS)[number];
export const DEFAULT_UI_SCALE: UIScale = 100;

/** Text size in the editor and in field values, in px — independent of the
 *  interface. 17 was the fixed value before. */
export const EDITOR_FONT_SIZE_OPTIONS = [14, 15, 16, 17, 18, 20, 22] as const;
export type EditorFontSize = (typeof EDITOR_FONT_SIZE_OPTIONS)[number];
export const DEFAULT_EDITOR_FONT_SIZE: EditorFontSize = 17;

const VALID_THEME_IDS = new Set<ThemeId>(THEME_OPTIONS.map(({ id }) => id));
const VALID_FONT_IDS = new Set<FontId>(FONT_OPTIONS.map(({ id }) => id));

function normalizeThemeId(raw: string | null): ThemeId {
  if (raw && VALID_THEME_IDS.has(raw as ThemeId)) return raw as ThemeId;
  if (raw === 'light') return 'emerald-parchment';
  return DEFAULT_THEME_ID;
}

export function customThemeSelection(id: string): ThemeSelection {
  return `custom:${id}`;
}

/** A selection pointing at a theme that no longer exists falls back to the default. */
export function normalizeThemeSelection(raw: string | null, customThemes: CustomTheme[]): ThemeSelection {
  if (raw?.startsWith('custom:')) {
    return customThemes.some((theme) => customThemeSelection(theme.id) === raw)
      ? (raw as ThemeSelection)
      : DEFAULT_THEME_ID;
  }
  return normalizeThemeId(raw);
}

let appliedCustomTokens: string[] = [];

/** A custom theme's values go through `style.setProperty`: a `<style>` element would
 *  collide with the release build's CSP nonce (see `public/splash.css`). */
export function applyTheme(selection: ThemeSelection, customThemes: CustomTheme[] = []) {
  const html = document.documentElement;
  for (const name of appliedCustomTokens) html.style.removeProperty(`--${name}`);
  appliedCustomTokens = [];
  html.style.removeProperty('color-scheme');

  const custom = customThemes.find((theme) => customThemeSelection(theme.id) === selection);
  syncDockIcon(custom ?? null);
  if (!custom) {
    html.dataset.theme = selection.startsWith('custom:') ? DEFAULT_THEME_ID : selection;
    return;
  }
  const tokens = customThemeTokens(custom);
  for (const [name, value] of Object.entries(tokens)) html.style.setProperty(`--${name}`, value);
  appliedCustomTokens = Object.keys(tokens);
  html.style.setProperty('color-scheme', custom.base);
  html.dataset.theme = 'custom';
}

/**
 * A stored font setting, or `null` if it names no font. An installed font
 * stays valid while it is missing on this machine — the vault may come from
 * another one; `fontStack`'s fallbacks stand in, and the choice says so.
 */
export function parseFontChoice(raw: unknown): FontChoice | null {
  if (typeof raw !== 'string') return null;
  if (VALID_FONT_IDS.has(raw as FontId)) return raw as FontId;
  const family = raw.startsWith(SYSTEM_PREFIX) ? raw.slice(SYSTEM_PREFIX.length).trim() : '';
  if (!family || family.length > MAX_FAMILY_LENGTH || /\p{Cc}/u.test(family)) return null;
  return systemFontChoice(family);
}

export function normalizeUIFont(raw: unknown): FontChoice {
  return parseFontChoice(raw) ?? DEFAULT_UI_FONT_ID;
}

export function normalizeEditorFont(raw: unknown): FontChoice {
  return parseFontChoice(raw) ?? DEFAULT_EDITOR_FONT_ID;
}

/** Inline on `html`, over the defaults of `--font-ui`/`--font-editor` in `index.css`. */
export function applyUIFont(choice: FontChoice) {
  document.documentElement.style.setProperty('--font-ui', fontStack(choice, 'sans'));
}

export function applyEditorFont(choice: FontChoice) {
  document.documentElement.style.setProperty('--font-editor', fontStack(choice, 'serif'));
}

export function applyUIScale(scale: UIScale) {
  // Outside Tauri (Vite in the browser) there is no WebView to zoom —
  // `getCurrentWebview()` would already throw synchronously there.
  if (!isTauri) return;
  getCurrentWebview().setZoom(scale / 100).catch((err: unknown) => {
    console.warn('[theme] could not set webview zoom', err);
  });
}

/** How the area worked in stands out (`appearance.areaFocus`): read by the area styles in index.css. */
export function applyAreaFocus(focus: AreaFocus) {
  document.documentElement.dataset.areaFocus = focus;
}

export function applyEditorFontSize(size: EditorFontSize) {
  document.documentElement.style.setProperty('--editor-font-size', `${size}px`);
}

/**
 * "Reduce motion" (Settings → Appearance): `data-reduce-motion` on the root,
 * which the stylesheet treats like the system's `prefers-reduced-motion` —
 * no animations, transitions or flashing. The system's wish keeps working
 * whether this is on or off.
 */
export function applyReduceMotion(reduce: boolean) {
  if (reduce) document.documentElement.dataset.reduceMotion = '';
  else delete document.documentElement.dataset.reduceMotion;
}

/** Whether motion is to be left out — this device's choice or the system's. For scrolling done by script. */
export function prefersReducedMotion(): boolean {
  return 'reduceMotion' in document.documentElement.dataset
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
