import type { ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import AnchoredPopover from './AnchoredPopover';
import ColorSwatches from './ColorSwatches';
import { VaultBanner, VaultSign, useVaultColorStyle } from './VaultSign';
import {
  ACCENT_FILL, ACCENT_VAULT_COLOR, VAULT_SYMBOL_NAMES, vaultPaletteColor, type VaultColor, type VaultLook, type VaultSymbolName,
} from '../../lib/vaultSymbols';
import { tabColorSwatches } from '../../lib/tabColors';
import { useDeviceStore, useThemeBase } from '../../store/deviceStore';

/** Swatches per row: narrow enough to leave room for the preview beside them. */
const SWATCH_COLUMNS = 6;

interface Props {
  symbol: VaultSymbolName;
  color: VaultColor;
  /** The vault's name as typed so far, for the preview card. */
  name: string;
  /** Only the part that changed — the holder merges it into its latest look, so two quick picks both land. */
  onChange: (change: Partial<VaultLook>) => void;
  /** Renders the trigger button; receives the current open state and a toggle handler. */
  trigger: (args: { open: boolean; toggle: () => void }) => ReactNode;
  /** The row the trigger stands in: the popover hangs below it and leaves the name field free. */
  anchorRef?: RefObject<HTMLElement | null>;
}

/**
 * Sign and colour of a vault in one popover (Z9, the "choose symbol" screen): the grid of
 * signs, below it the colours — "Default" (the theme's accent), then the
 * settings' colours, the same the tabs offer —, beside them a preview of the card. A pick
 * changes the choice and leaves the popover open, so both can be set in one
 * go; the card's own check button saves.
 */
export default function VaultSymbolPicker({ symbol, color, name, onChange, trigger, anchorRef }: Props) {
  const { t } = useTranslation();
  const base = useThemeBase();
  const palette = useDeviceStore((s) => s.settings.tabColors);
  const colorStyle = useVaultColorStyle(color);
  const swatches = [
    { value: ACCENT_VAULT_COLOR, fill: ACCENT_FILL, label: t('vault.defaultColor') },
    ...tabColorSwatches(palette, base, t),
  ];
  // A colour the list no longer has is drawn in the accent, so that is the one ringed.
  const current = vaultPaletteColor(color, palette) ? color : ACCENT_VAULT_COLOR;

  return (
    <AnchoredPopover trigger={trigger} anchorRef={anchorRef} className="vault-symbol-picker">
      {() => (
        <>
          <div className="label-xs mb-2.5">{t('vault.symbol')}</div>
          <div className="vault-symbol-grid" role="radiogroup" aria-label={t('vault.symbol')} style={colorStyle}>
            {VAULT_SYMBOL_NAMES.map((sign) => (
              <button
                key={sign}
                type="button"
                role="radio"
                aria-checked={sign === symbol}
                className={`vault-symbol-cell${sign === symbol ? ' vault-symbol-cell--active' : ''}`}
                onClick={() => onChange({ symbol: sign })}
              >
                <VaultSign symbol={sign} size={24} strokeWidth={1.5} />
                <span className="truncate max-w-full">{t(`vaultSymbols.${sign}`)}</span>
              </button>
            ))}
          </div>
          <div className="label-xs mb-2.5">{t('vault.color')}</div>
          <div className="flex items-start gap-3">
            {/* Rows of six: "Default" and up to `MAX_TAB_COLORS` more beside the preview, which stays put. */}
            <ColorSwatches
              options={swatches}
              columns={SWATCH_COLUMNS}
              current={current}
              onPick={(value) => { if (value) onChange({ color: value }); }}
            />
            <div className="vault-symbol-preview" style={colorStyle} aria-hidden>
              <VaultBanner symbol={symbol} />
              <span className="vault-symbol-preview-name">{name.trim() || t('vault.namePlaceholder')}</span>
            </div>
          </div>
        </>
      )}
    </AnchoredPopover>
  );
}
