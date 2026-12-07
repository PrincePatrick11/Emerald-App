import { useTranslation } from 'react-i18next';
import { ChevronRight, SlidersHorizontal } from 'lucide-react';
import StartSection from './StartSection';
import { COCKPIT_SECTIONS, canOpenCockpitPage } from './cockpitPages';
import { isDeviceSection } from '../../../lib/settings/catalog';
import { SectionSummary } from '../settings/SettingsSectionView';
import { SECTION_SOON, type CockpitVaultProps } from '../settings/settingViews';
import { openCockpitPage } from '../../../store/vaultPickerStore';

/**
 * The cockpit's settings: one line per section — its icon, its name, what it
 * is set to in grey, an arrow — that opens the section in the cockpit. A
 * section a later version brings stands greyed out with that version.
 * Without a vault to set (none yet, or none that can be read) only the
 * sections of this installation's settings open; the others are shown but do not.
 */
export default function StartSettings(vault: CockpitVaultProps) {
  const { t } = useTranslation();
  return (
    <StartSection id="start-settings-heading" icon={<SlidersHorizontal size={12} />} label={t('nav.settings')}>
      <ul className="cockpit-list">
        {COCKPIT_SECTIONS.map((section) => {
          const soon = SECTION_SOON[section.id];
          const Icon = section.icon;
          return (
            <li key={section.id}>
              <button
                type="button"
                className="cockpit-list-item"
                data-section={section.id}
                disabled={!canOpenCockpitPage(section.id, Boolean(vault.vaultId))}
                onClick={() => openCockpitPage(section.id)}
              >
                <Icon size={16} className="cockpit-list-icon" />
                <span className="flex-1 min-w-0 truncate">{t(section.labelKey)}</span>
                <span className="cockpit-list-value">
                  {soon
                    ? t('start.availableFrom', { version: soon })
                    : (vault.vaultId || isDeviceSection(section.id)) && <SectionSummary section={section} {...vault} />}
                </span>
                {!soon && <ChevronRight size={14} className="cockpit-list-chevron" />}
              </button>
            </li>
          );
        })}
      </ul>
    </StartSection>
  );
}
