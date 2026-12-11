import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarClock, CalendarDays, ChevronRight, DatabaseBackup, Folder, Layers, MonitorOff } from 'lucide-react';
import Button from '../../ui/Button';
import SegmentedControl from '../../ui/SegmentedControl';
import { Switch } from '../../ui/Switch';
import { VaultLocationRow } from '../PickerRows';
import { VaultSign, vaultColorStyle } from '../../ui/VaultSign';
import SettingsSection, { SettingsCardBody, SettingsRow, SettingsStatus } from '../settings/SettingsSection';
import StartSection from './StartSection';
import { BACKUP_PAGE } from './cockpitPages';
import {
  backUpNow, pickAutoBackupDir, refreshAutoBackup, resetAutoBackupDir, saveAutoBackupSettings, setAutoBackupBackground,
} from '../../../lib/autoBackup';
import { formatIsoDateLong, formatTimeDistance, formatWeekday, weekdaysInLocaleOrder } from '../../../lib/formatDate';
import {
  BACKUP_INTERVAL_OPTIONS, BACKUP_KEEP_OPTIONS, useAutoBackupStore,
  type AutoBackupError, type AutoBackupSettings, type BackupInterval, type VaultBackupStatus,
} from '../../../store/autoBackupStore';
import { useVaultStore } from '../../../store/vaultStore';
import type { Translate } from '../../../lib/settings/define';
import { openCockpitPage } from '../../../store/vaultPickerStore';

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
  return status?.newest ? t('autoBackup.last', { date: formatIsoDateLong(status.newest) }) : t('autoBackup.none');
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
 * The cockpit's backup card, for the vault the cockpit shows: how often, its
 * newest backup, "Back up now", and a bar per kept backup — the slots of the
 * ones still to come in grey. Its foot opens the backup page; a vault that is
 * not backed up gets the way there.
 */
export function StartBackupCard({ vaultId }: { vaultId: string }) {
  const { t } = useTranslation();
  const { settings, statuses } = useAutoBackup();
  if (!settings) return null;
  const status = statuses[vaultId];
  const on = Boolean(vaultId) && settings.vaults.includes(vaultId);
  const count = status?.count ?? 0;
  // With "keep all" the bars are just the backups there are — up to a limit.
  const slots = Math.min(settings.keep ?? Math.max(count, 1), MAX_BARS);
  const kept = Math.min(count, slots);

  return (
    <StartSection id="start-backup-heading" icon={<BACKUP_PAGE.icon size={12} />} label={t(BACKUP_PAGE.labelKey)}>
      <div className="cockpit-card">
        {on ? (
          <>
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-primary truncate">{intervalText(t, settings)}</p>
                <p className={`text-xs truncate ${status?.error ? 'text-danger' : 'text-muted'}`} title={statusText(t, status)}>
                  {statusText(t, status)}
                </p>
              </div>
              <BackUpNowButton vaultId={vaultId} />
            </div>
            <div className="start-backup-bars" aria-hidden>
              {Array.from({ length: slots }, (_, i) => (
                <span key={i} className={i < kept ? 'start-backup-bar-on' : undefined} />
              ))}
            </div>
            <button type="button" className="start-backup-foot" onClick={() => openCockpitPage(BACKUP_PAGE.id)}>
              <span>
                {settings.keep === null
                  ? t('autoBackup.keptAll', { n: count })
                  : t('autoBackup.kept', { n: kept, keep: settings.keep })}
              </span>
              <ChevronRight size={14} />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-3">
            <p className="flex-1 min-w-0 text-sm text-muted">{t('autoBackup.off')}</p>
            <Button variant="secondary" className="shrink-0" onClick={() => openCockpitPage(BACKUP_PAGE.id)}>
              {t('autoBackup.setUp')}
            </Button>
          </div>
        )}
      </div>
    </StartSection>
  );
}

/**
 * The backup page: which vaults, how often, how many are kept, where to —
 * once for all of them. It belongs to the installation and runs as long as
 * the app does (`auto_backup.rs`) — and, switched on, also while it is closed
 * (`background_backup.rs`); here it is set, and each vault shows its newest
 * backup or what went wrong.
 */
export default function StartAutoBackup() {
  const { t } = useTranslation();
  const vaults = useVaultStore((s) => s.vaults);
  const { settings, statuses } = useAutoBackup();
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
  const chosen = new Set(settings.vaults);
  // The last action's failure; without one, a problem the background task left.
  const backgroundFailure = settings.backgroundProblem
    ? (settings.backgroundProblem === 'installFailed' ? 'backgroundOn' : 'backgroundOff')
    : null;
  const failure = failed ?? backgroundFailure;

  // Flips the vault in the setting as it stands when the save runs, not as
  // the last render showed it: two clicks within one save still cancel out.
  function toggleVault(id: string) {
    void run('save', () => saveAutoBackupSettings((current) => ({
      vaults: current.vaults.includes(id) ? current.vaults.filter((v) => v !== id) : [...current.vaults, id],
    })));
  }

  return (
    <>
      <SettingsSection title={t('autoBackup.vaults')} description={t('autoBackup.hint')}>
        {vaults.map((vault) => {
          const status = statuses[vault.id];
          const on = chosen.has(vault.id);
          const id = `auto-backup-${vault.id}`;
          return (
            // The vault's sign in its colour, as on its tile in the cockpit.
            <SettingsRow
              key={vault.id}
              label={(
                <span className="inline-flex items-center gap-3 min-w-0" style={vaultColorStyle(vault.color)}>
                  <VaultSign symbol={vault.symbol} size={16} className="shrink-0 text-[color:var(--vault-color)]" />
                  <span className="truncate">{vault.name}</span>
                </span>
              )}
              htmlFor={id}
            >
              <span className="flex items-center gap-3 min-w-0">
                {on && (
                  <>
                    <span className={`text-xs truncate max-w-[16rem] ${status?.error ? 'text-danger' : 'text-subtle'}`} title={statusText(t, status)}>
                      {statusText(t, status)}
                    </span>
                    <BackUpNowButton vaultId={vault.id} />
                  </>
                )}
                <Switch id={id} checked={on} onChange={() => toggleVault(vault.id)} />
              </span>
            </SettingsRow>
          );
        })}
      </SettingsSection>

      <SettingsSection title={t('autoBackup.plan')}>
        <SettingsRow icon={CalendarClock} label={t('autoBackup.interval')}>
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
          <SettingsRow icon={CalendarDays} label={t('autoBackup.weekday')}>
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
        <SettingsRow icon={Layers} label={t('autoBackup.keep')} help={t('autoBackup.keepHint')}>
          <SegmentedControl
            ariaLabel={t('autoBackup.keep')}
            // Segments carry an index: "all" is `null`.
            options={BACKUP_KEEP_OPTIONS.map((keep, index) => ({ value: index, label: keep === null ? t('autoBackup.keepAll') : String(keep) }))}
            value={BACKUP_KEEP_OPTIONS.indexOf(settings.keep)}
            onChange={(index) => void run('save', () => saveAutoBackupSettings(() => ({ keep: BACKUP_KEEP_OPTIONS[index] })))}
          />
        </SettingsRow>
        <SettingsRow icon={Folder} label={t('autoBackup.folder')} help={settings.customDir ? undefined : t('autoBackup.folderTip')}>
          <VaultLocationRow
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
          <SettingsRow icon={MonitorOff} label={t('autoBackup.background')} help={t('autoBackup.backgroundHint')} htmlFor="auto-backup-background">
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
      </SettingsSection>
    </>
  );
}
