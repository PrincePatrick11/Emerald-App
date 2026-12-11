import type { ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import AnchoredPopover from './AnchoredPopover';
import ColorSwatches from './ColorSwatches';
import { VaultBanner, VaultSign, vaultColorStyle } from './VaultSign';
import {
  VAULT_COLORS, VAULT_SYMBOL_NAMES, vaultColorValue, type VaultColor, type VaultLook, type VaultSymbolName,
} from '../../lib/vaultSymbols';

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
 * signs, below it the colours, beside them a preview of the card. A pick
 * changes the choice and leaves the popover open, so both can be set in one
 * go; the card's own check button saves.
 */
export default function VaultSymbolPicker({ symbol, color, name, onChange, trigger, anchorRef }: Props) {
  const { t } = useTranslation();
  const swatches = VAULT_COLORS.map((value) => ({ value, fill: vaultColorValue(value), label: t(`vault.colors.${value}`) }));

  return (
    <AnchoredPopover trigger={trigger} anchorRef={anchorRef} className="vault-symbol-picker">
      {() => (
        <>
          <div className="label-xs mb-2.5">{t('vault.symbol')}</div>
          <div className="vault-symbol-grid" role="radiogroup" aria-label={t('vault.symbol')} style={vaultColorStyle(color)}>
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
          <div className="flex items-center gap-3">
            <ColorSwatches
              options={swatches}
              current={color}
              onPick={(value) => { if (value) onChange({ color: value }); }}
            />
            <div className="vault-symbol-preview" style={vaultColorStyle(color)} aria-hidden>
              <VaultBanner symbol={symbol} />
              <span className="vault-symbol-preview-name">{name.trim() || t('vault.namePlaceholder')}</span>
            </div>
          </div>
        </>
      )}
    </AnchoredPopover>
  );
}
