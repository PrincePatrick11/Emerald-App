import { describe, expect, it } from 'vitest';
import { moonElongation } from './astro';
import { moonPhaseAt, moonPhaseOfDay } from './moonPhase';

// Astronomical dates (UTC day) of full and new moons in 2026. moonPhaseOfDay reads local
// noon, but each phase spans ~3.7 days, so the result holds in any timezone.
const FULL = ['2026-01-03', '2026-02-01', '2026-03-03', '2026-04-02', '2026-05-01', '2026-05-31', '2026-06-29', '2026-07-29', '2026-08-28', '2026-09-26', '2026-10-26', '2026-11-24', '2026-12-24'];
const NEW = ['2026-01-18', '2026-02-17', '2026-03-19', '2026-04-17', '2026-05-16', '2026-06-15', '2026-07-14', '2026-08-12', '2026-09-11', '2026-10-10', '2026-11-09', '2026-12-09'];

const NEW_MOON = '2026-12-09T00:52Z';
const FULL_MOON = '2026-12-24T01:28Z';

// Published moments (UTC) of new moon, quarters and full moon, with the elongation each stands for.
const MOMENTS: [string, number][] = [
  ['2000-01-06T18:14Z', 0],
  ['2022-11-08T11:02Z', 180],
  ['2024-04-08T18:21Z', 0],
  ['2025-03-14T06:55Z', 180],
  [NEW_MOON, 0],
  ['2026-12-17T05:42Z', 90],
  [FULL_MOON, 180],
  ['2026-12-30T18:59Z', 270],
];

/** Signed difference of two angles, in [-180, 180). */
const angleDiff = (a: number, b: number) => ((a - b + 540) % 360) - 180;

describe('moonPhaseOfDay', () => {
  it.each(FULL)('full moon on %s', (d) => expect(moonPhaseOfDay(d)).toBe('full'));
  it.each(NEW)('new moon on %s', (d) => expect(moonPhaseOfDay(d)).toBe('new'));
  it('rejects non-dates', () => expect(moonPhaseOfDay(null)).toBeNull());
});

describe('moonElongation', () => {
  // 0.1° is about 12 minutes of the moon's motion relative to the sun.
  it.each(MOMENTS)('%s stands at %i°', (iso, deg) => {
    expect(Math.abs(angleDiff(moonElongation(new Date(iso)), deg))).toBeLessThan(0.1);
  });
});

describe('moonPhaseAt', () => {
  it('centres new and full moon on their moments', () => {
    const hours = (iso: string, h: number) => new Date(Date.parse(iso) + h * 3_600_000);
    for (const h of [-36, 0, 36]) {
      expect(moonPhaseAt(hours(NEW_MOON, h))).toBe('new');
      expect(moonPhaseAt(hours(FULL_MOON, h))).toBe('full');
    }
    expect(moonPhaseAt(hours(NEW_MOON, -60))).toBe('waning_crescent');
    expect(moonPhaseAt(hours(NEW_MOON, 60))).toBe('waxing_crescent');
    expect(moonPhaseAt(hours(FULL_MOON, -60))).toBe('waxing_gibbous');
    expect(moonPhaseAt(hours(FULL_MOON, 60))).toBe('waning_gibbous');
  });
});
