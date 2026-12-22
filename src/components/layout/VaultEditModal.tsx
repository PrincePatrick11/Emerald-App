import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Shapes, Type } from '../../lib/emeraldIconSet';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import VaultLookField from '../ui/VaultLookField';
import { useVaultStore } from '../../store/vaultStore';
import type { VaultLook } from '../../lib/vaultSymbols';
import { SettingsRow, SettingsStatus } from './settings/SettingsSection';

/**
 * What a vault card's pencil opens: the vault's name and its sign and colour,
 * kept in `vaults.json` — so they can be set for any vault in the list, open,
 * locked or out of reach. Each change is saved as it is made.
 */
export function VaultEditModal({ vaultId, onClose }: { vaultId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const vault = useVaultStore((s) => s.vaults.find((v) => v.id === vaultId));
  const updateVault = useVaultStore((s) => s.updateVault);
  const [name, setName] = useState(vault?.name ?? '');
  const [saveFailed, setSaveFailed] = useState(false);

  // The name changed elsewhere.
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
    <Modal
      title={t('vault.editTitle')}
      onClose={() => { commitName(); onClose(); }}
      widthClassName="w-full max-w-lg"
      bodyClassName="modal-body space-y-1"
      footer={<Button tone="jade" onClick={() => { commitName(); onClose(); }}>{t('vault.done')}</Button>}
    >
      <SettingsRow icon={Type} label={t('settings.vaultName')} htmlFor="vault-name">
        <input
          id="vault-name"
          autoFocus
          className="input-field settings-field"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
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
      {saveFailed && <SettingsStatus tone="error">{t('vault.saveFailed')}</SettingsStatus>}
    </Modal>
  );
}

/**
 * The question before a vault out of reach comes off the list — the only way
 * to remove one that cannot be opened, since the danger zone is the open
 * vault's. Its folder is not touched.
 */
export function RemoveVaultModal({ vaultId, onRemove, onClose }: {
  vaultId: string;
  onRemove: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const vault = useVaultStore((s) => s.vaults.find((v) => v.id === vaultId));
  const [busy, setBusy] = useState(false);
  if (!vault) return null;
  return (
    <Modal
      title={t('settings.removeVault')}
      onClose={onClose}
      widthClassName="w-full max-w-sm"
      bodyClassName="modal-body"
      footer={(
        <>
          <Button tone="neutral" onClick={onClose}>{t('vault.cancel')}</Button>
          <Button
            tone="danger"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onRemove().finally(onClose);
            }}
          >
            {t('vault.remove')}
          </Button>
        </>
      )}
    >
      <p className="text-sm text-secondary">{t('vault.removeUnreachableConfirm', { name: vault.name })}</p>
    </Modal>
  );
}
