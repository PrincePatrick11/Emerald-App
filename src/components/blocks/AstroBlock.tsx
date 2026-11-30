import { useTranslation } from 'react-i18next';
import { astroBlockLabelKey, astroRows } from '../../lib/blocks/astro';
import { phraseText } from '../../lib/blocks/blockType';
import { momentSource } from '../../lib/blocks/moment';
import BlockFieldRow from './BlockFieldRow';
import BlockMomentRow from './BlockMomentRow';
import type { BlockViewProps } from './blockViews';

/**
 * The astrology block (`core.astro`): one labelled row per body switched on
 * and for the weekday's planet, laid out like fields — of the entry's
 * creation, or of the block's own moment (`BlockMomentRow` above them).
 * Nothing to edit but that moment; without one it says what it will show.
 */
export default function AstroBlock({ block, isEditing, onBlockChange, context }: BlockViewProps) {
  const { t } = useTranslation();
  const rows = astroRows(block, context);
  let hint: string | null = null;
  if (!rows) hint = momentSource(block) === 'custom' ? 'blocks.moment.missing' : 'blocks.types.astro.outsideEntry';
  // Points at the settings bar, so only while editing; read mode shows nothing.
  else if (rows.length === 0 && isEditing) hint = 'blocks.types.astro.nothingOn';
  return (
    <div className={isEditing ? 'block-fields block-fields--edit' : 'block-fields'}>
      <BlockMomentRow block={block} isEditing={isEditing} onBlockChange={onBlockChange} />
      {hint
        ? <BlockFieldRow label={t(astroBlockLabelKey)}><span className="block-field-hint">{t(hint)}</span></BlockFieldRow>
        : rows?.map((row) => (
          <BlockFieldRow key={row.key} label={t(row.labelKey)}>{phraseText(row.value, t)}</BlockFieldRow>
        ))}
    </div>
  );
}
