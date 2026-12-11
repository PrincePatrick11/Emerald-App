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
 * The two built on `Intl` instead (`formatDateRange`, `formatIsoDateShort`)
 * cannot see that locale and check `dateOptions` themselves.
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
 * The same as short as it gets, for the narrow left list: day and month
 * ("Dec 12", de "12. Dez."), the year only when it is not this one.
 */
export function formatIsoDateShort(iso: string): string {
  const date = isoLocalDate(iso);
  if (!date) return iso;
  const thisYear = date.getFullYear() === new Date().getFullYear();
  if (dateOptions.dateFormat !== 'language') {
    const pattern = DATE_PATTERNS[dateOptions.dateFormat];
    return format(date, thisYear ? pattern.dayMonth : pattern.full);
  }
  const year = thisYear ? undefined : 'numeric';
  return new Intl.DateTimeFormat(activeLocale.code, { day: 'numeric', month: 'short', year }).format(date);
}

/**
 * An ISO date as a local date — the ISO string directly would mean UTC
 * midnight and thus, west of Greenwich, the previous day. An impossible date
 * (31 February) gives `null` instead of silently rolling over into March.
 */
function isoLocalDate(iso: string): Date | null {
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
