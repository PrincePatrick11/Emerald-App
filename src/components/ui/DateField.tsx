import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { addDays, addMonths, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight } from '../../lib/emeraldIconSet';
import AnchoredPopover from './AnchoredPopover';
import Button from './Button';
import {
  activeDateLocale, formatDateTime, formatIsoDate, formatMonthGroup, isoLocalDate, formatTimeOfDay, formatWeekday, parseTimeOfDay, weekdaysInLocaleOrder,
} from '../../lib/formatDate';
import { localMomentDate } from '../../lib/blocks/moment';
import { isoDayOrNull, localIsoDay } from '../../lib/helpers';

/**
 * The one way to enter a date: a field that shows the chosen day as the lists
 * write it (Settings → General → date format, not the operating system's
 * format a native date input would use), and on a click a month calendar
 * whose weeks start on the chosen day. Today is ringed, the chosen day in
 * jade; the arrow keys move through the days, Enter or a click takes one.
 * "Today" and — where the date may be empty — "Clear" below. Stores and hands
 * over the ISO day (`YYYY-MM-DD`), '' for none.
 */
/** The calendar's popover, drawn on `body`: what a menu around a date field counts as inside itself. */
export const DATE_CALENDAR_SELECTOR = '.date-calendar';

export default function DateField({ value, onChange, disabled, clearable = true, placeholder, ariaLabel, className = 'prop-value-btn' }: {
  /** The ISO day, or '' / `null` for none. */
  value: string | null;
  onChange: (iso: string) => void;
  disabled?: boolean;
  /** Whether "Clear" is offered. */
  clearable?: boolean;
  /** Shown while no day is set; "Choose a date" by default. */
  placeholder?: string;
  ariaLabel: string;
  /** The trigger's look, the place's field: a value button by default. */
  className?: string;
}) {
  const { t } = useTranslation();
  const chosen = value && isoDayOrNull(value) ? isoLocalDate(value) : null;
  const text = value && chosen ? formatIsoDate(value) : placeholder ?? t('dateField.choose');
  return (
    <AnchoredPopover
      align="right"
      wrapperClassName="relative min-w-0"
      className="date-calendar"
      trigger={({ open, toggle }) => (
        <FieldButton text={text} empty={!chosen} open={open} toggle={toggle} disabled={disabled} ariaLabel={ariaLabel} className={className} />
      )}
    >
      {(close) => (
        <Calendar
          chosen={chosen}
          onPick={(day) => { onChange(localIsoDay(day)); close(); }}
          onClear={clearable && value ? () => { onChange(''); close(); } : undefined}
        />
      )}
    </AnchoredPopover>
  );
}

/**
 * `DateField` with a time of day: a moment stored as a local
 * `yyyy-MM-ddTHH:mm` (a block's own moment). The field shows it in the chosen
 * date format and clock (`formatDateTime`); the popover holds the same
 * calendar — a picked day keeps the time — and a time field below it that
 * reads the time as the chosen clock writes it or typed plainly
 * (`parseTimeOfDay`), taken on Enter or when it loses the focus. A new moment
 * starts at the current time.
 */
export function DateTimeField({
  value, onChange, disabled, placeholder, ariaLabel, className = 'prop-value-btn', clearable = true, align = 'right', show = formatDateTime,
}: {
  /** The local moment, or '' / `null` for none. */
  value: string | null;
  onChange: (moment: string) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel: string;
  className?: string;
  /** Whether "Clear" is offered. */
  clearable?: boolean;
  /** Which edge of the field the calendar lines up with. */
  align?: 'left' | 'right';
  /** What the field shows of the moment: date and time by default (an entry's head shows the day). */
  show?: (moment: Date) => string;
}) {
  const { t } = useTranslation();
  const chosen = value ? localMomentDate(value) : null;
  const text = chosen ? show(chosen) : placeholder ?? t('dateField.choose');
  const write = (day: Date, hours: number, minutes: number) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    onChange(`${localIsoDay(day)}T${pad(hours)}:${pad(minutes)}`);
  };
  return (
    <AnchoredPopover
      align={align}
      wrapperClassName="relative min-w-0"
      className="date-calendar"
      trigger={({ open, toggle }) => (
        <FieldButton text={text} empty={!chosen} open={open} toggle={toggle} disabled={disabled} ariaLabel={ariaLabel} className={className} />
      )}
    >
      {(close) => {
        const time = chosen ?? new Date();
        return (
          <Calendar
            chosen={chosen}
            onPick={(day) => write(day, time.getHours(), time.getMinutes())}
            onClear={clearable && value ? () => { onChange(''); close(); } : undefined}
          >
            <label className="flex items-center gap-2 text-xs text-muted">
              <span className="flex-1">{t('dateField.time')}</span>
              {/* Re-keyed so a picked day or a committed time resets the typed text. */}
              <TimeInput
                key={formatTimeOfDay(time)}
                time={time}
                unset={!chosen}
                onChange={(hours, minutes) => write(chosen ?? new Date(), hours, minutes)}
              />
            </label>
          </Calendar>
        );
      }}
    </AnchoredPopover>
  );
}

/** The time of day as text in the chosen clock; a time it cannot read puts the last one back. `unset`: no moment yet, so even the shown time is taken. */
function TimeInput({ time, unset, onChange }: { time: Date; unset: boolean; onChange: (hours: number, minutes: number) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState(() => formatTimeOfDay(time));
  const commit = () => {
    const parsed = parseTimeOfDay(text);
    if (!parsed) { setText(formatTimeOfDay(time)); return; }
    if (unset || parsed.hours !== time.getHours() || parsed.minutes !== time.getMinutes()) onChange(parsed.hours, parsed.minutes);
  };
  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
      aria-label={t('dateField.time')}
      className="date-calendar-time"
    />
  );
}

/** The field itself: the place's look, a calendar icon, the date or the placeholder. */
function FieldButton({ text, empty, open, toggle, disabled, ariaLabel, className }: {
  text: string;
  empty: boolean;
  open: boolean;
  toggle: () => void;
  disabled?: boolean;
  ariaLabel: string;
  className: string;
}) {
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={`${ariaLabel}: ${text}`}
      title={text}
      className={`date-field ${className}${empty ? ' date-field--empty' : ''}`}
    >
      <CalendarDays size={14} className="flex-shrink-0" />
      <span className="min-w-0 truncate">{text}</span>
    </button>
  );
}

/** The month grid: six weeks, always, so the popover keeps its height from month to month. `children` stand below it (a time). */
function Calendar({ chosen, onPick, onClear, children }: {
  chosen: Date | null;
  onPick: (day: Date) => void;
  onClear?: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const today = useMemo(() => new Date(), []);
  const [focused, setFocused] = useState<Date>(chosen ?? today);
  const [month, setMonth] = useState<Date>(startOfMonth(chosen ?? today));
  const gridRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const locale = activeDateLocale();
  const days = useMemo(() => {
    const first = startOfWeek(month, { locale });
    return Array.from({ length: 42 }, (_, i) => addDays(first, i));
  }, [month, locale]);

  // The day the keys moved to takes the focus — not on opening, where the focus stays on the trigger.
  useEffect(() => {
    if (!moved.current) return;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${localIsoDay(focused)}"]`)?.focus();
  }, [focused, month]);

  const moveTo = (day: Date) => {
    moved.current = true;
    setFocused(day);
    if (!isSameMonth(day, month)) setMonth(startOfMonth(day));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step !== undefined) { e.preventDefault(); moveTo(addDays(focused, step)); return; }
    if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); moveTo(addMonths(focused, e.key === 'PageUp' ? -1 : 1)); }
  };

  const chosenKey = chosen ? localIsoDay(chosen) : null;
  const focusKey = localIsoDay(focused);
  const todayKey = localIsoDay(today);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        <Button tone="neutral" small compact onClick={() => setMonth(addMonths(month, -1))} aria-label={t('dateField.previousMonth')} title={t('dateField.previousMonth')}>
          <ChevronLeft size={14} />
        </Button>
        <span className="flex-1 text-center text-[13px] font-semibold text-primary capitalize">{formatMonthGroup(month)}</span>
        <Button tone="neutral" small compact onClick={() => setMonth(addMonths(month, 1))} aria-label={t('dateField.nextMonth')} title={t('dateField.nextMonth')}>
          <ChevronRight size={14} />
        </Button>
      </div>
      <div ref={gridRef} role="grid" aria-label={formatMonthGroup(month)} className="date-calendar-grid" onKeyDown={onKeyDown}>
        {weekdaysInLocaleOrder().map((wd) => (
          <span key={wd} className="date-calendar-weekday" title={formatWeekday(wd, 'long')}>{formatWeekday(wd, 'short')}</span>
        ))}
        {days.map((day) => {
          const key = localIsoDay(day);
          const isChosen = key === chosenKey;
          const isFocus = key === focusKey;
          return (
            <button
              key={key}
              type="button"
              data-day={key}
              tabIndex={isFocus ? 0 : -1}
              aria-pressed={isChosen}
              aria-label={format(day, 'PPPP', { locale })}
              onClick={() => onPick(day)}
              className={`date-calendar-day${isSameMonth(day, month) ? '' : ' date-calendar-day--outside'}${
                key === todayKey ? ' date-calendar-day--today' : ''}${isChosen ? ' date-calendar-day--chosen' : ''}`}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
      {children}
      <div className="flex items-center justify-between gap-2">
        <Button tone="neutral" small onClick={() => onPick(today)}>{t('dateField.today')}</Button>
        {onClear && <Button tone="neutral" small onClick={onClear}>{t('dateField.clear')}</Button>}
      </div>
    </div>
  );
}
