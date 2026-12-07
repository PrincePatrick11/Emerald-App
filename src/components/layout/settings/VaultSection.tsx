import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Shapes, Trash2, Type } from 'lucide-react';
import Button from '../../ui/Button';
import BlockCheckbox from '../../blocks/BlockCheckbox';
import InlineConfirm from '../../ui/InlineConfirm';
import VaultLookField from '../../ui/VaultLookField';
import { useVaultStore } from '../../../store/vaultStore';
import type { VaultLook } from '../../../lib/vaultSymbols';
import SettingsSection, { SettingsCardBody, SettingsRow, SettingsStatus } from './SettingsSection';
import type { SectionContentProps } from './settingViews';

/**
 * The cockpit vault itself: its name and its sign and colour, kept in
 * `vaults.json` — so they can be set for a locked vault too — and at the foot
 * the danger zone with deleting it: from the list, or with its files. Opens
 * for a vault whose folder is missing too — it needs no settings file.
 */
export default function VaultSection({ vaultId, onRemoveVault }: SectionContentProps) {
  const { t } = useTranslation();
  const vault = useVaultStore((s) => s.vaults.find((v) => v.id === vaultId));
  const updateVault = useVaultStore((s) => s.updateVault);
  const [name, setName] = useState(vault?.name ?? '');
  const [saveFailed, setSaveFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [removing, setRemoving] = useState(false);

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

  async function remove() {
    if (removing) return;
    setRemoving(true);
    try {
      await onRemoveVault(deleteFiles);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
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

      <SettingsSection title={t('settings.dangerZone')} tone="danger">
        <SettingsRow icon={Trash2} label={t('settings.deleteVault')} help={t('settings.deleteVaultHint')}>
          {confirming ? (
            <InlineConfirm
              message={removing ? <Loader2 size={14} className="animate-spin" /> : t(deleteFiles ? 'vault.deleteConfirmFiles' : 'vault.removeConfirm')}
              confirmLabel={t('vault.delete')}
              onConfirm={() => void remove()}
              onCancel={() => { setConfirming(false); setDeleteFiles(false); }}
            />
          ) : (
            <Button tone="danger" onClick={() => setConfirming(true)}>
              <Trash2 size={14} />
              {t('settings.deleteVault')}
            </Button>
          )}
        </SettingsRow>
        {confirming && (
          <SettingsCardBody>
            <BlockCheckbox
              checked={deleteFiles}
              onChange={setDeleteFiles}
              label={t('vault.deleteFiles')}
              hint={deleteFiles ? t('vault.deleteFilesWarning') : undefined}
              tone="danger"
            />
          </SettingsCardBody>
        )}
      </SettingsSection>
    </>
  );
}

