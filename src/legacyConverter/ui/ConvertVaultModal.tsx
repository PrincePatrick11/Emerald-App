import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, History } from '../../lib/emeraldIconSet';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import { VaultLocationRow } from '../../components/layout/PickerRows';
import { SettingsStatus } from '../../components/layout/settings/SettingsSection';
import { NEW_VAULT_TARGET_ERROR_KEY, newVaultBaseDir, newVaultTarget, probeNewVaultTarget } from '../../lib/vaultManager';
import type { LegacyVault } from '../legacyVaults';

/**
 * Converting one vault of 0.1.x: the new vault's name and folder, then the
 * same way a backup comes in as a new vault — its password question, the
 * switch into it. The old vault is only read.
 */
export default function ConvertVaultModal({ vault, onClose }: { vault: LegacyVault; onClose: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(vault.name);
  const [baseDir, setBaseDir] = useState<string | null>(null);
  const [baseResolved, setBaseResolved] = useState(false);
  const [customPath, setCustomPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    void newVaultBaseDir().catch(() => null).then((dir) => {
      if (!live) return;
      setBaseDir(dir);
      setBaseResolved(true);
    });
    return () => { live = false; };
  }, []);

  const vaultName = name.trim() || vault.name;
  const target = newVaultTarget(baseDir, customPath, vaultName);

  async function convert() {
    if (busy || !baseResolved) return;
    setError('');
    if (target) {
      const problem = await probeNewVaultTarget(target);
      if (problem) {
        setError(t(NEW_VAULT_TARGET_ERROR_KEY[problem]));
        return;
      }
    }
    setBusy(true);
    try {
      const { convertLegacyVault } = await import('../convert');
      const done = await convertLegacyVault(vault, { name: vaultName, path: target ?? undefined });
      if (done) onClose();
      else setBusy(false);
    } catch (err) {
      console.error('[legacy] conversion failed', err);
      setError(t('legacyConverter.failed', { error: err instanceof Error ? err.message : String(err) }));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t('legacyConverter.title')}
      onClose={onClose}
      dismissible={!busy}
      widthClassName="w-[520px] max-w-full"
      bodyClassName="modal-body"
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
          <Button variant="primary" onClick={() => void convert()} disabled={busy || !baseResolved}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <History size={14} />}
            {busy ? t('legacyConverter.converting') : t('legacyConverter.convert')}
          </Button>
        </>
      )}
    >
      <div className="space-y-4">
        <p className="text-sm text-soft leading-snug">{t('legacyConverter.lead', { name: vault.name })}</p>
        <div>
          <label className="label-xs block mb-2">{t('settings.newVaultName')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('vault.namePlaceholder')}
            className="input-field settings-field"
            disabled={busy}
          />
        </div>
        <div>
          <label className="label-xs block mb-2">{t('settings.newVaultLocation')}</label>
          <VaultLocationRow
            target={target}
            customPath={customPath}
            onPickFolder={async () => {
              const picked = await openDialog({ directory: true, multiple: false });
              if (typeof picked !== 'string') return;
              setCustomPath(picked);
              setError('');
            }}
            onResetFolder={() => setCustomPath(null)}
          />
        </div>
        {error && <SettingsStatus tone="error">{error}</SettingsStatus>}
      </div>
    </Modal>
  );
}
