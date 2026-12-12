import { useTranslation } from 'react-i18next';
import { localMomentDate, momentSource, storedMoment, withStoredMoment } from '../../lib/blocks/moment';
import type { BlockInstance } from '../../lib/blocks/types';
import { formatDateTime } from '../../lib/formatDate';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import BlockFieldRow from './BlockFieldRow';
import { DateTimeField } from '../ui/DateField';

/**
 * The row of a block's own moment (`lib/blocks/moment.ts`): a date-and-time
 * field while editing, the moment worded while reading. Nothing while the
 * block follows its entry's creation — that moment is the entry's own — or,
 * reading, while no moment is filled in: the block's own row says so.
 */
export default function BlockMomentRow({ block, isEditing, onBlockChange }: {
  block: BlockInstance;
  isEditing: boolean;
  onBlockChange: (next: BlockInstance) => void;
}) {
  const { t } = useTranslation();
  if (momentSource(block) !== 'custom') return null;
  const stored = storedMoment(block);
  const label = t('blocks.moment.label');
  if (isEditing) {
    return (
      <BlockFieldRow label={label}>
        <DateTimeField
          ariaLabel={label}
          className={OP_PROP_SELECT_CLASSES}
          value={stored}
          onChange={(moment) => onBlockChange(withStoredMoment(block, moment || null))}
        />
      </BlockFieldRow>
    );
  }
  // Without one, the block's own row says so.
  const date = stored ? localMomentDate(stored) : null;
  return date ? <BlockFieldRow label={label}>{formatDateTime(date)}</BlockFieldRow> : null;
}
