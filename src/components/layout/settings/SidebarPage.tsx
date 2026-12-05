import { useTranslation } from 'react-i18next';
import { ListOrdered } from 'lucide-react';
import { useSettingsStore } from '../../../store/settingsStore';
import { LEFT_LIST_LIMIT_OPTIONS } from '../../../lib/vaultSettings';
import SettingsChoiceButton, { SettingsChoiceRow } from './SettingsChoiceButton';
import SettingsSection from './SettingsSection';

/** How many entries the list on the left shows at a time; which view it shows is switched in the bar itself. */
export default function SidebarPage() {
  const { t } = useTranslation();
  const leftList = useSettingsStore((s) => s.settings.leftList);
  const update = useSettingsStore((s) => s.update);

  return (
    <>
      <SettingsSection icon={<ListOrdered size={14} />} title={t('settings.sidebarLimit')} description={t('settings.sidebarLimitHint')}>
        <SettingsChoiceRow>
          {LEFT_LIST_LIMIT_OPTIONS.map((limit) => (
            <SettingsChoiceButton
              key={limit ?? 'all'}
              active={leftList.limit === limit}
              onClick={() => update('leftList', { limit })}
              className="tabular-nums"
            >
              {limit === null ? t('settings.sidebarLimitAll') : limit}
            </SettingsChoiceButton>
          ))}
        </SettingsChoiceRow>
      </SettingsSection>
    </>
  );
}
