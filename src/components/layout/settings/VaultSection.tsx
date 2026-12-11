import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Shapes, Type } from 'lucide-react';
import VaultLookField from '../../ui/VaultLookField';
import { useVaultStore } from '../../../store/vaultStore';
import type { VaultLook } from '../../../lib/vaultSymbols';
import SettingsSection, { SettingsCardBody, SettingsRow, SettingsStatus } from './SettingsSection';
import type { SectionContentProps } from './settingViews';

/**
 * The cockpit vault itself: its name and its sign and colour, kept in
 * `vaults.json` — so they can be set for a locked vault too. Removing and
 * deleting it are the danger zone's (`DangerSection`). Opens for a vault
 * whose folder is missing too — it needs no settings file.
 */
export default function VaultSection({ vaultId }: SectionContentProps) {
  const { t } = useTranslation();
  const vault = useVaultStore((s) => s.vaults.find((v) => v.id === vaultId));
  const updateVault = useVaultStore((s) => s.updateVault);
  const [name, setName] = useState(vault?.name ?? '');
  const [saveFailed, setSaveFailed] = useState(false);

  // The name changed elsewhere. (Another vault chosen in the crumb mounts the section afresh.)
  useEffect(() => { setName(vault?.name ?? ''); }, [vault?.name]);

  if (!vault) return null;

  async function save(patch: { name?: string } & Partial<VaultLook>) {
    setSaveFailed(false);
    try {
      await updateVault(vaultId, patch);
    } catch (e) {
      console.error('[vault] saving name or look failed', e);
      setSaveFailed(true);
    }
  }

  /** An empty name is not kept: the field goes back to the saved one. */
  function commitName() {
    const trimmed = name.trim();
    if (!trimmed || trimmed === vault?.name) {
      setName(vault?.name ?? '');
      return;
    }
    void save({ name: trimmed });
  }

  return (
    <SettingsSection>
      <SettingsRow icon={Type} label={t('settings.vaultName')} htmlFor="vault-name">
        <input
          id="vault-name"
          className="input-field settings-field"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setName(vault.name);
          }}
        />
      </SettingsRow>
      <SettingsRow icon={Shapes} label={t('settings.vaultLook')} help={t('settings.vaultLookHint')}>
        <VaultLookField
          look={{ symbol: vault.symbol, color: vault.color }}
          name={vault.name}
          onChange={(change) => void save(change)}
        />
      </SettingsRow>
      {saveFailed && (
        <SettingsCardBody>
          <SettingsStatus tone="error">{t('vault.saveFailed')}</SettingsStatus>
        </SettingsCardBody>
      )}
    </SettingsSection>
  );
}

