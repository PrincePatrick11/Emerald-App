import { useTranslation } from 'react-i18next';
import { phraseText } from '../../lib/blocks/blockType';
import { momentSource } from '../../lib/blocks/moment';
import { moonBlockLabelKey, moonPhaseIn, moonPhaseValue } from '../../lib/blocks/moon';
import BlockFieldRow from './BlockFieldRow';
import BlockMomentRow from './BlockMomentRow';
import type { BlockViewProps } from './blockViews';

/**
 * The moon phase block (`core.moon`): the phase as a labelled row, laid out
 * like a single field — of the entry's day, or of the block's own moment
 * (`BlockMomentRow` above it). Without a moment (a template following its
 * entry, an own moment not filled in) it says what it will show.
 */
export default function MoonBlock({ block, isEditing, onBlockChange, context }: BlockViewProps) {
  const { t } = useTranslation();
  const phase = moonPhaseIn(block, context);
  const missing = momentSource(block) === 'custom' ? 'blocks.moment.missing' : 'blocks.types.moon.outsideEntry';
  return (
    <div className={isEditing ? 'block-fields block-fields--edit' : 'block-fields'}>
      <BlockMomentRow block={block} isEditing={isEditing} onBlockChange={onBlockChange} />
      <BlockFieldRow label={t(moonBlockLabelKey)}>
        {phase
          ? phraseText(moonPhaseValue(phase), t)
          : <span className="block-field-hint">{t(missing)}</span>}
      </BlockFieldRow>
    </div>
  );
}
