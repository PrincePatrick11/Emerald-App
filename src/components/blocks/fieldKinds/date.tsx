import { useTranslation } from 'react-i18next';
import { storedString } from '../../../lib/blocks/fieldKinds/fieldKind';
import { formatIsoDateLong } from '../../../lib/formatDate';
import { OP_PROP_SELECT_CLASSES } from '../../../lib/styleClasses';
import DateField from '../../ui/DateField';
import type { FieldKindView } from './fieldKindView';

export const dateFieldView: FieldKindView = {
  Input: function DateInput({ element, stored, onChange }) {
    const { t } = useTranslation();
    return (
      <DateField
        className={OP_PROP_SELECT_CLASSES}
        value={storedString(stored) ?? ''}
        onChange={(iso) => onChange(iso || undefined)}
        ariaLabel={element.label || t('dateField.date')}
      />
    );
  },
  Read: ({ stored }) => <span>{formatIsoDateLong(stored as string)}</span>,
};
