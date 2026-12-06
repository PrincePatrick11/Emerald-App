/**
 * What a vault looks like on its card: one of a fixed set of magical signs,
 * drawn in one of a few colours.
 *
 * The signs are placeholders until an official symbol pack replaces them. All
 * of them live here and nowhere else: swapping the pack means changing
 * `VAULT_SYMBOLS` (and the `vaultSymbols.*` labels), nothing more. A sign is
 * line art on a 24×24 grid, stroked in `currentColor` with no fill, so the
 * same drawing serves the small badge and the faint banner behind the card.
 *
 * `vaults.json` stores only the names (`symbol`, `color`). A name this list
 * does not know — an older build's emoji `icon`, a sign a later pack dropped —
 * reads as the default, pentagram in the accent colour (`vaultLook`).
 */
import type { ReactNode } from 'react';
import { tabColorValue } from './tabColors';

export const VAULT_SYMBOLS = {
  pentagram: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2.5 17.6 19.7 3 9.1H21L6.4 19.7Z" />
    </>
  ),
  hexagram: <path d="M12 3 20 17H4Z M12 21 4 7H20Z" />,
  ankh: (
    <>
      <ellipse cx="12" cy="6.5" rx="3.2" ry="4" />
      <path d="M12 10.5V22M6 12.8h12" />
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
/** In the order the picker shows them. */
export const VAULT_SYMBOL_NAMES = Object.keys(VAULT_SYMBOLS) as VaultSymbolName[];

/**
 * The palette: the theme's accent first, then tab colours by name and a grey
 * of the vaults' own. Saved by name, never as a value — each theme sets the
 * shade (`--tab-color-*`, `--vault-color-grey`), so a vault's colour stays
 * readable on a dark and on a light frame alike.
 */
export const VAULT_COLORS = ['accent', 'violet', 'amber', 'rose', 'blue', 'grey'] as const;
export type VaultColor = (typeof VAULT_COLORS)[number];

/** A vault's sign and colour together — what its tile shows. */
export interface VaultLook {
  symbol: VaultSymbolName;
  color: VaultColor;
}

/** What a vault looks like until one is chosen, and what an unknown name reads as. */
export const DEFAULT_VAULT_LOOK: VaultLook = { symbol: 'pentagram', color: 'accent' };

export function isVaultSymbol(value: unknown): value is VaultSymbolName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(VAULT_SYMBOLS, value);
}

export function isVaultColor(value: unknown): value is VaultColor {
  return (VAULT_COLORS as readonly unknown[]).includes(value);
}

/** A stored sign and colour, each replaced by the default where it is not one of ours. */
export function vaultLook(symbol: unknown, color: unknown): VaultLook {
  return {
    symbol: isVaultSymbol(symbol) ? symbol : DEFAULT_VAULT_LOOK.symbol,
    color: isVaultColor(color) ? color : DEFAULT_VAULT_LOOK.color,
  };
}

/** The CSS colour a vault colour stands for in the current theme. */
export function vaultColorValue(color: VaultColor): string {
  if (color === 'accent') return 'var(--accent)';
  if (color === 'grey') return 'var(--vault-color-grey)';
  // Every other vault colour is a tab colour, shaded per theme.
  return tabColorValue(color);
}
