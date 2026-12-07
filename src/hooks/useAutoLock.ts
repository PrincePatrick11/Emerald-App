import { useEffect, useState } from 'react';
import { autoLockHeld, watchIdle } from '../lib/autoLock';
import { useSettingsStore } from '../store/settingsStore';
import { useVaultKeyStore } from '../store/vaultKeyStore';
import { hasActiveVault, useVaultStore } from '../store/vaultStore';

/**
 * Locks the open vault after the time the vault's settings name without input
 * (`lib/autoLock.ts`) — only an encrypted one, the only kind that can lock,
 * and only once its own settings are loaded. Unlocking arms it afresh.
 */
export function useAutoLock(): void {
  const vaultId = useVaultStore((s) => s.activeVaultId);
  const open = useVaultStore((s) => hasActiveVault(s) && !s.locked && !s.openFailed);
  const encrypted = useVaultKeyStore((s) => s.encrypted[vaultId] === true);
  const minutes = useSettingsStore((s) => (s.vaultId === vaultId ? s.settings.security.autoLockMinutes : null));

  // A new round of watching: after a lock that had to wait or failed.
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!open || !encrypted || minutes === null) return;
    const again = () => setRound((r) => r + 1);
    return watchIdle(window, minutes, () => {
      // A password change or an import runs: not now, the clock starts afresh.
      if (autoLockHeld()) return again();
      useVaultStore.getState().lockActive({ askAboutEdits: false }).catch((err: unknown) => {
        console.error('[autoLock] lock failed', err);
        again();
      });
    });
  }, [open, encrypted, minutes, vaultId, round]);
}
