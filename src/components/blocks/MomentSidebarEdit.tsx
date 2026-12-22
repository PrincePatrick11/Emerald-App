import { useTranslation } from 'react-i18next';
import { CalendarClock } from '../../lib/emeraldIconSet';
import { momentSource, storedMoment, withStoredMoment } from '../../lib/blocks/moment';
import SettingsSection, { SettingsRow } from '../layout/settings/SettingsSection';
import { DateTimeField } from '../ui/DateField';
import type { BlockSidebarEditProps } from './blockSidebarViews';

/**
 * The own moment of a block that shows only in the properties (the moon
 * phase), in its settings field: a card with its date-and-time field, where
 * the stack would otherwise have shown it. Nothing while the block follows
 * its entry's creation.
 */
export default function MomentSidebarEdit({ block, update }: BlockSidebarEditProps) {
  const { t } = useTranslation();
  if (momentSource(block) !== 'custom') return null;
  const label = t('blocks.moment.date');
  return (
    <SettingsSection>
      <SettingsRow icon={CalendarClock} label={label}>
        <DateTimeField
          ariaLabel={label}
          className="input-field settings-field block-settings-field-date"
          value={storedMoment(block)}
          onChange={(moment) => update(withStoredMoment(block, moment || null))}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
