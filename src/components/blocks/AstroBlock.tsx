import { useTranslation } from 'react-i18next';
import { astroBlockLabelKey, astroRows, ASTRO_WEEKDAY } from '../../lib/blocks/astro';
import { phraseText } from '../../lib/blocks/blockType';
import { momentSource } from '../../lib/blocks/moment';
import BlockFieldRow from './BlockFieldRow';
import { BlockMomentFields } from './BlockMomentRow';
import type { BlockViewProps } from './blockViews';

/**
 * The astrology block (`core.astro`): one value per body switched on — its
 * name over its symbol, degree and sign — and the weekday's planet set apart
 * below them, of the entry's creation or of the block's own moment
 * (`BlockMomentRow`). The values read the same while editing, since there is
 * nothing to edit in them but the moment, whose input stands above them.
 * Without a moment it says what it will show.
 */
export default function AstroBlock({ block, isEditing, onBlockChange, context }: BlockViewProps) {
  const { t } = useTranslation();
  const rows = astroRows(block, context);
  let hint: string | null = null;
  if (!rows) hint = momentSource(block) === 'custom' ? 'blocks.moment.missing' : 'blocks.types.astro.outsideEntry';
  // Points at the block's settings field, so only while editing; read mode shows nothing.
  else if (rows.length === 0 && isEditing) hint = 'blocks.types.astro.nothingOn';
  // Reading with every line switched off: nothing to show, the block takes no room.
  else if (rows.length === 0) return null;

  return (
    <BlockMomentFields block={block} isEditing={isEditing} onBlockChange={onBlockChange}>
      {hint
        ? <BlockFieldRow label={t(astroBlockLabelKey)}><span className="block-field-hint">{t(hint)}</span></BlockFieldRow>
        : rows?.map((row, i) => (
          <BlockFieldRow key={row.key} label={t(row.labelKey)} symbol={row.value.symbol} apart={row.key === ASTRO_WEEKDAY && i > 0}>
            {phraseText({ ...row.value, symbol: undefined }, t)}
          </BlockFieldRow>
        ))}
    </BlockMomentFields>
  );
}
