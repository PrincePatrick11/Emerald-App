import type { CSSProperties, ReactNode } from 'react';
import { VAULT_BANNER_SYMBOLS, VAULT_SYMBOLS, vaultColorFill, type VaultColor, type VaultSymbolName } from '../../lib/vaultSymbols';
import { useDeviceStore, useThemeBase } from '../../store/deviceStore';

/** The sign's size in a tile's badge — in `VaultBadge` and in `VaultLookField`'s button alike. */
export const BADGE_SIGN_SIZE = 19;

/** A vault's sign as line art in `currentColor`; `strokeWidth` on the 24-unit grid. */
export function VaultSign({ symbol, size, strokeWidth = 1.6, className, banner = false }: {
  symbol: VaultSymbolName;
  size?: number;
  strokeWidth?: number;
  className?: string;
  /** Draw the sign's banner drawing, where it has one. */
  banner?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {(banner && VAULT_BANNER_SYMBOLS[symbol]) || VAULT_SYMBOLS[symbol]}
    </svg>
  );
}

/**
 * Sets `--vault-color` for everything inside — badge, banner, preview — from
 * the settings' colours and the theme shown, so a change to either redraws it.
 */
export function useVaultColorStyle(color: VaultColor): CSSProperties {
  const base = useThemeBase();
  const palette = useDeviceStore((s) => s.settings.tabColors);
  return { '--vault-color': vaultColorFill(color, palette, base) } as CSSProperties;
}

/**
 * The small square on a vault's card: the sign, or what stands in for it
 * (`children` — a spinner during a switch, a warning for a folder that is
 * gone), framed and tinted in the vault's colour.
 */
export function VaultBadge({ symbol, children }: {
  symbol: VaultSymbolName;
  children?: ReactNode;
}) {
  return (
    <span className="vault-badge">
      {children ?? <VaultSign symbol={symbol} size={BADGE_SIGN_SIZE} />}
    </span>
  );
}

/** The sign large, faint and cut off at the card's top right, like a banner. */
export function VaultBanner({ symbol }: { symbol: VaultSymbolName }) {
  return <VaultSign symbol={symbol} strokeWidth={0.75} className="vault-banner" banner />;
}
