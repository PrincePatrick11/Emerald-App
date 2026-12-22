import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, History } from '../../lib/emeraldIconSet';
import Button from '../../components/ui/Button';
import { VaultBadge, useVaultColorStyle } from '../../components/ui/VaultSign';
import { DEFAULT_VAULT_LOOK } from '../../lib/vaultSymbols';
import { listLegacyVaults, type LegacyVault } from '../legacyVaults';
import ConvertVaultModal from './ConvertVaultModal';

/**
 * The vaults of Emerald 0.1.x, as tiles after the vault picker's own: each
 * with what it is and the way on, "Convert". Nothing when there are none.
 */
export default function LegacyVaultTiles({ disabled }: { disabled?: boolean }) {
  const { t } = useTranslation();
  const [vaults, setVaults] = useState<LegacyVault[]>([]);
  const [converting, setConverting] = useState<LegacyVault | null>(null);
  const colorStyle = useVaultColorStyle(DEFAULT_VAULT_LOOK.color);

  // Read again whenever the convert dialog closes: a conversion marks its tile.
  useEffect(() => {
    if (converting) return;
    let live = true;
    listLegacyVaults().then((found) => { if (live) setVaults(found); }).catch(() => {});
    return () => { live = false; };
  }, [converting]);

  return (
    <>
      {vaults.map((v) => (
        <li key={v.id}>
          <div className="picker-tile picker-tile-static" style={colorStyle}>
            <div className="picker-tile-main">
              <span className="flex items-start justify-between gap-2">
                <VaultBadge symbol="pentagram">
                  <History size={18} />
                </VaultBadge>
                {/* Converted once: the way stays open, but no longer as the call to act. */}
                <Button tone={v.converted ? undefined : 'jade'} small className="shrink-0" disabled={disabled} onClick={() => setConverting(v)}>
                  {t('legacyConverter.convert')}
                </Button>
              </span>
              <span className="block min-w-0">
                <span className="picker-row-name block truncate" title={v.name}>{v.name}</span>
                <span className="picker-tile-state">
                  {v.converted && <Check size={12} className="shrink-0 text-accent" aria-hidden />}
                  <span className="truncate">{t(v.converted ? 'legacyConverter.tileConverted' : 'legacyConverter.tileState')}</span>
                </span>
              </span>
            </div>
          </div>
        </li>
      ))}
      {converting && <ConvertVaultModal vault={converting} onClose={() => setConverting(null)} />}
    </>
  );
}
