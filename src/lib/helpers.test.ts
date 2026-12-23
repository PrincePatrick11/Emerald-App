import { describe, expect, it } from 'vitest';
import { isoDayOrNull } from './helpers';

describe('isoDayOrNull', () => {
  it('takes a day that exists in the calendar, any year', () => {
    expect(isoDayOrNull('2026-12-24')).toBe('2026-12-24');
    expect(isoDayOrNull('2028-02-29')).toBe('2028-02-29');
    expect(isoDayOrNull('0050-03-01')).toBe('0050-03-01');
    expect(isoDayOrNull('2026-02-30')).toBeNull();
    expect(isoDayOrNull('2026-12-24T10:00')).toBeNull();
    expect(isoDayOrNull(20261224)).toBeNull();
  });
});
