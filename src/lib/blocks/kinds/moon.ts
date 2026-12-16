import { Moon } from 'lucide-react';
import { MOON_PHASE_SYMBOLS, PHASE_ORDER } from '../../moonPhase';
import type { BlockTypeDef, BlockValueOffer } from '../blockType';
import { createMoonBlock, MOON_BLOCK_TYPE, MOON_DISPLAY, MOON_SETTINGS, moonBlockLabelKey, moonPhaseIn, moonPhaseKey, moonPhaseValue } from '../moon';
import { isBlockDataBroken } from '../blockJson';
import { blockTypeTextKey } from '../toolkit';

/**
 * The moon phase block (`lib/blocks/moon.ts`) through its interfaces: the
 * phase of the entry's day suggested as the entry's icon (the user's own
 * icon comes first), as a row of the properties panel — by default only
 * there, in the text as well or instead if its switches say so (`PLACEMENT_SETTINGS`) — in the info line
 * (short: the phase's symbol and name, which say what it is without the
 * block's icon; long: "Moon phase: …") and the export, and as
 * a value to filter by. All it stores is an own moment, if its setting asks
 * for one — nothing to copy or point at.
 */

const PHASE = { key: 'moon.phase', labelKey: moonBlockLabelKey, icon: Moon } as const;

/** The phase as a choice of the eight, in their order through the month; no order to sort by. */
const PHASE_OFFER: BlockValueOffer = {
  key: PHASE.key,
  labelKey: PHASE.labelKey,
  kind: 'choice',
  options: PHASE_ORDER.map((phase) => ({ id: phase, labelKey: moonPhaseKey(phase), symbol: MOON_PHASE_SYMBOLS[phase] })),
  sortable: false,
};

/** The type's marker in the raw content — the cheap pre-check of lists. */
const mayHold = (content: string) => content.includes(MOON_BLOCK_TYPE);

export const moonBlockType: BlockTypeDef = {
  id: MOON_BLOCK_TYPE,
  origin: 'core',
  icon: Moon,
  labelKey: PHASE.labelKey,
  descriptionKey: blockTypeTextKey(MOON_BLOCK_TYPE, 'description'),
  group: 'moon',
  dataVersion: 1,
  isBroken: isBlockDataBroken,
  settings: MOON_SETTINGS,
  // A short line, or the symbol large with the name below.
  display: MOON_DISPLAY,
  presets: [{
    id: 'moon', labelKey: PHASE.labelKey, descriptionKey: blockTypeTextKey(MOON_BLOCK_TYPE, 'description'),
    icon: Moon, group: 'moon', create: createMoonBlock,
  }],
  listInfo: {
    mayContribute: mayHold,
    parts: (block, ctx) => {
      const phase = moonPhaseIn(block, ctx);
      if (!phase) return [];
      const value = moonPhaseValue(phase);
      return [
        // Short: no icon — the phase's own symbol says it.
        { key: PHASE.key, labelKey: PHASE.labelKey, rank: 0, value, forms: ['short'] as const },
        { ...PHASE, rank: 0, value, forms: ['long'] as const },
      ];
    },
  },
  properties: {
    mayContribute: mayHold,
    rows: (block, ctx) => {
      const phase = moonPhaseIn(block, ctx);
      return phase ? [{ ...PHASE, value: moonPhaseValue(phase) }] : [];
    },
    icon: (block, ctx) => {
      const phase = moonPhaseIn(block, ctx);
      return phase ? MOON_PHASE_SYMBOLS[phase] : null;
    },
    // The user's own icon wins; `cover` is moot, the block suggests none.
    overridable: { icon: true, cover: true },
  },
  values: {
    offers: [PHASE_OFFER],
    mayContribute: mayHold,
    read: (block, ctx) => {
      const phase = moonPhaseIn(block, ctx);
      return [{ key: PHASE.key, value: phase ? { kind: 'choice', option: phase } : null }];
    },
  },
  export: (block, ctx) => {
    const phase = moonPhaseIn(block, ctx);
    return phase ? [{ kind: 'row', labelKey: PHASE.labelKey, value: moonPhaseValue(phase) }] : [];
  },
};
