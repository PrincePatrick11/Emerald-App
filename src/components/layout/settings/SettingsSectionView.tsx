import { useTranslation } from 'react-i18next';
import { settingsInSection, SETTINGS_SECTIONS } from '../../../lib/settings/catalog';
import SettingRow from './SettingRow';
import SettingsSection from './SettingsSection';
import { SECTION_CONTENT, type SectionContentProps } from './settingViews';

type Section = (typeof SETTINGS_SECTIONS)[number];

/**
 * One section of the settings: its rows from the catalog under the section's
 * heading, then — for a section with content of its own — that content.
 */
export default function SettingsSectionView({ section, ...contentProps }: { section: Section } & SectionContentProps) {
  const { t } = useTranslation();
  const rows = settingsInSection(section.id).filter((def) => def.kind !== 'own');
  const Own = 'own' in section && section.own ? SECTION_CONTENT[section.id] : null;
  const Icon = section.icon;

  return (
    <>
      {rows.length > 0 && (
        <SettingsSection
          icon={<Icon size={14} />}
          title={t(section.labelKey)}
          description={'helpKey' in section ? t(section.helpKey) : undefined}
        >
          <div>
            {rows.map((def) => <SettingRow key={def.key} def={def} />)}
          </div>
        </SettingsSection>
      )}
      {Own && <Own {...contentProps} />}
    </>
  );
}
