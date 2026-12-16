import { Orbit } from 'lucide-react';
import { ZODIAC_SIGNS, type CelestialBody } from '../../astro';
import {
  ASTRO_BLOCK_TYPE, ASTRO_DISPLAY, ASTRO_SETTINGS, astroBlockLabelKey, astroRows, bodyLabelKey, createAstroBlock, signLabelKey, type AstroRow,
} from '../astro';
import type { BlockContext, BlockTypeDef, BlockValueOffer } from '../blockType';
import { isBlockDataBroken } from '../blockJson';
import { blockTypeTextKey } from '../toolkit';
import type { BlockInstance } from '../types';

/**
 * The astrology block (`lib/blocks/astro.ts`) through its interfaces: the
 * sun and the moon, where switched on, in the info line, the properties
 * panel and as values to filter by (their sign) — the others would make the
 * line long; the export shows every line switched on. It suggests no icon,
 * and stores no more than an own moment: nothing to copy or point at.
 */

/** What the info line and the panel show of the block: the lights. */
const LIGHTS: readonly CelestialBody[] = ['sun', 'moon'];

const valueKey = (body: CelestialBody) => `astro.${body}`;

/** The sign of each light, a choice of the twelve; no order to sort by. */
const LIGHT_OFFERS: readonly BlockValueOffer[] = LIGHTS.map((body) => ({
  key: valueKey(body),
  labelKey: bodyLabelKey(body),
  kind: 'choice',
  options: ZODIAC_SIGNS.map((sign) => ({ id: sign, labelKey: signLabelKey(sign) })),
  sortable: false,
}));

/** The type's marker in the raw content — the cheap pre-check of lists. */
const mayHold = (content: string) => content.includes(ASTRO_BLOCK_TYPE);

type LightRow = AstroRow & { key: CelestialBody; signValue: NonNullable<AstroRow['signValue']>; sign: NonNullable<AstroRow['sign']> };

function lightRows(block: BlockInstance, ctx: BlockContext): LightRow[] {
  return (astroRows(block, ctx) ?? []).filter((row): row is LightRow => (LIGHTS as readonly string[]).includes(row.key) && row.signValue !== null && row.sign !== null);
}

export const astroBlockType: BlockTypeDef = {
  id: ASTRO_BLOCK_TYPE,
  origin: 'core',
  icon: Orbit,
  labelKey: astroBlockLabelKey,
  descriptionKey: blockTypeTextKey(ASTRO_BLOCK_TYPE, 'description'),
  group: 'astro',
  dataVersion: 1,
  isBroken: isBlockDataBroken,
  settings: ASTRO_SETTINGS,
  // A list of lines, or the bodies side by side in a band.
  display: ASTRO_DISPLAY,
  presets: [{
    id: 'astro', labelKey: astroBlockLabelKey, descriptionKey: blockTypeTextKey(ASTRO_BLOCK_TYPE, 'description'),
    icon: Orbit, group: 'astro', create: createAstroBlock,
  }],
  listInfo: {
    mayContribute: mayHold,
    // Short: the sign alone ("☉ Sagittarius"); long: with the degree.
    parts: (block, ctx) => lightRows(block, ctx).flatMap((row) => [
      { key: valueKey(row.key), labelKey: row.labelKey, rank: 0, value: row.signValue, forms: ['short'] as const },
      { key: valueKey(row.key), labelKey: row.labelKey, rank: 0, value: row.value, forms: ['long'] as const },
    ]),
  },
  properties: {
    mayContribute: mayHold,
    rows: (block, ctx) => lightRows(block, ctx).map((row) => ({ key: valueKey(row.key), labelKey: row.labelKey, value: row.value })),
    overridable: { icon: true, cover: true },
  },
  values: {
    offers: LIGHT_OFFERS,
    mayContribute: mayHold,
    read: (block, ctx) => lightRows(block, ctx).map((row) => ({ key: valueKey(row.key), value: { kind: 'choice', option: row.sign } })),
  },
  export: (block, ctx) => (astroRows(block, ctx) ?? []).map((row) => ({ kind: 'row', labelKey: row.labelKey, value: row.value })),
};
