import type { MouseEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown10, ArrowDownAZ, ArrowDownZA, CalendarArrowDown, CalendarArrowUp, CalendarClock, CalendarRange,
  Box, Check, GripVertical, Layers, LayoutGrid, List, Search, StretchHorizontal, X, type LucideIcon,
} from '../../lib/emeraldIconSet';
import type { ViewMode, SortMode } from '../../store/uiStore';
import type { ListGroupBy } from './ListPage';
import IconToggleGroup from './IconToggleGroup';
import { SwitchRow } from './Switch';

/* Icon per mode: the layout appears as an icon bar (label in
   title/aria-label), the sorting as menu rows with icon and text. */
export const VIEW_ICONS: Record<ViewMode, LucideIcon> = {
  list: List,
  cards: LayoutGrid,
  cards_wide: StretchHorizontal,
  timeline: CalendarRange,
};
/** Order of the sort choice when the caller specifies no `sortModes`.
 *  `count_desc` and `manual` are deliberately missing: only some collections
 *  have anything to count or an order of their own. */
const DEFAULT_SORT_MODES: readonly SortMode[] = ['date_desc', 'date_asc', 'alpha_asc', 'alpha_desc'];

const SORT_ICONS: Record<SortMode, LucideIcon> = {
  date_desc: CalendarArrowDown,
  date_asc: CalendarArrowUp,
  alpha_asc: ArrowDownAZ,
  alpha_desc: ArrowDownZA,
  count_desc: ArrowDown10,
  manual: GripVertical,
  due_asc: CalendarClock,
};

/** Which date a list's date sort compares; it comes first
 *  in its label ("Created · newest"). */
export type SortDateField = 'created' | 'updated' | 'deleted';

const SORT_DATE_KEYS: Record<SortDateField, string> = {
  created: 'listView.dateCreated',
  updated: 'listView.dateUpdated',
  deleted: 'listView.dateDeleted',
};

/**
 * A second sort below the list's own: the order of what is listed under each
 * item (the entries under a tag). Its own heading; the same rows.
 */
export interface SubSort {
  label: string;
  sort: SortMode;
  onSort: (s: SortMode) => void;
  /** Default: the four date and name modes. */
  sortModes?: readonly SortMode[];
  sortDate?: SortDateField;
}

/** A display toggle: a preference of the view, not a filter; it does not count
 *  towards `activeFilterCount` and stays put on reset. */
export interface DisplayToggle {
  label: string;
  icon?: LucideIcon;
  checked: boolean;
  onChange: (next: boolean) => void;
}

/**
 * The search field of a list, in its head (`ViewHeader`); the caller sets the
 * width via `className`.
 */
export function ListSearchField({ value, onChange, placeholder, className = '' }: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={`list-search-field flex items-center gap-2.5 rounded-md px-2.5 h-8 ${className}`}>
      <Search size={16} className="list-toolbar-chip-label flex-shrink-0" />
      <input
        type="text"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="list-toolbar-input bg-transparent outline-none w-full min-w-0 selectable text-sm"
      />
      {value && (
        <button onClick={() => onChange('')} className="list-toolbar-clear rounded-sm transition-colors flex-shrink-0">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

/** The timeline groups by month over the *sorted* list:
 *  Newest/Oldest first reverse it and remain selectable, the alphabetical modes
 *  would scramble the month order and are therefore disabled. The
 *  timeline disables grouping entirely: there the months group. */
const sortBlockedInTimeline = (v: SortMode) => v !== 'date_desc' && v !== 'date_asc';

/** A section of a head menu, under a heading in the look of the context menus' section labels. */
export function MenuSection({ label, showLabel = true, children }: {
  label: string;
  /** Off where the heading would only repeat the button that opened the menu. */
  showLabel?: boolean;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="view-menu-section">
      {showLabel && <div className="context-menu-label" aria-hidden>{label}</div>}
      {children}
    </div>
  );
}

/** One choice of a head menu: a row with its icon, ticked while it is the current one. */
export function MenuChoice({ icon, label, checked, disabled, title, onPick, onContextMenu, wrap }: {
  icon?: ReactNode;
  label: string;
  /** A label longer than the menu wraps instead of being cut (a sort by a building-block value with its direction). */
  wrap?: boolean;
  checked: boolean;
  disabled?: boolean;
  title?: string;
  onPick: () => void;
  /** A menu of its own for the choice — a view's in the side area's view switch. */
  onContextMenu?: (event: MouseEvent<HTMLElement>) => void;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      disabled={disabled}
      title={title}
      onClick={onPick}
      onContextMenu={onContextMenu}
      className={`menu-item${checked ? ' menu-item--checked' : ''}`}
    >
      {icon}
      <span className={`flex-1 min-w-0 ${wrap ? 'break-words leading-snug' : 'truncate'}`}>{label}</span>
      <span className="w-3 flex-shrink-0 inline-flex">{checked && <Check size={12} />}</span>
    </button>
  );
}

/** The label of every sort mode, the date ones naming the date they compare ("Created · newest"). */
function useSortLabels(dateField: SortDateField = 'created'): Record<SortMode, string> {
  const { t } = useTranslation();
  const field = t(SORT_DATE_KEYS[dateField]);
  return {
    date_desc: t('listView.sortNewest', { field }),
    date_asc: t('listView.sortOldest', { field }),
    alpha_asc: t('listView.sortAlphaAsc'),
    alpha_desc: t('listView.sortAlphaDesc'),
    count_desc: t('listView.sortCountDesc'),
    manual: t('listView.sortManual'),
    due_asc: t('listView.sortDueAsc'),
  };
}

/** The sort modes as menu rows; in the timeline the ones that would scramble the months are dimmed. */
function SortChoices<S extends SortMode>({ value, modes, onChange, dateField, isDisabled, disabledHint }: {
  value: S;
  modes: readonly S[];
  onChange: (s: S) => void;
  dateField?: SortDateField;
  isDisabled?: (s: S) => boolean;
  disabledHint?: string;
}) {
  const labels = useSortLabels(dateField);
  return (
    <>
      {modes.map((mode) => {
        const Icon: LucideIcon = SORT_ICONS[mode];
        const disabled = isDisabled?.(mode) ?? false;
        return (
          <MenuChoice
            key={mode}
            icon={<Icon size={14} className="flex-shrink-0" />}
            label={labels[mode]}
            checked={value === mode}
            disabled={disabled}
            title={disabled ? disabledHint : undefined}
            onPick={() => onChange(mode)}
          />
        );
      })}
    </>
  );
}

export interface DisplayOptionsProps {
  view?: ViewMode;
  onView?: (v: ViewMode) => void;
  viewOptions?: { value: ViewMode; label: string }[];
  /** Under the layout buttons, in the same section. */
  displayToggles?: DisplayToggle[];
  /** The grouping axis; if it is missing, its section is omitted. See ListGroupBy. */
  groupBy?: ListGroupBy;
}

/** Whether the "Display" menu has anything to offer. */
export function hasDisplayOptions({ view, onView, viewOptions, displayToggles = [], groupBy }: DisplayOptionsProps): boolean {
  const layouts = view !== undefined && onView !== undefined && (viewOptions?.length ?? 4) > 1;
  return layouts || displayToggles.length > 0 || !!groupBy;
}

/**
 * The "Display" menu of a list's head: the layout (list, cards, large cards,
 * timeline), the view's preferences below it, then the grouping. What a list
 * does not have falls away.
 */
export function DisplayOptions({ view, onView, viewOptions: viewOptionsProp, displayToggles = [], groupBy }: DisplayOptionsProps) {
  const { t } = useTranslation();
  const viewOptions = viewOptionsProp ?? [
    { value: 'list' as const, label: t('listView.list') },
    { value: 'cards' as const, label: t('listView.cards') },
    { value: 'cards_wide' as const, label: t('listView.cardsWide') },
    { value: 'timeline' as const, label: t('listView.timeline') },
  ];
  const inTimeline = view === 'timeline';
  const showLayouts = view !== undefined && onView !== undefined && viewOptions.length > 1;
  const timelineHint = t('listView.notAvailableInTimeline');

  return (
    <>
      {(showLayouts || displayToggles.length > 0) && (
        <MenuSection label={t('listView.view')} showLabel={!!groupBy}>
          {showLayouts && (
            <div className="view-menu-row">
              <IconToggleGroup fill label={t('listView.view')} options={viewOptions} icons={VIEW_ICONS} value={view!} onChange={onView!} />
            </div>
          )}
          {displayToggles.map((toggle) => <SwitchRow key={toggle.label} {...toggle} />)}
        </MenuSection>
      )}
      {groupBy?.options && (
        <MenuSection label={t('listView.grouping')}>
          {groupBy.options.map(({ value, label, icon: Icon }) => (
            <MenuChoice
              key={value}
              icon={<Icon size={14} className="flex-shrink-0" />}
              label={label}
              checked={groupBy.value === value}
              onPick={() => groupBy.onChange(value)}
            />
          ))}
        </MenuSection>
      )}
      {/* In the timeline the months group; the switch has no effect there
          and stays disabled instead of disappearing. */}
      {groupBy && !groupBy.options && (
        <MenuSection label={t('listView.grouping')}>
          <SwitchRow
            icon={Layers}
            label={t('listView.groupBy', { label: groupBy.label ?? t('listView.category') })}
            checked={groupBy.value === 'grouped'}
            onChange={(on) => groupBy.onChange(on ? 'grouped' : 'flat')}
            disabled={inTimeline}
            title={inTimeline ? timelineHint : undefined}
          />
        </MenuSection>
      )}
    </>
  );
}

export interface SortOptionsProps {
  sort?: SortMode;
  onSort?: (s: SortMode) => void;
  /** Which sort modes are on offer, in this order. */
  sortModes?: readonly SortMode[];
  /** Which date the date sort compares; default `created`. */
  sortDate?: SortDateField;
  /** The timeline shows: name and count sorts are dimmed, a date applies. */
  inTimeline?: boolean;
  subSort?: SubSort;
  /**
   * The words of a sort the list has that none of `sortModes` is — a view
   * sorted by a building-block value: a checked row above the modes, which
   * then show unchecked; picking one of them replaces it.
   */
  otherSort?: string;
}

export function hasSortOptions({ sort, onSort, subSort }: SortOptionsProps): boolean {
  return (sort !== undefined && onSort !== undefined) || !!subSort;
}

/** The "Sort" menu of a list's head: the list's own sort, then a second one for what is listed under each item. */
export function SortOptions({ sort, onSort, sortModes = DEFAULT_SORT_MODES, sortDate, inTimeline, subSort, otherSort }: SortOptionsProps) {
  const { t } = useTranslation();
  return (
    <>
      {sort !== undefined && onSort && (
        <MenuSection label={t('listView.sort')} showLabel={!!subSort}>
          {otherSort && (
            // Ticked as the current sort; picking a mode below replaces it. In the
            // timeline a date sort applies instead, so it shows unticked there.
            <MenuChoice icon={<Box size={14} className="flex-shrink-0" />} label={otherSort} checked={!inTimeline} onPick={() => {}} wrap />
          )}
          <SortChoices
            // In the timeline a date applies (`groupByMonth`); the saved
            // sorting stays and applies again as soon as it is left.
            value={inTimeline && sortBlockedInTimeline(sort) ? 'date_desc' : sort}
            modes={sortModes}
            onChange={onSort}
            dateField={sortDate}
            isDisabled={inTimeline ? sortBlockedInTimeline : undefined}
            disabledHint={t('listView.notAvailableInTimeline')}
          />
        </MenuSection>
      )}
      {subSort && (
        <MenuSection label={subSort.label}>
          <SortChoices
            value={subSort.sort}
            modes={subSort.sortModes ?? DEFAULT_SORT_MODES}
            onChange={subSort.onSort}
            dateField={subSort.sortDate}
          />
        </MenuSection>
      )}
    </>
  );
}
