import type { MoonPhase } from '../types';

const PHASE_ORDER: MoonPhase[] = [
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
 * Calculates the approximate moon phase for a given moment.
 * Based on the known new moon on 2000-01-06 and the synodic period of ~29.53 days.
 */
export function moonPhaseAt(date: Date): MoonPhase {
  const knownNewMoon = new Date('2000-01-06T18:14:00Z');
  const synodicPeriod = 29.53058867;

  const daysSinceNewMoon =
    (date.getTime() - knownNewMoon.getTime()) / (1000 * 60 * 60 * 24);
  const currentCycleDay =
    ((daysSinceNewMoon % synodicPeriod) + synodicPeriod) % synodicPeriod;

  // Eight equal phases, each centred on its exact moment (new moon at day 0, full
  // moon at half a cycle), so each covers +-1/16 of the cycle around it.
  const phases = PHASE_ORDER.length;
  const index = Math.floor((currentCycleDay / synodicPeriod) * phases + 0.5) % phases;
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
