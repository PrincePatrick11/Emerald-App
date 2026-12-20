import { format, formatDistanceToNow } from 'date-fns';
import type { Locale } from 'date-fns';
import { enUS } from 'date-fns/locale/en-US';
import type { AppLanguage } from '../i18n';

/**
 * Only enUS is in the startup bundle — the other date-fns locales load as
 * separate chunks on a language switch, following the same pattern as the
 * i18n bundles (see changeAppLanguage in i18n/index.ts, which calls preload +
 * setDateLocale). A new app language needs a loader here —
 * the Record over AppLanguage makes forgetting it a compile error.
 *
 * lib/emeraldFormat.ts and the Markdown export deliberately do NOT format
 * through here: they stay locale-independent (English or yyyy-MM-dd), since
 * the import reads them back. PDF and HTML are for reading and follow the app
 * language, like the values their blocks show.
 */
const LOCALE_LOADERS: Record<Exclude<AppLanguage, 'en'>, () => Promise<Locale>> = {
  de: () => import('date-fns/locale/de').then((m) => m.de),
  es: () => import('date-fns/locale/es').then((m) => m.es),
  fr: () => import('date-fns/locale/fr').then((m) => m.fr),
};

const loaded: Record<string, Locale> = { en: enUS };

/**
 * How dates, times and weeks are written, each either the app language's
 * (`'language'`) or chosen on this device (Settings → General). The choices
 * are laid over the language's locale (`dateLocaleWith`), so the date-fns
 * helpers below and the start of the week follow them without knowing them.
 * The one built on `Intl` instead (`formatDateRange`)
 * cannot see that locale and checks `dateOptions` itself.
 */
export const DATE_FORMATS = ['language', 'dmy-dot', 'mdy-slash', 'dmy-slash', 'ymd-dash'] as const;
export type DateFormatChoice = (typeof DATE_FORMATS)[number];
export const TIME_FORMATS = ['language', '24', '12'] as const;
export type TimeFormatChoice = (typeof TIME_FORMATS)[number];
/** Monday, Sunday, Saturday — the weeks the world starts on. */
export const WEEK_STARTS = ['language', 1, 0, 6] as const;
export type WeekStartChoice = (typeof WEEK_STARTS)[number];

export interface DateOptions {
  dateFormat: DateFormatChoice;
  timeFormat: TimeFormatChoice;
  weekStart: WeekStartChoice;
}

export const LANGUAGE_DATE_OPTIONS: DateOptions = { dateFormat: 'language', timeFormat: 'language', weekStart: 'language' };

/** A chosen date format: the full date, and the day without its year (the left list's short form). */
const DATE_PATTERNS: Record<Exclude<DateFormatChoice, 'language'>, { full: string; dayMonth: string }> = {
  'dmy-dot': { full: 'dd.MM.yyyy', dayMonth: 'dd.MM.' },
  'mdy-slash': { full: 'MM/dd/yyyy', dayMonth: 'MM/dd' },
  'dmy-slash': { full: 'dd/MM/yyyy', dayMonth: 'dd/MM' },
  'ymd-dash': { full: 'yyyy-MM-dd', dayMonth: 'MM-dd' },
};

const TIME_PATTERNS: Record<Exclude<TimeFormatChoice, 'language'>, string> = {
  24: 'HH:mm',
  12: 'h:mm a',
};

/** The language's locale with the chosen formats and week start laid over it. */
export function dateLocaleWith(base: Locale, options: DateOptions): Locale {
  const { dateFormat, timeFormat, weekStart } = options;
  if (dateFormat === 'language' && timeFormat === 'language' && weekStart === 'language') return base;
  const date = dateFormat === 'language' ? null : DATE_PATTERNS[dateFormat].full;
  const time = timeFormat === 'language' ? null : TIME_PATTERNS[timeFormat];
  return {
    ...base,
    formatLong: base.formatLong && {
      ...base.formatLong,
      ...(date && { date: () => date }),
      ...(time && { time: () => time }),
    },
    options: { ...base.options, ...(weekStart !== 'language' && { weekStartsOn: weekStart }) },
  };
}

/** The language's locale, as loaded. */
let languageLocale: Locale = enUS;
let dateOptions: DateOptions = LANGUAGE_DATE_OPTIONS;
/** What every helper formats with: the language's locale under the chosen options. */
let activeLocale: Locale = enUS;

/**
 * Loads the date-fns locale of a language (cached); activates nothing yet.
 * A failed chunk download falls back to enUS instead of taking the
 * UI text's language switch down with it.
 */
export async function preloadDateLocale(lng: string): Promise<Locale> {
  const key = lng.slice(0, 2).toLowerCase();
  if (!loaded[key]) {
    const load = (LOCALE_LOADERS as Partial<Record<string, () => Promise<Locale>>>)[key];
    if (!load) return enUS;
    try {
      loaded[key] = await load();
    } catch (err) {
      console.error('[formatDate] date-fns locale load failed:', err);
      return enUS;
    }
  }
  return loaded[key];
}

/** Activates a (preloaded) locale for all format* helpers. */
export function setDateLocale(locale: Locale): void {
  languageLocale = locale;
  activeLocale = dateLocaleWith(languageLocale, dateOptions);
}

/** Applies the device's date, time and week choices to every helper below. */
export function setDateOptions(options: DateOptions): void {
  dateOptions = options;
  activeLocale = dateLocaleWith(languageLocale, dateOptions);
}

/** Today in a date format as the lists write it (`formatEntryDate`) — the sample beside its choice. */
export function formatTodayAs(dateFormat: DateFormatChoice): string {
  return format(new Date(), 'PP', { locale: dateLocaleWith(languageLocale, { ...dateOptions, dateFormat }) });
}

// 'PP'/'PPP' instead of fixed US patterns: the locale also decides the order
// (de: "26.08.2026" / "26. August 2026" instead of "Aug. 26, 2026"). For enUS,
// 'PP' is identical to the former 'MMM d, yyyy'.

/** Medium date ('PP', enUS: "Aug 26, 2026") — the standard meta line in lists and cards. */
export function formatEntryDate(date: string | Date): string {
  return format(new Date(date), 'PP', { locale: activeLocale });
}

/**
 * The date as numbers with a two-digit year: the chosen date format
 * ("17.12.26", "12/17/26", "26-12-17") or else the app language's usual short
 * form. Without the year (`withYear` false): day and month alone in the same
 * order ("17.12.", "12/17", "12-17").
 */
function formatDateNumeric(d: Date, withYear = true): string {
  if (dateOptions.dateFormat !== 'language') {
    const pattern = DATE_PATTERNS[dateOptions.dateFormat];
    return format(d, withYear ? pattern.full.replace('yyyy', 'yy') : pattern.dayMonth, { locale: activeLocale });
  }
  const text = new Intl.DateTimeFormat(activeLocale.code ?? 'en-US', {
    day: '2-digit', month: '2-digit', ...(withYear && { year: '2-digit' as const }),
  }).format(d);
  // Some languages drop the padding without a year (es: "7/12"): two digits, as with it.
  return text.replace(/(^|\D)(\d)(?=\D|$)/g, (_, before: string, digit: string) => `${before}0${digit}`);
}

/**
 * The date of the narrow left list, by age as in a notes app: today the time,
 * yesterday its word (`yesterday`, translated by the caller), within the last
 * week the short weekday, older (and any later day) the short numeric date —
 * without the year while it is this year's. `now` is passed in to keep it
 * testable.
 */
export function formatEntryDateByAge(date: string | Date, now: Date, yesterday: string): string {
  const d = new Date(date);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days === 0) return formatTimeOfDay(d);
  if (days === 1) return yesterday;
  if (days > 1 && days < 7) return formatWeekday(d.getDay() as Weekday, 'short');
  return formatDateNumeric(d, d.getFullYear() !== now.getFullYear());
}

/** Long date ('PPP', enUS: "August 26th, 2026") — the basis of `formatIsoDateLong`, the date atop an entry in PDF and HTML. */
export function formatEntryDateLong(date: string | Date): string {
  return format(new Date(date), 'PPP', { locale: activeLocale });
}

/** Date and time ('PPp', enUS: "Aug 26, 2026, 9:30 PM") — a moment a block works with. */
export function formatDateTime(date: Date): string {
  return format(date, 'PPp', { locale: activeLocale });
}

/** Standalone month + year — month header of the timeline grouping. */
export function formatMonthGroup(date: string | Date): string {
  return format(new Date(date), 'LLLL yyyy', { locale: activeLocale });
}

/**
 * Localized distance WITHOUT a suffix ("3 days"), for keys like trash.deletedAgo
 * ("Deleted {{time}} ago") that bring the "ago" themselves.
 */
export function formatTimeDistance(date: string | Date): string {
  return formatDistanceToNow(new Date(date), { locale: activeLocale });
}

/** An ISO date (`YYYY-MM-DD`) in the long form of the app language — raw if impossible (`isoLocalDate`). */
export function formatIsoDateLong(iso: string): string {
  const date = isoLocalDate(iso);
  return date ? formatEntryDateLong(date) : iso;
}

/** The same in the medium form of the lists (`formatEntryDate`). */
export function formatIsoDate(iso: string): string {
  const date = isoLocalDate(iso);
  return date ? formatEntryDate(date) : iso;
}

/** Two days as one range, as short as the app language puts it ("Sep 1 – Nov 28, 2026"); one day if both are the same. */
export function formatDateRange(from: Date | number, to: Date | number): string {
  if (dateOptions.dateFormat !== 'language') {
    const [a, b] = [formatEntryDate(new Date(from)), formatEntryDate(new Date(to))];
    return a === b ? a : `${a} – ${b}`;
  }
  return new Intl.DateTimeFormat(activeLocale.code, { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(from, to);
}

/**
 * The day and month without the year in the app language's order, written
 * with date-fns like the medium form, so the month reads the same in both
 * ("Sep." in German, not "Sept." as `Intl` writes it). A language without a
 * pattern here falls back to the English order.
 */
const DAY_MONTH_PATTERNS: Record<string, string> = { de: 'd. MMM', en: 'MMM d', es: 'd MMM', fr: 'd MMM' };

/**
 * The same as short as it gets, for narrow places (a task's due date, the
 * blocks' short info): day and month ("Dec 12", de "12. Dez."), the full
 * medium form (`formatEntryDate`) when it is not this year.
 */
export function formatIsoDateShort(iso: string): string {
  const date = isoLocalDate(iso);
  if (!date) return iso;
  if (date.getFullYear() !== new Date().getFullYear()) return formatEntryDate(date);
  const pattern = dateOptions.dateFormat === 'language'
    ? DAY_MONTH_PATTERNS[(activeLocale.code ?? 'en').slice(0, 2)] ?? DAY_MONTH_PATTERNS.en
    : DATE_PATTERNS[dateOptions.dateFormat].dayMonth;
  return format(date, pattern, { locale: activeLocale });
}

/** A time of day alone ('p', enUS: "9:30 PM", de "21:30") — under the chosen clock. */
export function formatTimeOfDay(date: Date): string {
  return format(date, 'p', { locale: activeLocale });
}

/**
 * A time of day as typed: the way `formatTimeOfDay` writes it, or plainly —
 * "21:30", "21.30", "2130", "9", "9:30 pm", "9pm". `null` when it is none.
 */
export function parseTimeOfDay(text: string): { hours: number; minutes: number } | null {
  const typed = text.trim().toLowerCase().replace(/\s+/g, ' ');
  // German and English day periods ("PM", "nachm.", "vorm."), with or without dots.
  const pm = /(?:^|[^a-z])(pm|p\.? ?m\.?|nachm\.?|p)$/.test(typed);
  const am = /(?:^|[^a-z])(am|a\.? ?m\.?|vorm\.?|a)$/.test(typed);
  const digits = typed.replace(/[^0-9:.]/g, ' ').trim().split(' ')[0] ?? '';
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(digits);
  if (!m) return null;
  let hours = Number(m[1]);
  const minutes = m[2] ? Number(m[2]) : 0;
  if (am || pm) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (pm ? 12 : 0);
  }
  return hours < 24 && minutes < 60 ? { hours, minutes } : null;
}

/** The date-fns locale every helper here formats with — the language's, under the chosen options (a calendar's month and weekdays). */
export function activeDateLocale(): Locale {
  return activeLocale;
}

/**
 * An ISO date as a local date — the ISO string directly would mean UTC
 * midnight and thus, west of Greenwich, the previous day. An impossible date
 * (31 February) gives `null` instead of silently rolling over into March.
 */
export function isoLocalDate(iso: string): Date | null {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return !y || date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d ? null : date;
}

/** Weekday like `Date.getDay()`: 0 = Sunday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * The name of a weekday (`Date.getDay()`: 0 = Sunday) in the app language —
 * `short` for selection buttons ("Mo"), `long` for their tooltip ("Monday").
 */
export function formatWeekday(day: Weekday, width: 'short' | 'long'): string {
  // 1 January 2023 was a Sunday.
  const name = format(new Date(2023, 0, 1 + day), width === 'short' ? 'EEEEEE' : 'EEEE', { locale: activeLocale });
  // date-fns writes weekdays in lower case in Spanish and French ("lu"); as
  // the label of a button they stand on their own and start with a capital.
  return name.charAt(0).toLocaleUpperCase() + name.slice(1);
}

/** The seven weekdays, starting with the first one of the week: the one chosen, else the app language's (enUS: Sunday, otherwise Monday). */
export function weekdaysInLocaleOrder(): Weekday[] {
  const first = activeLocale.options?.weekStartsOn ?? 0;
  return Array.from({ length: 7 }, (_, i) => ((first + i) % 7) as Weekday);
}
