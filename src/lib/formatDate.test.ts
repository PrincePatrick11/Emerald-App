import { afterEach, describe, expect, it, vi } from 'vitest';
import { de } from 'date-fns/locale/de';
import { enUS } from 'date-fns/locale/en-US';
import { es } from 'date-fns/locale/es';
import {
  LANGUAGE_DATE_OPTIONS, formatDateTime, formatEntryDate, formatEntryDateByAge, formatIsoDate, formatIsoDateShort, formatTimeOfDay, parseTimeOfDay, setDateLocale, setDateOptions,
  weekdaysInLocaleOrder, type DateOptions,
} from './formatDate';
import { currentDueFrame } from './tasks';

const with_ = (options: Partial<DateOptions>) => setDateOptions({ ...LANGUAGE_DATE_OPTIONS, ...options });

afterEach(() => {
  setDateOptions(LANGUAGE_DATE_OPTIONS);
  setDateLocale(enUS);
});

describe('dates, times and weeks by language or by choice', () => {
  const moment = new Date(2026, 11, 6, 21, 5);

  it('follow the language by default', () => {
    setDateLocale(de);
    expect(formatEntryDate(moment)).toBe('6. Dez. 2026');
    expect(formatDateTime(moment)).toBe('6. Dez. 2026 21:05');
    expect(weekdaysInLocaleOrder()[0]).toBe(1);
    setDateLocale(enUS);
    expect(formatEntryDate(moment)).toBe('Dec 6, 2026');
    expect(weekdaysInLocaleOrder()[0]).toBe(0);
  });

  it('write the short day and month with the same month names as the medium form', () => {
    const year = new Date().getFullYear();
    setDateLocale(de);
    expect(formatIsoDateShort(`${year}-09-20`)).toBe('20. Sep.');
    expect(formatIsoDateShort('2020-09-20')).toBe('20. Sep. 2020');
    setDateLocale(enUS);
    expect(formatIsoDateShort(`${year}-09-20`)).toBe('Sep 20');
  });

  it('read a time of day as written or typed plainly', () => {
    setDateLocale(enUS);
    with_({ timeFormat: '12' });
    expect(parseTimeOfDay(formatTimeOfDay(moment))).toEqual({ hours: 21, minutes: 5 });
    setDateLocale(de);
    with_({ timeFormat: '24' });
    expect(formatTimeOfDay(moment)).toBe('21:05');
    expect(parseTimeOfDay('21:05')).toEqual({ hours: 21, minutes: 5 });
    expect(parseTimeOfDay('7.30')).toEqual({ hours: 7, minutes: 30 });
    expect(parseTimeOfDay('0930')).toEqual({ hours: 9, minutes: 30 });
    expect(parseTimeOfDay('9pm')).toEqual({ hours: 21, minutes: 0 });
    expect(parseTimeOfDay('12 am')).toEqual({ hours: 0, minutes: 0 });
    expect(parseTimeOfDay('25:00')).toBeNull();
    expect(parseTimeOfDay('abends')).toBeNull();
  });

  it('take a chosen date format over the language', () => {
    setDateLocale(enUS);
    with_({ dateFormat: 'dmy-dot' });
    expect(formatEntryDate(moment)).toBe('06.12.2026');
    with_({ dateFormat: 'ymd-dash' });
    expect(formatIsoDate('2026-12-06')).toBe('2026-12-06');
    with_({ dateFormat: 'mdy-slash' });
    expect(formatEntryDate(moment)).toBe('12/06/2026');
    expect(formatIsoDateShort('2020-03-04')).toBe('03/04/2020');
  });

  it('take a chosen clock over the language', () => {
    setDateLocale(de);
    with_({ timeFormat: '12' });
    expect(formatDateTime(moment)).toBe('6. Dez. 2026 9:05 nachm.');
    setDateLocale(enUS);
    with_({ timeFormat: '24' });
    expect(formatDateTime(moment)).toContain('21:05');
  });

  it('start the week on the chosen day, for the weekdays and the tasks due this week', () => {
    setDateLocale(enUS);
    with_({ weekStart: 1 });
    expect(weekdaysInLocaleOrder()).toEqual([1, 2, 3, 4, 5, 6, 0]);
    with_({ weekStart: 6 });
    expect(weekdaysInLocaleOrder()[0]).toBe(6);
    // Keeps the language's choice across a switch of the language.
    setDateLocale(de);
    expect(weekdaysInLocaleOrder()[0]).toBe(6);
  });

  it('end "due this week" on the day before the chosen start', () => {
    vi.useFakeTimers();
    // Wednesday, 9 December 2026.
    vi.setSystemTime(new Date(2026, 11, 9, 12));
    try {
      setDateLocale(de);
      expect(currentDueFrame().weekEnd).toBe('2026-12-13');
      with_({ weekStart: 0 });
      expect(currentDueFrame().weekEnd).toBe('2026-12-12');
      with_({ weekStart: 6 });
      expect(currentDueFrame().weekEnd).toBe('2026-12-11');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the left list\'s date by age', () => {
  const now = new Date(2026, 11, 17, 15, 0);
  const at = (days: number, h = 9, m = 5) => new Date(2026, 11, 17 - days, h, m);

  it('writes today as the time, yesterday as its word, the week as the weekday, older as numbers', () => {
    setDateLocale(enUS);
    expect(formatEntryDateByAge(at(0), now, 'Yesterday')).toBe('9:05 AM');
    expect(formatEntryDateByAge(at(1, 23, 30), now, 'Yesterday')).toBe('Yesterday');
    expect(formatEntryDateByAge(at(3), now, 'Yesterday')).toBe('Mo');
    expect(formatEntryDateByAge(at(6), now, 'Yesterday')).toBe('Fr');
    expect(formatEntryDateByAge(at(7), now, 'Yesterday')).toBe('12/10');
  });

  it('keeps two digits without the year in a language that drops them (es)', () => {
    setDateLocale(es);
    expect(formatEntryDateByAge(new Date(2026, 0, 2), now, 'Ayer')).toBe('02/01');
  });

  it('drops the year within this year only', () => {
    setDateLocale(enUS);
    expect(formatEntryDateByAge(new Date(2026, 0, 2), now, 'Yesterday')).toBe('01/02');
    expect(formatEntryDateByAge(new Date(2025, 11, 30), now, 'Yesterday')).toBe('12/30/25');
  });

  it('follows the chosen date format, and shows a later day as a date', () => {
    with_({ dateFormat: 'ymd-dash' });
    expect(formatEntryDateByAge(at(10), now, 'Yesterday')).toBe('12-07');
    expect(formatEntryDateByAge(at(-2), now, 'Yesterday')).toBe('12-19');
    expect(formatEntryDateByAge(new Date(2025, 6, 1), now, 'Yesterday')).toBe('25-07-01');
    with_({ dateFormat: 'dmy-dot' });
    expect(formatEntryDateByAge(at(10), now, 'Yesterday')).toBe('07.12.');
    expect(formatEntryDateByAge(new Date(2025, 6, 1), now, 'Yesterday')).toBe('01.07.25');
  });
});
