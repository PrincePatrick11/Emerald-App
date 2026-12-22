import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListX, Loader2, Trash2, type LucideIcon } from '../../../lib/emeraldIconSet';
import Button from '../../ui/Button';
import InlineConfirm from '../../ui/InlineConfirm';
import { useVaultStore } from '../../../store/vaultStore';
import { probeVaultDir } from '../../../lib/vaultManager';
import SettingsSection, { SettingsRow } from './SettingsSection';
import type { SectionContentProps } from './settingViews';

type Action = 'remove' | 'delete';

/** The two rows: icon, label, help, the question asked and the button's word. */
const ACTIONS: Record<Action, { icon: LucideIcon; label: string; help: string; confirm: string; action: string }> = {
  remove: { icon: ListX, label: 'settings.removeVault', help: 'settings.removeVaultHint', confirm: 'vault.removeConfirm', action: 'vault.remove' },
  delete: { icon: Trash2, label: 'settings.deleteVault', help: 'settings.deleteVaultHint', confirm: 'vault.deleteConfirmFiles', action: 'vault.delete' },
};

/**
 * The settings page's danger zone for the vault it shows: taking it off the list
 * ("Entfernen" — the folder stays and can be opened again) and deleting it
 * ("Löschen" — database and images are gone for good). Each asks once more lang-ok
 * in its row. Opens for a vault whose folder is missing too: it can be
 * removed then, but there are no files to delete.
 */
export default function DangerSection({ vaultId, onRemoveVault }: SectionContentProps) {
  const { t } = useTranslation();
  const vault = useVaultStore((s) => s.vaults.find((v) => v.id === vaultId));
  const [confirming, setConfirming] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  // `null` until probed: whether the folder can be reached. A vault never
  // opened has no database yet; its files can still be deleted (`delete_vault_files`).
  const [reachable, setReachable] = useState<boolean | null>(null);

  const path = vault?.path;
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    probeVaultDir(path)
      .then((probe) => { if (!cancelled) setReachable(probe.exists && !probe.denied); })
      .catch(() => { if (!cancelled) setReachable(false); });
    return () => { cancelled = true; };
  }, [path]);

  if (!vault) return null;

  async function run(deleteFiles: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await onRemoveVault(deleteFiles);
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  const row = (kind: Action) => {
    const { icon: Icon, label, confirm, action } = ACTIONS[kind];
    const help = kind === 'delete' && reachable === false ? 'settings.deleteVaultUnreachable' : ACTIONS[kind].help;
    return (
      <SettingsRow icon={Icon} label={t(label)} help={t(help)}>
        {confirming === kind ? (
          <InlineConfirm
            message={busy ? <Loader2 size={14} className="animate-spin" /> : t(confirm)}
            confirmLabel={t(action)}
            onConfirm={() => void run(kind === 'delete')}
            onCancel={() => setConfirming(null)}
          />
        ) : (
          <Button
            tone="danger"
            disabled={busy || confirming !== null || (kind === 'delete' && reachable !== true)}
            onClick={() => setConfirming(kind)}
          >
            <Icon size={14} />
            {t(action)}
          </Button>
        )}
      </SettingsRow>
    );
  };

  return (
    // The page's heading names it already: the card only has the danger edge.
    <SettingsSection tone="danger">
      {row('remove')}
      {row('delete')}
    </SettingsSection>
  );
}
