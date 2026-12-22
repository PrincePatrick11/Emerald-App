import { Maximize2, Minimize2 } from '../emeraldIconSet';
import { generateId } from '../helpers';
import { createTextBlock } from './blockHtml';
import { MOON_PHASE_SYMBOLS, moonPhaseAt, moonPhaseOfDay } from '../moonPhase';
import type { MoonPhase } from '../../types';
import type { BlockContext, BlockDisplayCaps, BlockValue } from './blockType';
import { blockMoment, MOMENT_SETTING, momentSource } from './moment';
import { PLACEMENT_SETTINGS } from './placement';
import { blockTypeTextKey } from './toolkit';
import type { BlockInstance, BlockTypeId } from './types';

/**
 * The moon phase block: by default the phase of the day its entry was
 * created (`BlockContext.entryDate`, taken at noon — one phase per day);
 * with its moment setting (`MOMENT_SETTING`) on "own moment", the phase at
 * the date and time it keeps itself. The phase is never stored — it is
 * worked out wherever it is shown, so it follows the entry's date. Outside
 * an entry (a template) only an own moment gives a phase.
 */
export const MOON_BLOCK_TYPE = 'core.moon' satisfies BlockTypeId;

/** The block's name — its label in menus and in its own row. */
export const moonBlockLabelKey = blockTypeTextKey(MOON_BLOCK_TYPE, 'label');

export function createMoonBlock(): BlockInstance {
  return { id: generateId(), type: MOON_BLOCK_TYPE, html: '', attrs: {} };
}

/** What the built-in journal template starts with: the moon phase, then text. */
export function moonBlockSet(): BlockInstance[] {
  return [createMoonBlock(), createTextBlock()];
}

/** The block's settings: which moment it shows the phase of, and where it shows (in the text, in the properties). */
export const MOON_SETTINGS = [MOMENT_SETTING, ...PLACEMENT_SETTINGS] as const;

/** The read views (interface 16): the phase as a short line, or large — its symbol big, its name below. */
export const MOON_VIEWS = { short: 'short', large: 'large' } as const;

export const MOON_DISPLAY: BlockDisplayCaps = {
  views: {
    options: [
      { id: MOON_VIEWS.short, labelKey: blockTypeTextKey(MOON_BLOCK_TYPE, 'viewShort'), icon: Minimize2 },
      { id: MOON_VIEWS.large, labelKey: blockTypeTextKey(MOON_BLOCK_TYPE, 'viewLarge'), icon: Maximize2 },
    ],
    initial: MOON_VIEWS.short,
  },
};

/** The block's phase — `null` without a moment (outside an entry, an own moment not filled in). */
export function moonPhaseIn(block: BlockInstance, ctx: Pick<BlockContext, 'entryDate' | 'entryCreatedAt'>): MoonPhase | null {
  if (momentSource(block) === 'created') return moonPhaseOfDay(ctx.entryDate);
  const moment = blockMoment(block, ctx);
  return moment ? moonPhaseAt(moment) : null;
}

/** The text key of a phase's name (`moonPhase.<phase>` in the locale files). */
export function moonPhaseKey(phase: MoonPhase): string {
  return `moonPhase.${phase}`;
}

/** The phase as a value the app words: its symbol, then its name. */
export function moonPhaseValue(phase: MoonPhase): Extract<BlockValue, { kind: 'phrase' }> {
  return { kind: 'phrase', key: moonPhaseKey(phase), symbol: MOON_PHASE_SYMBOLS[phase] };
}
