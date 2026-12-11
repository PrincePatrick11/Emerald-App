import { useTranslation } from 'react-i18next';
import { ChevronRight, SlidersHorizontal } from 'lucide-react';
import StartSection from './StartSection';
import { COCKPIT_SECTIONS, canOpenCockpitPage } from './cockpitPages';
import { SectionSummary } from '../settings/SettingsSectionView';
import { SettingsDescription } from '../settings/SettingsSection';
import { SECTION_SOON, type CockpitVaultProps } from '../settings/settingViews';
import { openCockpitPage } from '../../../store/vaultPickerStore';
/**
 * The cockpit's settings: one line per section — its icon, its name, what it
 * is set to in grey, an arrow — that opens the section in the cockpit. A
 * section a later version brings stands greyed out with that version.
 * With no vault left there is nothing to set here, and a line says so. While
 * vaults are listed but none is shown (its settings cannot be read, or not
 * before it is opened) the sections stand greyed out; so do those a shown
 * vault's unreadable file keeps shut — its Vault section still opens.
 */
export default function StartSettings({ settingsReadable = true, noVaults = false, ...vault }: CockpitVaultProps & {
  /** Whether the shown vault's settings file could be read — a section that needs it does not open otherwise. */
  settingsReadable?: boolean;
  /** No vault in the list at all. */
  noVaults?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <StartSection id="start-settings-heading" icon={<SlidersHorizontal size={12} />} label={t('nav.settings')}>
      {noVaults
        ? <SettingsDescription className="">{t('start.noVaultSettings')}</SettingsDescription>
        : <SectionLines settingsReadable={settingsReadable} {...vault} />}
    </StartSection>
  );
}

function SectionLines({ settingsReadable, ...vault }: CockpitVaultProps & { settingsReadable: boolean }) {
  const { t } = useTranslation();
  return (
    <ul className="cockpit-list">
      {COCKPIT_SECTIONS.map((section) => {
        const soon = SECTION_SOON[section.id];
        const openable = canOpenCockpitPage(section.id, Boolean(vault.vaultId), settingsReadable);
        const Icon = section.icon;
        return (
          <li key={section.id}>
            <button
              type="button"
              className="cockpit-list-item"
              data-section={section.id}
              disabled={!openable}
              onClick={() => openCockpitPage(section.id)}
            >
              <Icon size={16} className="cockpit-list-icon" />
              <span className="flex-1 min-w-0 truncate">{t(section.labelKey)}</span>
              <span className="cockpit-list-value">
                {soon
                  ? t('start.availableFrom', { version: soon })
                  : openable && <SectionSummary section={section} {...vault} />}
              </span>
              {!soon && <ChevronRight size={14} className="cockpit-list-chevron" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
