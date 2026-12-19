import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { astroBlockLabelKey, astroRows, ASTRO_VIEWS, ASTRO_WEEKDAY, type AstroRow } from '../../lib/blocks/astro';
import { phraseText } from '../../lib/blocks/blockType';
import { blockDisplayOf } from '../../lib/blocks/display';
import { momentSource } from '../../lib/blocks/moment';
import BlockFieldRow from './BlockFieldRow';
import BlockMomentRow, { BlockMomentAround } from './BlockMomentRow';
import type { BlockViewProps } from './blockViews';

/**
 * The astrology block (`core.astro`): one line per body switched on and for
 * the weekday's planet — of the entry's creation, or of the block's own
 * moment (`BlockMomentRow`). Two read views (`ASTRO_VIEWS`), shown while
 * editing too, since there is nothing to edit but the moment: a list of
 * labelled rows like fields, or a band — the bodies side by side between two
 * hairlines, each its symbol over its position, in several rows where the block
 * is narrow (index.css). Without a moment it says what it will show.
 */
export default function AstroBlock({ block, isEditing, onBlockChange, context }: BlockViewProps) {
  const { t } = useTranslation();
  const rows = astroRows(block, context);
  let hint: string | null = null;
  if (!rows) hint = momentSource(block) === 'custom' ? 'blocks.moment.missing' : 'blocks.types.astro.outsideEntry';
  // Points at the block's settings field, so only while editing; read mode shows nothing.
  else if (rows.length === 0 && isEditing) hint = 'blocks.types.astro.nothingOn';

  if (blockDisplayOf(block).view === ASTRO_VIEWS.band && rows && rows.length > 0) {
    return (
      <BlockMomentAround block={block} isEditing={isEditing} onBlockChange={onBlockChange}>
        <AstroBand rows={rows} />
      </BlockMomentAround>
    );
  }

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

/** A line's text in the band: its position without the symbol, the weekday's planet as the weekday alone. */
function bandText(row: AstroRow, t: (key: string, params?: Record<string, string>) => string): string {
  const weekday = row.key === ASTRO_WEEKDAY ? row.value.params?.weekday : undefined;
  return typeof weekday === 'string' ? weekday : phraseText({ ...row.value, symbol: undefined }, t);
}

/**
 * The band: per line its symbol, then its position without the symbol
 * ("15° Virgo") — for the weekday's planet the weekday alone, its symbol
 * names the planet —, the line's name as its tooltip and for screen readers.
 * As many columns as lines; narrow, half as many from five lines on (`--band-cols-narrow`); very narrow, a third (rounded up) from four lines on (`--band-cols-tiny`).
 */
function AstroBand({ rows }: { rows: AstroRow[] }) {
  const { t } = useTranslation();
  const style = {
    '--band-cols': rows.length,
    '--band-cols-narrow': rows.length > 4 ? Math.ceil(rows.length / 2) : rows.length,
    '--band-cols-tiny': rows.length > 3 ? Math.ceil(rows.length / 3) : rows.length,
  } as CSSProperties;
  // The wrapper is the size container the band breaks by (index.css).
  return (
    <div className="block-astro-band-wrap">
      <ul className="block-astro-band" style={style}>
        {rows.map((row) => {
          const label = t(row.labelKey);
          const text = bandText(row, t);
          return (
            <li key={row.key} className="block-astro-band-item" title={label}>
              <span className="block-astro-band-symbol type-h2" aria-hidden="true">{row.value.symbol}</span>
              <span className="sr-only">{t('common.labelValue', { label, value: text })}</span>
              <span className="block-astro-band-value type-caption" aria-hidden="true">{text}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
