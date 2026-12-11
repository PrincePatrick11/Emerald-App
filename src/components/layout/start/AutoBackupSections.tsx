import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarClock, CalendarDays, ChevronRight, DatabaseBackup, Folder, History, Layers, MonitorOff } from 'lucide-react';
import Button from '../../ui/Button';
import SegmentedControl from '../../ui/SegmentedControl';
import { Switch } from '../../ui/Switch';
import { VaultLocationRow } from '../PickerRows';
import SettingsSection, { SettingsCardBody, SettingsRow, SettingsStatus } from '../settings/SettingsSection';
import type { SectionContentProps } from '../settings/settingViews';
import {
  backUpNow, pickAutoBackupDir, refreshAutoBackup, resetAutoBackupDir, saveAutoBackupSettings, setAutoBackupBackground,
} from '../../../lib/autoBackup';
import { formatIsoDate, formatTimeDistance, formatWeekday, weekdaysInLocaleOrder } from '../../../lib/formatDate';
import {
  BACKUP_INTERVAL_OPTIONS, BACKUP_KEEP_OPTIONS, useAutoBackupStore,
  type AutoBackupError, type AutoBackupSettings, type BackupInterval, type VaultBackupStatus,
} from '../../../store/autoBackupStore';
import type { Translate } from '../../../lib/settings/define';
import { openSettingsPage } from '../../../store/vaultPickerStore';
import { useVaultStore } from '../../../store/vaultStore';

const INTERVAL_LABEL_KEYS: Record<BackupInterval, string> = {
  daily: 'autoBackup.daily',
  weekly: 'autoBackup.weekly',
  monthly: 'autoBackup.monthly',
};

const INTERVAL_HINT_KEYS: Record<BackupInterval, string> = {
  daily: 'autoBackup.dailyHint',
  weekly: 'autoBackup.weeklyHint',
  monthly: 'autoBackup.monthlyHint',
};

const ERROR_KEYS: Record<AutoBackupError, string> = {
  dirMissing: 'autoBackup.errorDirMissing',
  vaultMissing: 'autoBackup.errorVaultMissing',
  interrupted: 'autoBackup.errorInterrupted',
  keyMissing: 'autoBackup.errorKeyMissing',
  tampered: 'autoBackup.errorTampered',
  marksUnreadable: 'autoBackup.errorMarksUnreadable',
  failed: 'autoBackup.errorFailed',
};

const FAILED_KEYS = {
  save: 'autoBackup.errorSave',
  folder: 'autoBackup.errorFolder',
  backgroundOn: 'autoBackup.errorBackgroundOn',
  backgroundOff: 'autoBackup.errorBackgroundOff',
} as const;

/** At most this many bars: with "keep all" a bar per backup would soon run out of the card. */
const MAX_BARS = 30;

/** Settings and status, read once when a part of the backup shows. */
function useAutoBackup() {
  useEffect(() => {
    refreshAutoBackup().catch((e: unknown) => console.error('[auto-backup] status failed', e));
  }, []);
  return {
    settings: useAutoBackupStore((s) => s.settings),
    statuses: useAutoBackupStore((s) => s.statuses),
  };
}

/** "Every Monday", "Daily", "Monthly". */
function intervalText(t: Translate, settings: AutoBackupSettings): string {
  return settings.interval === 'weekly'
    ? t('autoBackup.everyWeekday', { day: formatWeekday(settings.weekday, 'long') })
    : t(INTERVAL_LABEL_KEYS[settings.interval]);
}

/** A vault's newest backup, or what went wrong with it. */
function statusText(t: Translate, status: VaultBackupStatus | undefined): string {
  if (status?.error) return t(ERROR_KEYS[status.error]);
  return status?.newest ? t('autoBackup.last', { date: formatIsoDate(status.newest) }) : t('autoBackup.none');
}

/** "Back up now" for one vault; busy while its backup is asked for or running. */
function BackUpNowButton({ vaultId }: { vaultId: string }) {
  const { t } = useTranslation();
  const pending = useAutoBackupStore((s) => s.requested.includes(vaultId) || Boolean(s.statuses[vaultId]?.running));
  return (
    <Button variant="secondary" className="shrink-0" disabled={pending} onClick={() => void backUpNow(vaultId)} title={t('autoBackup.nowHint')}>
      <DatabaseBackup size={14} />
      {pending ? t('autoBackup.running') : t('autoBackup.now')}
    </Button>
  );
}

/**
 * The vault's backup page (VAULT → Backup): whether this vault is backed up,
 * and — when it is — the plan's rhythm with the way to change it, its newest
 * backup or what went wrong, "Back up now", and a bar per kept backup, the
 * slots of the ones still to come in grey. The plan itself is shared by every
 * vault and set under General (`BackupPlan`).
 */
export function VaultBackup({ vaultId }: SectionContentProps) {
  const { t } = useTranslation();
  const { settings, statuses } = useAutoBackup();
  const [failed, setFailed] = useState(false);
  if (!settings) return null;
  const status = statuses[vaultId];
  const on = settings.vaults.includes(vaultId);
  const count = status?.count ?? 0;
  // With "keep all" the bars are just the backups there are — up to a limit.
  const slots = Math.min(settings.keep ?? Math.max(count, 1), MAX_BARS);
  const kept = Math.min(count, slots);
  const id = 'auto-backup-this-vault';
  // Beside "Last backup" its date alone; an error or "none yet" as they are.
  const lastText = status?.newest && !status.error ? formatIsoDate(status.newest) : statusText(t, status);

  // Flips the vault in the setting as it stands when the save runs, not as
  // the last render showed it: two clicks within one save still cancel out.
  function toggle() {
    setFailed(false);
    saveAutoBackupSettings((current) => ({
      vaults: current.vaults.includes(vaultId) ? current.vaults.filter((v) => v !== vaultId) : [...current.vaults, vaultId],
    })).catch((e: unknown) => {
      console.error('[auto-backup] changing the setting failed', e);
      setFailed(true);
    });
  }

  return (
    <>
      <SettingsSection>
        <SettingsRow icon={DatabaseBackup} label={t('autoBackup.thisVault')} help={t('autoBackup.hint')} htmlFor={id}>
          <Switch id={id} checked={on} onChange={toggle} />
        </SettingsRow>
        {failed && (
          <SettingsCardBody>
            <SettingsStatus tone="error">{t(FAILED_KEYS.save)}</SettingsStatus>
          </SettingsCardBody>
        )}
      </SettingsSection>

      {on ? (
        <SettingsSection title={t('autoBackup.state')}>
          <SettingsRow icon={CalendarClock} label={t('autoBackup.rhythm')}>
            <span className="flex items-center gap-3">
              <span className="text-xs text-secondary">{intervalText(t, settings)}</span>
              <button type="button" className="start-foot-action" onClick={() => openSettingsPage('backupPlan')}>
                {t('autoBackup.changePlan')}
                <ChevronRight size={12} />
              </button>
            </span>
          </SettingsRow>
          <SettingsRow icon={History} label={t('autoBackup.lastLabel')}>
            <span className="flex items-center gap-3 min-w-0">
              <span className={`text-xs truncate max-w-[18rem] ${status?.error ? 'text-danger' : 'text-subtle'}`} title={lastText}>
                {lastText}
              </span>
              <BackUpNowButton vaultId={vaultId} />
            </span>
          </SettingsRow>
          <SettingsCardBody>
            <div className="start-backup-bars" aria-hidden>
              {Array.from({ length: slots }, (_, i) => (
                <span key={i} className={i < kept ? 'start-backup-bar-on' : undefined} />
              ))}
            </div>
            <p className="start-backup-count">
              {settings.keep === null
                ? t('autoBackup.keptAll', { n: count })
                : t('autoBackup.kept', { n: kept, keep: settings.keep })}
            </p>
          </SettingsCardBody>
        </SettingsSection>
      ) : null}
    </>
  );
}

/**
 * The backup plan (APP → General): how often, which weekday, how many are
 * kept, where to, and whether also while the app is closed — once for every
 * vault that is backed up (each switches it on on its own backup page). It
 * belongs to the installation (`auto-backup.json`) and runs as long as the app
 * does (`auto_backup.rs`) — and, switched on, also while it is closed
 * (`background_backup.rs`).
 */
export function BackupPlan() {
  const { t } = useTranslation();
  const { settings, statuses } = useAutoBackup();
  const vaults = useVaultStore((s) => s.vaults);
  const [failed, setFailed] = useState<keyof typeof FAILED_KEYS | null>(null);
  const [switching, setSwitching] = useState(false);

  async function run(kind: NonNullable<typeof failed>, change: () => Promise<unknown>) {
    setFailed(null);
    try {
      await change();
    } catch (e) {
      console.error('[auto-backup] changing the setting failed', e);
      setFailed(kind);
    }
  }

  if (!settings) return null;
  // The last action's failure; without one, a problem the background task left.
  const backgroundFailure = settings.backgroundProblem
    ? (settings.backgroundProblem === 'installFailed' ? 'backgroundOn' : 'backgroundOff')
    : null;
  const failure = failed ?? backgroundFailure;
  // Every backed-up vault whose last run failed: each vault's own page shows
  // only its own, so the others' would be seen nowhere but here.
  const chosen = new Set(settings.vaults);
  const vaultFailures = vaults.flatMap((v) => {
    const error = chosen.has(v.id) ? statuses[v.id]?.error : null;
    return error ? [{ id: v.id, text: t('autoBackup.vaultFailed', { name: v.name, error: t(ERROR_KEYS[error]) }) }] : [];
  });

  return (
    // The section's heading names the plan and its "?" says what it applies to.
    <SettingsSection>
      <SettingsRow icon={CalendarClock} label={t('autoBackup.interval')} help={t('autoBackup.intervalHint')} setting="backupPlan.interval">
        <SegmentedControl
          ariaLabel={t('autoBackup.interval')}
          options={BACKUP_INTERVAL_OPTIONS.map((interval) => ({
            value: interval, label: t(INTERVAL_LABEL_KEYS[interval]), title: t(INTERVAL_HINT_KEYS[interval]),
          }))}
          value={settings.interval}
          onChange={(interval) => void run('save', () => saveAutoBackupSettings(() => ({ interval })))}
        />
      </SettingsRow>
      {/* The weekday belongs to "Weekly" and only shows with it. */}
      {settings.interval === 'weekly' && (
        <SettingsRow icon={CalendarDays} label={t('autoBackup.weekday')} help={t('autoBackup.weekdayHint')} setting="backupPlan.weekday">
          <SegmentedControl
            ariaLabel={t('autoBackup.weekday')}
            options={weekdaysInLocaleOrder().map((day) => ({
              value: day, label: formatWeekday(day, 'short'), title: formatWeekday(day, 'long'),
            }))}
            value={settings.weekday}
            onChange={(weekday) => void run('save', () => saveAutoBackupSettings(() => ({ weekday })))}
          />
        </SettingsRow>
      )}
      <SettingsRow icon={Layers} label={t('autoBackup.keep')} help={t('autoBackup.keepHint')} setting="backupPlan.keep">
        <SegmentedControl
          ariaLabel={t('autoBackup.keep')}
          // Segments carry an index: "all" is `null`.
          options={BACKUP_KEEP_OPTIONS.map((keep, index) => ({ value: index, label: keep === null ? t('autoBackup.keepAll') : String(keep) }))}
          value={BACKUP_KEEP_OPTIONS.indexOf(settings.keep)}
          onChange={(index) => void run('save', () => saveAutoBackupSettings(() => ({ keep: BACKUP_KEEP_OPTIONS[index] })))}
        />
      </SettingsRow>
      <SettingsRow icon={Folder} label={t('autoBackup.folder')} help={t(settings.customDir ? 'autoBackup.folderHint' : 'autoBackup.folderTip')} setting="backupPlan.folder">
        <VaultLocationRow
          inline
          target={settings.customDir ?? t('autoBackup.ownFolder')}
          customPath={settings.customDir}
          onPickFolder={() => void run('folder', pickAutoBackupDir)}
          onResetFolder={() => void run('folder', resetAutoBackupDir)}
        />
      </SettingsRow>
      {settings.dirMissing && (
        <SettingsCardBody>
          <SettingsStatus tone="error">{t('autoBackup.errorDirMissing')}</SettingsStatus>
        </SettingsCardBody>
      )}
      {/* Not on Linux: there is no task to start it. */}
      {settings.backgroundSupported && (
        <SettingsRow icon={MonitorOff} label={t('autoBackup.background')} help={t('autoBackup.backgroundHint')} htmlFor="auto-backup-background" setting="backupPlan.background">
          <span className="flex items-center gap-3">
            {settings.background && settings.backgroundLastRun && (
              <span className="text-xs text-subtle">
                {t('autoBackup.backgroundLastRun', { time: formatTimeDistance(settings.backgroundLastRun) })}
              </span>
            )}
            <Switch
              id="auto-backup-background"
              checked={settings.background}
              disabled={switching}
              onChange={(next) => {
                setSwitching(true);
                void run(next ? 'backgroundOn' : 'backgroundOff', () => setAutoBackupBackground(next))
                  .finally(() => setSwitching(false));
              }}
            />
          </span>
        </SettingsRow>
      )}
      {failure && (
        <SettingsCardBody>
          <SettingsStatus tone="error">{t(FAILED_KEYS[failure])}</SettingsStatus>
        </SettingsCardBody>
      )}
      {vaultFailures.length > 0 && (
        <SettingsCardBody>
          {vaultFailures.map((f) => <SettingsStatus key={f.id} tone="error">{f.text}</SettingsStatus>)}
        </SettingsCardBody>
      )}
    </SettingsSection>
  );
}
