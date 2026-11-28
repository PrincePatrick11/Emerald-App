import { describe, expect, it } from 'vitest';
import { moonPhaseOfDay } from './moonPhase';

// Astronomical dates (UTC day) of full and new moons in 2026. moonPhaseOfDay reads local
// noon, but each phase spans ~3.7 days, so the result holds in any timezone.
const FULL = ['2026-01-03', '2026-02-01', '2026-03-03', '2026-04-02', '2026-05-01', '2026-05-31', '2026-06-29', '2026-07-29', '2026-08-28', '2026-09-26', '2026-10-26', '2026-11-24', '2026-12-24'];
const NEW = ['2026-01-18', '2026-02-17', '2026-03-19', '2026-04-17', '2026-05-16', '2026-06-15', '2026-07-14', '2026-08-12', '2026-09-11', '2026-10-10', '2026-11-09', '2026-12-09'];

describe('moonPhaseOfDay', () => {
  it.each(FULL)('full moon on %s', (d) => expect(moonPhaseOfDay(d)).toBe('full'));
  it.each(NEW)('new moon on %s', (d) => expect(moonPhaseOfDay(d)).toBe('new'));
  it('rejects non-dates', () => expect(moonPhaseOfDay(null)).toBeNull());
});
