import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { localMomentDate, momentSource, storedMoment, withStoredMoment } from '../../lib/blocks/moment';
import type { BlockInstance } from '../../lib/blocks/types';
import { formatDateTime } from '../../lib/formatDate';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import BlockFieldRow, { BlockFields } from './BlockFieldRow';
import { DateTimeField } from '../ui/DateField';

/**
 * The row of a block's own moment (`lib/blocks/moment.ts`): a date-and-time
 * field while editing, the moment worded while reading. Nothing while the
 * block follows its entry's creation — that moment is the entry's own — or,
 * reading, while no moment is filled in: the block's own row says so.
 * With `caption`, reading shows it as a caption line instead of a row — under
 * a read view that has no rows (`BlockMomentAround`).
 */
export default function BlockMomentRow({ block, isEditing, onBlockChange, caption = false }: {
  block: BlockInstance;
  isEditing: boolean;
  onBlockChange: (next: BlockInstance) => void;
  caption?: boolean;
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
  if (!date) return null;
  if (caption) return <p className="block-moment-caption type-caption">{t('common.labelValue', { label, value: formatDateTime(date) })}</p>;
  return <BlockFieldRow label={label}>{formatDateTime(date)}</BlockFieldRow>;
}

interface MomentPlaceProps {
  block: BlockInstance;
  isEditing: boolean;
  onBlockChange: (next: BlockInstance) => void;
}

/** While editing a block with its own moment, the moment's input row in a list of its own; else nothing. */
export function BlockMomentEdit({ block, isEditing, onBlockChange }: MomentPlaceProps) {
  if (!isEditing || momentSource(block) !== 'custom') return null;
  return (
    <BlockFields edit>
      <BlockMomentRow block={block} isEditing onBlockChange={onBlockChange} />
    </BlockFields>
  );
}

/**
 * A view's values (`children`, `BlockFieldRow`s) with the block's own moment:
 * while editing its input row above them — the values themselves read the
 * same in both modes — while reading the moment as the first value among them.
 */
export function BlockMomentFields({ block, isEditing, onBlockChange, children }: MomentPlaceProps & { children: ReactNode }) {
  return (
    <>
      <BlockMomentEdit block={block} isEditing={isEditing} onBlockChange={onBlockChange} />
      <BlockFields>
        {!isEditing && <BlockMomentRow block={block} isEditing={false} onBlockChange={onBlockChange} />}
        {children}
      </BlockFields>
    </>
  );
}

/**
 * A read view without rows (a large moon) with the block's
 * own moment around it: while editing its input row above the view, while
 * reading a caption line below it; nothing while the block follows its
 * entry's creation. One place for the rule, so every such view lays it out alike.
 */
export function BlockMomentAround({ block, isEditing, onBlockChange, children }: MomentPlaceProps & { children: ReactNode }) {
  return (
    <div className="block-moment-around">
      <BlockMomentEdit block={block} isEditing={isEditing} onBlockChange={onBlockChange} />
      {children}
      {!isEditing && <BlockMomentRow block={block} isEditing={false} onBlockChange={onBlockChange} caption />}
    </div>
  );
}
