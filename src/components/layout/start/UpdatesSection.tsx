import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link2, RefreshCw, Sparkles, Tag } from '../../../lib/emeraldIconSet';
import SettingsSection, { SettingsCardBody, SettingsRow, SettingsStatus } from '../settings/SettingsSection';
import { Switch } from '../../ui/Switch';
import StartUpdates from './StartUpdates';
import StartUpdateSource from './StartUpdateSource';
import { asUpdateError, setUpdateSettings, updateSettings } from '../../../lib/updates';
import packageJson from '../../../../package.json';
import type { SectionContentProps } from '../settings/settingViews';

/**
 * The updates section (APP → Updates): the installed version, the check with
 * its result and the install, whether the app looks on start, and where the
 * updates come from — the installation's own (`{appDataDir}/update.json`,
 * `updates.rs`). Only where they are shown lives here; checking, the signature
 * and the source's rules stay with the updater. The rows' `setting` keys are
 * the ones the catalog lists for the search (`SECTION_ROWS`).
 */
export default function UpdatesSection({ onBlockClose }: SectionContentProps) {
  const { t } = useTranslation();
  // As `update.json` says: the source saved, and the check on start.
  const [savedEndpoint, setSavedEndpoint] = useState<string | null>(null);
  const [autoCheck, setAutoCheck] = useState(true);
  const [autoCheckFailed, setAutoCheckFailed] = useState(false);
  // A changed source drops the check's result: counted, so the check hears of each change.
  const [sourceChanges, setSourceChanges] = useState(0);

  useEffect(() => {
    updateSettings()
      .then((s) => { setSavedEndpoint(s.endpoint); setAutoCheck(s.auto_check); })
      .catch((e: unknown) => console.error('[updates] settings failed:', e));
  }, []);

  async function toggleAutoCheck(next: boolean) {
    if (savedEndpoint === null) return;
    setAutoCheckFailed(false);
    try {
      const saved = await setUpdateSettings(savedEndpoint, next);
      setAutoCheck(saved.auto_check);
    } catch (e: unknown) {
      console.error('[updates] saving the check on start failed:', asUpdateError(e).detail);
      setAutoCheckFailed(true);
    }
  }

  return (
    <>
      <SettingsSection>
        <SettingsRow icon={Tag} label={t('settings.installedVersion')} setting="updates.version">
          <span className="text-xs text-secondary">{packageJson.version}</span>
        </SettingsRow>
        <SettingsRow icon={Sparkles} label={t('settings.updateCheckLabel')} help={t('settings.updateCheckHint')} setting="updates.check">
          <StartUpdates sourceChanges={sourceChanges} onBlockClose={onBlockClose} />
        </SettingsRow>
        <SettingsRow icon={RefreshCw} label={t('settings.updateAutoCheck')} help={t('settings.updateAutoCheckHint')} htmlFor="updates-auto-check" setting="updates.autoCheck">
          <Switch
            id="updates-auto-check"
            checked={autoCheck}
            disabled={savedEndpoint === null}
            onChange={(next) => void toggleAutoCheck(next)}
          />
        </SettingsRow>
        {autoCheckFailed && (
          <SettingsCardBody>
            <SettingsStatus tone="error">{t('settings.updateErrorWrite')}</SettingsStatus>
          </SettingsCardBody>
        )}
      </SettingsSection>
      <SettingsSection title={t('settings.updateSource')}>
        <SettingsRow icon={Link2} label={t('start.updateServer')} help={t('settings.updateSourceHint')} wide setting="updates.source">
          {savedEndpoint !== null && (
            <StartUpdateSource
              savedEndpoint={savedEndpoint}
              autoCheck={autoCheck}
              onSaved={(endpoint) => {
                if (endpoint !== savedEndpoint) setSourceChanges((n) => n + 1);
                setSavedEndpoint(endpoint);
              }}
            />
          )}
        </SettingsRow>
      </SettingsSection>
    </>
  );
}
