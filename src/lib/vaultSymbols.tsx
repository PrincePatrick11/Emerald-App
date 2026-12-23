/**
 * What a vault looks like on its card: one of a fixed set of magical signs,
 * drawn in the theme's accent or one of the colours the settings keep for
 * tabs and vaults alike (`lib/tabColors.ts`).
 *
 * The signs are placeholders until an official symbol pack replaces them. All
 * of them live here and nowhere else: swapping the pack means changing
 * `VAULT_SYMBOLS` (and the `vaultSymbols.*` labels), nothing more. A sign is
 * line art on a 24×24 grid, stroked in `currentColor` and filled only where a
 * part says so (the ankh), so the
 * same drawing serves the small badge and the faint banner behind the card.
 *
 * `vaults.json` stores only names (`symbol`, `color`). A sign this list does
 * not know — an older build's emoji `icon`, a sign a later pack dropped —
 * reads as the default, pentagram (`vaultLook`).
 */
import type { ReactNode } from 'react';
import { ACCENT_COLOR_ID, tabColorById, tabColorFill, type TabColorDef } from './tabColors';

export const VAULT_SYMBOLS = {
  pentagram: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2.5 17.6 19.7 3 9.1H21L6.4 19.7Z" />
    </>
  ),
  hexagram: <path d="M12 3 20 17H4Z M12 21 4 7H20Z" />,
  // The loop is a drop that comes to its point where stem and arms meet. All four parts are thin at that point, widen away from it and are filled: the loop as a band, heaviest at its top. This is the badge's drawing; the banner has a heavier loop (`VAULT_BANNER_SYMBOLS`).
  ankh: (
    <>
      <path fill="currentColor" fillRule="evenodd" d="M12 12C9 9.8 8 8 8 6a4 4 0 0 1 8 0C16 8 15 9.8 12 12zM12 12C9.7 10 8.7 8.1 8.7 6.1a3.3 3.3 0 0 1 6.6 0C15.3 8.1 14.3 10 12 12z" />
      <path fill="currentColor" d="M12 12 6.5 11v2zM12 12l5.5-1v2zM12 12 10.8 22h2.4z" />
    </>
  ),
  'triple-moon': (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M7 5.5a6.5 6.5 0 0 0 0 13a4.5 6.5 0 0 1 0-13z M17 5.5a6.5 6.5 0 0 1 0 13a4.5 6.5 0 0 0 0-13z" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  algiz: <path d="M12 3v18M12 12 6 5M12 12l6-7" />,
  moon: <path d="M15 3a9 9 0 1 0 6 15 7 7 0 0 1-6-15z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="1.6" />
    </>
  ),
  fire: <path d="M12 3 21 19H3Z" />,
  water: <path d="M12 21 3 5H21Z" />,
  mercury: (
    <>
      <circle cx="12" cy="11" r="4" />
      <path d="M8 3a4 4 0 0 0 8 0M12 15v7M9 19h6" />
    </>
  ),
  spiral: <path d="M12 12a1.5 1.5 0 0 1 3 0a3 3 0 0 1-6 0a4.5 4.5 0 0 1 9 0a6 6 0 0 1-12 0a7.5 7.5 0 0 1 15 0" />,
} satisfies Record<string, ReactNode>;

export type VaultSymbolName = keyof typeof VAULT_SYMBOLS;

/**
 * A sign's own drawing for the banner, where it has one. The banner's stroke is
 * less than half the badge's, so a filled band that looks right small is too
 * slight there: the ankh's loop is nearly twice as wide.
 */
export const VAULT_BANNER_SYMBOLS: Partial<Record<VaultSymbolName, ReactNode>> = {
  ankh: (
    <>
      <path fill="currentColor" fillRule="evenodd" d="M12 12C9 9.8 8 8 8 6a4 4 0 0 1 8 0C16 8 15 9.8 12 12zM12 12C10.1 10 9.2 8.2 9.2 6.2a2.8 2.8 0 0 1 5.6 0C14.8 8.2 13.9 10 12 12z" />
      <path fill="currentColor" d="M12 12 6.5 11v2zM12 12l5.5-1v2zM12 12 10.8 22h2.4z" />
    </>
  ),
};
/** In the order the picker shows them. */
export const VAULT_SYMBOL_NAMES = Object.keys(VAULT_SYMBOLS) as VaultSymbolName[];

/**
 * A vault's colour: `'accent'` — the theme's accent, the default — or the id
 * of one of the colours in the settings (`tabColors`, shared with the tabs).
 * Saved as that id, never as a value; an id the list no longer has is drawn
 * in the accent (`vaultColorFill`), and kept, so the colour comes back if an
 * entry of that id does.
 */
export type VaultColor = string;

/** The theme's accent: the default colour, and what an unknown id falls back to. */
export const ACCENT_VAULT_COLOR = ACCENT_COLOR_ID;

/** How the accent is drawn: the theme's own, never shaded. */
export const ACCENT_FILL = 'var(--accent)';

/** A vault's sign and colour together — what its tile shows. */
export interface VaultLook {
  symbol: VaultSymbolName;
  color: VaultColor;
}

/** What a vault looks like until one is chosen; an unknown sign reads as pentagram. */
export const DEFAULT_VAULT_LOOK: VaultLook = { symbol: 'pentagram', color: ACCENT_VAULT_COLOR };

export function isVaultSymbol(value: unknown): value is VaultSymbolName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(VAULT_SYMBOLS, value);
}

/**
 * A stored sign and colour: a sign we do not know, and a colour that is not a
 * non-empty text, replaced by the default. Whether the palette still has the
 * colour is asked when it is drawn.
 */
export function vaultLook(symbol: unknown, color: unknown): VaultLook {
  return {
    symbol: isVaultSymbol(symbol) ? symbol : DEFAULT_VAULT_LOOK.symbol,
    color: typeof color === 'string' && color ? color : DEFAULT_VAULT_LOOK.color,
  };
}

/** The palette entry a vault colour names — `undefined` for the accent and for an id the list no longer has. */
export function vaultPaletteColor(color: VaultColor, palette: readonly TabColorDef[]): TabColorDef | undefined {
  return color === ACCENT_VAULT_COLOR ? undefined : tabColorById(color, palette);
}

/**
 * The CSS colour a vault is drawn in on a frame of `base`: its palette entry,
 * a step darker on a light frame as with the tabs (`tabColorShade`), or the
 * theme's accent.
 */
export function vaultColorFill(color: VaultColor, palette: readonly TabColorDef[], base: 'dark' | 'light'): string {
  return (color === ACCENT_VAULT_COLOR ? null : tabColorFill(color, palette, base)) ?? ACCENT_FILL;
}
