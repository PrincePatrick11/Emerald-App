import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound, Loader2, Lock, LockOpen, ShieldCheck, Smartphone } from 'lucide-react';
import Button from '../../ui/Button';
import { Switch } from '../../ui/Switch';
import RecoveryKeyBox from '../RecoveryKeyBox';
import {
  KeyField, NewPasswordFields, ReencryptProgressLine, keyErrorText, newPasswordProblem, onEnter,
} from '../vaultKeyParts';
import { holdAutoLock } from '../../../lib/autoLock';
import { isVaultRemembered, keychainAvailable, setVaultRemembered, vaultKeyStatus } from '../../../lib/vaultKeys';
import { useVaultStore } from '../../../store/vaultStore';
import { useVaultKeyStore } from '../../../store/vaultKeyStore';
import SettingsSection, { SettingsCardBody, SettingsRow, SettingsStatus } from './SettingsSection';
import type { CockpitVaultProps, SectionContentProps } from './settingViews';
import { settingsInSection } from '../../../lib/settings/catalog';
import SettingRow from './SettingRow';

/**
 * The cockpit vault's key: remember, lock, change password — or, for a plain
 * vault, encrypt it. A locked vault offers to unlock it: all of this needs it open.
 *
 * Changing the password re-encrypts the vault under a new key and brings a
 * new recovery key; so does encrypting. It is shown here until it is
 * confirmed to be stored — for that long, and while the run is going,
 * `onBlockClose` keeps the section open.
 */
export default function SecurityPage({ vaultId, vaultOpen, onOpenVault, onBlockClose }: SectionContentProps) {
  const { t } = useTranslation();
  // As the gate found it on opening; `undefined` would offer what may not apply.
  const encrypted = useVaultKeyStore((s) => s.encrypted[vaultId]);
  // The encrypt section stays until its recovery key is confirmed, although
  // the reopened vault already counts as encrypted.
  const [encrypting, setEncrypting] = useState(false);
  const closedEncrypted = useClosedVaultEncrypted(vaultId, vaultOpen);

  if (!vaultId) return null;
  if (!vaultOpen) {
    if (closedEncrypted === undefined) return null;
    // A vault the cockpit shows without having it open (the crumb's choice):
    // locked only if it has a password; a plain one is merely not open.
    return (
      <SettingsSection title={t('security.access')}>
        {closedEncrypted ? (
          <SettingsRow icon={Lock} label={t('security.lockedRow')} help={t('security.lockedHint')}>
            <Button tone="jade" onClick={onOpenVault}>
              <LockOpen size={14} />
              {t('security.unlock')}
            </Button>
          </SettingsRow>
        ) : (
          <SettingsRow icon={ShieldCheck} label={t('security.closedRow')} help={t('security.closedHint')}>
            <Button tone="jade" onClick={onOpenVault}>{t('security.open')}</Button>
          </SettingsRow>
        )}
      </SettingsSection>
    );
  }
  if (encrypted === undefined) return null;
  return encrypted && !encrypting
    ? <EncryptedVaultSecurity vaultId={vaultId} onBlockClose={onBlockClose} />
    : <EncryptSection vaultId={vaultId} onBlockClose={onBlockClose} onStarted={() => setEncrypting(true)} onFinished={() => setEncrypting(false)} />;
}

/** The section's value: encrypted or not, or locked. */
export function SecurityValue({ vaultId, vaultOpen }: CockpitVaultProps) {
  const { t } = useTranslation();
  const encrypted = useVaultKeyStore((s) => s.encrypted[vaultId]);
  const closedEncrypted = useClosedVaultEncrypted(vaultId, vaultOpen);
  if (!vaultId) return null;
  if (!vaultOpen) {
    if (closedEncrypted === undefined) return null;
    return <>{t(closedEncrypted ? 'security.stateLocked' : 'security.statePlain')}</>;
  }
  if (encrypted === undefined) return null;
  return <>{t(encrypted ? 'security.stateEncrypted' : 'security.statePlain')}</>;
}

/**
 * Whether a vault that is not open has a password — asked of the vault's
 * folder, since the gate only knows the vaults it opened. `undefined` while
 * asking, and for an open vault (the gate's answer applies there).
 */
function useClosedVaultEncrypted(vaultId: string, vaultOpen: boolean): boolean | undefined {
  const [answer, setAnswer] = useState<{ vaultId: string; encrypted: boolean } | null>(null);
  useEffect(() => {
    if (!vaultId || vaultOpen) return;
    let live = true;
    vaultKeyStatus(vaultId).then(
      (status) => { if (live) setAnswer({ vaultId, encrypted: status.encrypted }); },
      // Unreadable: the old answer — locked — keeps its Unlock, which then says why.
      () => { if (live) setAnswer({ vaultId, encrypted: true }); },
    );
    return () => { live = false; };
  }, [vaultId, vaultOpen]);
  return !vaultOpen && answer?.vaultId === vaultId ? answer.encrypted : undefined;
}

/**
 * Keeps the section open while `holding` — and the vault from locking itself
 * meanwhile: the lock would take an unconfirmed recovery key away unseen.
 */
function useHoldOpen(holding: boolean, onBlockClose: (blocked: boolean) => void) {
  useEffect(() => {
    onBlockClose(holding);
    const release = holding ? holdAutoLock() : undefined;
    return () => {
      release?.();
      onBlockClose(false);
    };
  }, [holding, onBlockClose]);
}

/** A run's new recovery key, shown until the user confirms it is stored. */
function NewRecoveryKey({ recoveryKey, doneText, reopenFailed, onDone }: {
  recoveryKey: string;
  doneText: string;
  reopenFailed: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [stored, setStored] = useState(false);
  return (
    <div className="space-y-4">
      <SettingsStatus tone="success">{doneText}</SettingsStatus>
      {reopenFailed && <SettingsStatus tone="error">{t('security.reopenFailed')}</SettingsStatus>}
      <RecoveryKeyBox recoveryKey={recoveryKey} stored={stored} onStoredChange={setStored} />
      <div className="flex justify-end">
        <Button tone="jade" disabled={!stored} onClick={onDone}>{t('vaultKey.done')}</Button>
      </div>
    </div>
  );
}

/**
 * A plain vault: encrypt it with a password, for good. Ends on the new
 * recovery key; after "Done" the page shows the encrypted vault's sections.
 */
function EncryptSection({ vaultId, onBlockClose, onStarted, onFinished }: {
  vaultId: string;
  onBlockClose: (blocked: boolean) => void;
  /** Before the run: from here on the page stays on this section. */
  onStarted: () => void;
  /** After "Done", or when the run failed. */
  onFinished: () => void;
}) {
  const { t } = useTranslation();
  const encryptActive = useVaultStore((s) => s.encryptActive);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [reopenFailed, setReopenFailed] = useState(false);
  useHoldOpen(busy || Boolean(recoveryKey), onBlockClose);

  async function submit() {
    if (busy) return;
    const problem = newPasswordProblem(t, password, repeat);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError('');
    onStarted();
    try {
      const result = await encryptActive(password);
      if (!result) { onFinished(); return; }
      setRecoveryKey(result.recoveryKey);
      setReopenFailed(Boolean(result.reopenFailed));
      setPassword('');
      setRepeat('');
    } catch (err) {
      onFinished();
      setError(keyErrorText(t, err, 'security.encryptFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    // Once encrypted, "this vault is not encrypted" would be wrong above the recovery key.
    <SettingsSection title={t('security.encryptTitle')} description={recoveryKey ? undefined : t('security.encryptHint')}>
      <SettingsCardBody>
        {recoveryKey ? (
          <NewRecoveryKey recoveryKey={recoveryKey} doneText={t('security.encrypted')} reopenFailed={reopenFailed} onDone={onFinished} />
        ) : (
          <div className="space-y-4">
            <div className="settings-key-fields">
              <NewPasswordFields
                t={t}
                password={password}
                repeat={repeat}
                onPassword={setPassword}
                onRepeat={setRepeat}
                disabled={busy}
                autoFocus={false}
                onSubmit={submit}
              />
            </div>
            <p className="text-xs text-secondary">{t('security.encryptOldBackups')}</p>
            {error && <SettingsStatus tone="error">{error}</SettingsStatus>}
            <ReencryptProgressLine vaultId={vaultId} active={busy} />
            <div className="flex justify-end">
              <Button tone="jade" disabled={busy || !password} onClick={submit}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                {t('security.encryptSubmit')}
              </Button>
            </div>
          </div>
        )}
      </SettingsCardBody>
    </SettingsSection>
  );
}

/** The catalog's security settings this page draws among the access rows — the lock after a while without input. */
const ACCESS_ROWS = settingsInSection('security').filter((def) => def.drawnBy === 'section');

/** An encrypted vault: remember on this device, lock, lock by itself, change password. */
function EncryptedVaultSecurity({ vaultId, onBlockClose }: {
  vaultId: string;
  onBlockClose: (blocked: boolean) => void;
}) {
  const { t } = useTranslation();
  const changePassword = useVaultStore((s) => s.changePassword);
  const lockActive = useVaultStore((s) => s.lockActive);

  const [keychain, setKeychain] = useState(true);
  const [remembered, setRemembered] = useState(false);
  const [rememberError, setRememberError] = useState(false);
  const [rememberBusy, setRememberBusy] = useState(false);

  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [reopenFailed, setReopenFailed] = useState(false);

  useEffect(() => {
    let live = true;
    keychainAvailable().then((available) => { if (live) setKeychain(available); }, () => {});
    return () => { live = false; };
  }, []);

  // Locking ends "remember on this device" and unlocking may set it again; a
  // lock takes this page down (`AppShell` draws only the frame while locked),
  // so it reads the switch afresh whenever it is built.
  useEffect(() => {
    let live = true;
    isVaultRemembered(vaultId).then((value) => { if (live) setRemembered(value); }, () => {});
    return () => { live = false; };
  }, [vaultId]);

  // The section must not be left during re-encryption nor with an unsaved
  // recovery key.
  const holding = busy || Boolean(recoveryKey);
  useHoldOpen(holding, onBlockClose);

  async function toggleRemember(next: boolean) {
    setRememberBusy(true);
    setRememberError(false);
    try {
      const now = await setVaultRemembered(vaultId, next);
      setRemembered(now);
      setRememberError(now !== next);
    } catch (err) {
      console.error('[security] remember', err);
      setRememberError(true);
    } finally {
      setRememberBusy(false);
    }
  }

  async function submitPassword() {
    if (busy || !current) return;
    const problem = newPasswordProblem(t, password, repeat);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError('');
    try {
      const result = await changePassword(current, password);
      if (!result) return;
      setRecoveryKey(result.recoveryKey);
      setRemembered(result.remembered);
      setReopenFailed(Boolean(result.reopenFailed));
      setCurrent('');
      setPassword('');
      setRepeat('');
    } catch (err) {
      setError(keyErrorText(t, err, 'security.changeFailed'));
    } finally {
      setBusy(false);
    }
  }

  function finishRecovery() {
    setRecoveryKey('');
    setReopenFailed(false);
  }

  return (
    <>
      <SettingsSection title={t('security.access')}>
        <SettingsRow
          icon={Smartphone}
          label={t('vaultKey.remember')}
          help={`${t('security.rememberHint')} ${t('security.rememberTooltip')}`}
          htmlFor="security-remember"
        >
          <Switch
            id="security-remember"
            checked={keychain && remembered}
            disabled={!keychain || rememberBusy}
            title={keychain ? undefined : t('vaultKey.rememberUnavailable')}
            onChange={(next) => void toggleRemember(next)}
          />
        </SettingsRow>
        {(!keychain || rememberError) && (
          <SettingsCardBody>
            <SettingsStatus tone={rememberError ? 'error' : 'muted'}>
              {t(rememberError ? 'security.rememberError' : 'vaultKey.rememberUnavailable')}
            </SettingsStatus>
          </SettingsCardBody>
        )}
        <SettingsRow icon={Lock} label={t('security.lockTitle')} help={t('security.lockHint')}>
          <Button
            tone="neutral"
            title={t('security.lockTooltip')}
            disabled={holding || rememberBusy}
            onClick={() => void lockActive()}
          >
            <Lock size={14} />
            {t('security.lock')}
          </Button>
        </SettingsRow>
        {ACCESS_ROWS.map((def) => <SettingRow key={def.key} def={def} />)}
      </SettingsSection>

      <SettingsSection title={t('security.changeTitle')} description={`${t('security.changeHint')} ${t('security.changeTooltip')}`}>
        <SettingsCardBody>
          {recoveryKey ? (
            <NewRecoveryKey recoveryKey={recoveryKey} doneText={t('security.changed')} reopenFailed={reopenFailed} onDone={finishRecovery} />
          ) : (
            <div className="space-y-4">
              <div className="settings-key-fields">
                <KeyField label={t('security.currentPassword')}>
                  <input
                    type="password"
                    autoComplete="current-password"
                    title={t('security.currentPasswordTooltip')}
                    className="input-field settings-field"
                    value={current}
                    disabled={busy}
                    onChange={(e) => setCurrent(e.target.value)}
                    onKeyDown={onEnter(submitPassword)}
                  />
                </KeyField>
                <NewPasswordFields
                  t={t}
                  password={password}
                  repeat={repeat}
                  onPassword={setPassword}
                  onRepeat={setRepeat}
                  disabled={busy}
                  autoFocus={false}
                  onSubmit={submitPassword}
                />
              </div>
              {error && <SettingsStatus tone="error">{error}</SettingsStatus>}
              <ReencryptProgressLine vaultId={vaultId} active={busy} />
              <div className="flex justify-end">
                <Button
                  tone="jade"
                  disabled={busy || !current || !password}
                  onClick={submitPassword}
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
                  {t('security.changeSubmit')}
                </Button>
              </div>
            </div>
          )}
        </SettingsCardBody>
      </SettingsSection>
    </>
  );
}
