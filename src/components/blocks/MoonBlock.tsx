import { useTranslation } from 'react-i18next';
import { phraseText } from '../../lib/blocks/blockType';
import { blockDisplayOf } from '../../lib/blocks/display';
import { momentSource } from '../../lib/blocks/moment';
import { moonBlockLabelKey, moonPhaseIn, moonPhaseValue, MOON_VIEWS } from '../../lib/blocks/moon';
import { MOON_PHASE_SYMBOLS } from '../../lib/moonPhase';
import BlockFieldRow from './BlockFieldRow';
import { BlockMomentAround, BlockMomentFields } from './BlockMomentRow';
import type { BlockViewProps } from './blockViews';

/**
 * The moon phase block (`core.moon`): the phase of the entry's day, or of the
 * block's own moment (`BlockMomentRow`). Two read views (`MOON_VIEWS`), shown
 * while editing too, since there is nothing to edit but the moment: short, its
 * name over the phase like a single field; large, the phase's symbol big with its
 * name as a caption below. Without a moment (a template following its entry,
 * an own moment not filled in) it says what it will show, as a row.
 */
export default function MoonBlock({ block, isEditing, onBlockChange, context }: BlockViewProps) {
  const { t } = useTranslation();
  const phase = moonPhaseIn(block, context);
  const missing = momentSource(block) === 'custom' ? 'blocks.moment.missing' : 'blocks.types.moon.outsideEntry';

  if (phase && blockDisplayOf(block).view === MOON_VIEWS.large) {
    return (
      <BlockMomentAround block={block} isEditing={isEditing} onBlockChange={onBlockChange}>
        <figure className="block-moon-large">
          <span className="block-moon-large-symbol" aria-hidden="true">{MOON_PHASE_SYMBOLS[phase]}</span>
          <figcaption className="type-caption">{t(moonPhaseValue(phase).key)}</figcaption>
        </figure>
      </BlockMomentAround>
    );
  }

  const value = phase ? moonPhaseValue(phase) : null;
  return (
    <BlockMomentFields block={block} isEditing={isEditing} onBlockChange={onBlockChange}>
      <BlockFieldRow label={t(moonBlockLabelKey)} symbol={value?.symbol}>
        {value
          ? phraseText({ ...value, symbol: undefined }, t)
          : <span className="block-field-hint">{t(missing)}</span>}
      </BlockFieldRow>
    </BlockMomentFields>
  );
}
