import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import VaultSymbolPicker from './VaultSymbolPicker';
import { BADGE_SIGN_SIZE, VaultSign, useVaultColorStyle } from './VaultSign';
import type { VaultLook } from '../../lib/vaultSymbols';

/** The badge doubles as the trigger of the sign-and-colour picker — in the
 *  create row of the vault tiles, and in the Vault section of Settings. */
export default function VaultLookField({ look, name, onChange, anchorRef }: {
  look: VaultLook;
  name: string;
  onChange: (change: Partial<VaultLook>) => void;
  /** The row it stands in — the picker opens below it, so the name stays in reach. Default: the badge. */
  anchorRef?: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const colorStyle = useVaultColorStyle(look.color);
  return (
    <VaultSymbolPicker
      symbol={look.symbol}
      color={look.color}
      name={name}
      onChange={onChange}
      anchorRef={anchorRef}
      trigger={({ toggle }) => (
        <button
          type="button"
          className="vault-badge vault-badge-interactive"
          style={colorStyle}
          title={t('vault.chooseSymbol')}
          aria-label={t('vault.chooseSymbol')}
          onClick={toggle}
        >
          <VaultSign symbol={look.symbol} size={BADGE_SIGN_SIZE} />
        </button>
      )}
    />
  );
}
