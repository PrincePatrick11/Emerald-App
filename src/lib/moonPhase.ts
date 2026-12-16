import type { MoonPhase } from '../types';
import { moonElongation } from './astro';

/** The eight phases in their order through the month, from new moon. */
export const PHASE_ORDER: readonly MoonPhase[] = [
  'new',
  'waxing_crescent',
  'first_quarter',
  'waxing_gibbous',
  'full',
  'waning_gibbous',
  'last_quarter',
  'waning_crescent',
];

/**
 * The moon phase at a moment, from the moon's true angle to the sun
 * (`moonElongation`) — not from a mean cycle, which puts new and full moon
 * up to most of a day off, as the moon's speed along its orbit varies.
 * Eight equal phases of 45°, each centred on its exact moment (new moon at 0°,
 * full moon at 180°), so each covers ±22.5° around it.
 */
export function moonPhaseAt(date: Date): MoonPhase {
  const phases = PHASE_ORDER.length;
  const index = Math.floor((moonElongation(date) / 360) * phases + 0.5) % phases;
  return PHASE_ORDER[index];
}

export const MOON_PHASE_SYMBOLS: Record<MoonPhase, string> = {
  new: '🌑',
  waxing_crescent: '🌒',
  first_quarter: '🌓',
  waxing_gibbous: '🌔',
  full: '🌕',
  waning_gibbous: '🌖',
  last_quarter: '🌗',
  waning_crescent: '🌘',
};

/**
 * The moon phase of a day (local `yyyy-MM-dd`, as `BlockContext.entryDate`),
 * taken at its local noon — one phase per day. `null` for anything else.
 */
export function moonPhaseOfDay(day: string | null): MoonPhase | null {
  const m = day ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
  return m ? moonPhaseAt(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)) : null;
}
