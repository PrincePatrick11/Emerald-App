import { useTranslation } from 'react-i18next';
import { Languages } from '../../../lib/emeraldIconSet';
import SettingsSection, { SettingsRow } from '../settings/SettingsSection';
import FieldDropdown from '../../ui/FieldDropdown';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../../../i18n';
import { useDeviceStore } from '../../../store/deviceStore';

/** One flag per language: English as the United Kingdom's. Windows draws
 *  flag emoji as their two letters, which still tells them apart. */
const FLAGS: Record<AppLanguage, string> = { en: '🇬🇧', de: '🇩🇪', es: '🇪🇸', fr: '🇫🇷' };

const OPTIONS = LANGUAGE_OPTIONS.map(({ code, label }) => ({ value: code, label, emoji: FLAGS[code] }));

/** The language of this installation (`deviceStore`): the flag and name of the chosen one, the others in a menu. */
export default function StartLanguage() {
  const { t } = useTranslation();
  const language = useDeviceStore((s) => s.settings.language);
  const setLanguage = useDeviceStore((s) => s.setLanguage);

  return (
    <div className="w-56">
      <FieldDropdown<AppLanguage>
        variant="settings"
        value={language}
        options={OPTIONS}
        onChange={setLanguage}
        align="right"
        ariaLabel={t('settings.language')}
      />
    </div>
  );
}

/** General's first card (`SECTION_INTRO`): the language, above date and time, which follow it by default. */
export function LanguageCard() {
  const { t } = useTranslation();
  return (
    // No card title: it would only repeat the row's name.
    <SettingsSection>
      <SettingsRow icon={Languages} label={t('settings.language')} help={t('settings.languageHint')} setting="language">
        <StartLanguage />
      </SettingsRow>
    </SettingsSection>
  );
}
