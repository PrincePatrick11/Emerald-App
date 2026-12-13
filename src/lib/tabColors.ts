import { isValidHexColor, isRecord } from './helpers';

/**
 * The colours a tab can be marked with and a vault's sign drawn in: a list
 * the user keeps in the settings (device setting `tabColors`, the same for
 * every vault). Each one has a fixed `id` — what a tab and a vault save — and
 * one value, `#rrggbb`. A tab whose id is no longer in the list shows no
 * colour, a vault the accent (`lib/vaultSymbols.tsx`).
 *
 * One value serves both kinds of frame: on a light one it is drawn a step
 * darker (`tabColorShade`), where a 2px stripe in a bright colour would fade
 * into the paper.
 */
export interface TabColorDef {
  id: string;
  color: string;
}

/**
 * The id a vault saves for "the theme's accent" (`lib/vaultSymbols.tsx`) —
 * never an entry's id, so the two cannot be mistaken for each other.
 */
export const ACCENT_COLOR_ID = 'accent';

/** As many as the settings take; the tab menu lays them out in rows. */
export const MAX_TAB_COLORS = 24;

/**
 * What the list holds until it is changed: the tag colours (`TAG_COLORS`)
 * without the grey, which would read as "no colour". Their ids are the names
 * the tab menu shows while a colour is still the one it started as.
 */
export const DEFAULT_TAB_COLORS: readonly TabColorDef[] = [
  { id: 'green', color: '#00e699' },
  { id: 'violet', color: '#8347ff' },
  { id: 'blue', color: '#3b82f6' },
  { id: 'rose', color: '#f43f5e' },
  { id: 'amber', color: '#f59e0b' },
  { id: 'cyan', color: '#06b6d4' },
  { id: 'orange', color: '#f97316' },
  { id: 'purple', color: '#a855f7' },
  { id: 'pink', color: '#ec4899' },
  { id: 'teal', color: '#14b8a6' },
  { id: 'lime', color: '#84cc16' },
];

/** A fresh copy of the built-in list, so a store never holds the shared one. */
export function defaultTabColors(): TabColorDef[] {
  return DEFAULT_TAB_COLORS.map((def) => ({ ...def }));
}

/** The built-in name of a colour while it is unchanged — `null` for one added or changed. */
export function defaultTabColorName(def: TabColorDef): string | null {
  const builtIn = DEFAULT_TAB_COLORS.find((d) => d.id === def.id);
  return builtIn && builtIn.color === def.color.toLowerCase() ? builtIn.id : null;
}

/** Whether a list is the built-in one, in its order. */
export function isDefaultTabColors(list: readonly TabColorDef[]): boolean {
  return list.length === DEFAULT_TAB_COLORS.length
    && list.every((def, i) => def.id === DEFAULT_TAB_COLORS[i].id && def.color.toLowerCase() === DEFAULT_TAB_COLORS[i].color);
}

/**
 * The list as read from `device.json`: entries without an id or a valid
 * colour fall out, as does one with the accent's id; a repeated id counts once, the rest is cut at
 * `MAX_TAB_COLORS`. Anything that is not a list, or leaves none, is the
 * built-in one.
 */
export function normalizeTabColors(raw: unknown): TabColorDef[] {
  if (!Array.isArray(raw)) return defaultTabColors();
  const seen = new Set<string>();
  const list: TabColorDef[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id || typeof item.color !== 'string') continue;
    if (!isValidHexColor(item.color) || seen.has(item.id) || item.id === ACCENT_COLOR_ID) continue;
    seen.add(item.id);
    list.push({ id: item.id, color: item.color.toLowerCase() });
    if (list.length === MAX_TAB_COLORS) break;
  }
  // One always stays, as in the editor.
  return list.length ? list : defaultTabColors();
}

/** What a tab saves of its colour: an id. Whether the list still has it is asked when it is drawn. */
export function isTabColorId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** How much of a colour a light frame keeps: each channel at this share. */
const LIGHT_SHADE = 0.8;

/** The colour as drawn on a frame of `base`: itself on a dark one, a step darker on a light one. */
export function tabColorShade(color: string, base: 'dark' | 'light'): string {
  if (base === 'dark' || !isValidHexColor(color)) return color;
  const channel = (i: number) => Math.round(parseInt(color.slice(i, i + 2), 16) * LIGHT_SHADE).toString(16).padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** The entry of `id` — `undefined` for none and for an id the list no longer has. */
export function tabColorById(id: string | null | undefined, list: readonly TabColorDef[]): TabColorDef | undefined {
  return id ? list.find((def) => def.id === id) : undefined;
}

/** What the colour of `id` is drawn in on a frame of `base` — `null` for an id the list does not have. */
export function tabColorFill(id: string | null | undefined, list: readonly TabColorDef[], base: 'dark' | 'light'): string | null {
  const def = tabColorById(id, list);
  return def ? tabColorShade(def.color, base) : null;
}

/** The list as swatches (`ColorSwatches`), shaded for `base` — what a tab's menu and a vault's picker both offer. */
export function tabColorSwatches(
  list: readonly TabColorDef[],
  base: 'dark' | 'light',
  t: (key: string, options?: Record<string, unknown>) => string,
): { value: string; fill: string; label: string }[] {
  return list.map((def, index) => ({ value: def.id, fill: tabColorShade(def.color, base), label: tabColorLabel(def, index, t) }));
}

/**
 * A colour's name for a tooltip: the built-in one while unchanged, otherwise
 * "Colour 3" by its place in the list.
 */
export function tabColorLabel(def: TabColorDef, index: number, t: (key: string, options?: Record<string, unknown>) => string): string {
  const name = defaultTabColorName(def);
  return name ? t(`tabBar.colors.${name}`) : t('tabBar.customColor', { number: index + 1 });
}

/** The colour a newly added entry starts with: the first built-in one the list lacks, else a grey. */
export function nextTabColor(list: readonly TabColorDef[]): string {
  const used = new Set(list.map((def) => def.color.toLowerCase()));
  return DEFAULT_TAB_COLORS.find((def) => !used.has(def.color))?.color ?? '#a8a29e';
}
