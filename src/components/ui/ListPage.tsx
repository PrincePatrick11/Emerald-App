import { Fragment, type MouseEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { LucideIcon } from 'lucide-react';
import CollapsibleGroupHeader from './CollapsibleGroupHeader';
import EmptyState, { NoResults, type EmptyStateProps } from './EmptyState';
import {
  DisplayOptions, hasDisplayOptions, hasSortOptions, SortOptions, type DisplayToggle, type SortDateField, type SubSort,
} from './ListToolbar';
import ViewHeader from './ViewHeader';
import { ENTRY_TITLE_HEADING_CLASSES } from './EntryDetailFrame';
import FilterPanel, { type FilterPanelProps } from './FilterPanel';
import type { ViewMode, SortMode, GroupingMode } from '../../store/uiStore';
import { isCardView, isWideCardView } from '../../lib/viewMode';
import { useSettingsStore } from '../../store/settingsStore';

export interface ListGroup<T> {
  /** Stable key for React lists; defaults to `label` when omitted. */
  key?: string;
  /** Empty string renders no header/divider (e.g. a flat, ungrouped bucket). */
  label: string;
  items: T[];
}

export type ListGrouping<T> =
  | { mode: 'flat' }
  | { mode: 'timeline'; groups: ListGroup<T>[] }
  | {
      mode: 'category';
      groups: ListGroup<T>[];
      renderGroupHeader?: (group: ListGroup<T>) => ReactNode;
      /** Collapsed groups render only their header — the chevron lives in the
       *  caller's renderGroupHeader (CollapsibleGroupHeader's onToggleCollapse). */
      isGroupCollapsed?: (group: ListGroup<T>) => boolean;
    }
  | { mode: 'custom'; render: () => ReactNode };

/** Rendered as `EmptyState`; the `icon` is usually the view's rail icon. */
export type ListEmptyState = EmptyStateProps;

export interface ListGroupBy {
  value: GroupingMode;
  onChange: (g: GroupingMode) => void;
  /** What is grouped by, in the view's own words: "Type" in the trash.
   *  Default: "Category". */
  label?: string;
  /** More than one way to group (tasks: none, category, due date): a select
   *  like the sort's instead of the switch; `label` is then unused. */
  options?: { value: GroupingMode; label: string; icon: LucideIcon }[];
}

/** The head's main action: jade with "+", or red (`danger`) with
 *  its own icon when the page's main action destroys (emptying the trash). */
export interface ListPrimaryAction {
  label: string;
  onClick: () => void;
  danger?: boolean;
  /** Replaces the "+". */
  icon?: ReactNode;
  disabled?: boolean;
}

/** A compact icon button of the head; the click's event places a menu at the button. */
export interface ListExtraAction {
  label: string;
  icon: ReactNode;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Shows the label beside the icon, in every width ("Done" of a selection). */
  labelled?: boolean;
}

interface ListFilters {
  /** Counts for the reset button of the "No results" notice. */
  activeFilterCount: number;
  /** Clears the filters, the same button; in the filter menu itself the
   *  "All" row of each list does that. */
  onClearAll?: () => void;
  panelProps: FilterPanelProps;
}

interface ListPageBaseProps<T> {
  // The head (`ViewHeader`): search, actions, and the Display, Sort and Filter
  // menus; the title below it.
  /** Only the title: no icon, no number. The icon is already in the rail,
   *  and counting is not done in the sections below (equally plain everywhere). */
  title?: string;
  /** The labelled button at the end of the head ("New …"). */
  primaryAction?: ListPrimaryAction;
  /** Compact icon buttons just before the primary action, in the head: the
   *  Trash's confirmation and selection, the Entries' selection. The label is
   *  in the tooltip unless `labelled`. */
  extraActions?: ListExtraAction[];

  // The head's Display and Sort menus. The layout (`view`, list/cards/…) and
  // the sorting are optional like `groupBy`: without a handler that part is left out.
  view?: ViewMode;
  sort?: SortMode;
  onView?: (v: ViewMode) => void;
  onSort?: (s: SortMode) => void;
  viewOptions?: { value: ViewMode; label: string }[];
  /** Which sort modes are on offer; default: the four date/alphabetical modes. */
  sortModes?: readonly SortMode[];
  /** Which date the date sort compares (label "Created · newest"). */
  sortDate?: SortDateField;
  /** Preferences of the view, below its layout buttons: not filters, they do
   *  not count as active ones and stay put on a reset (tasks: "Show completed"). */
  displayToggles?: DisplayToggle[];
  /** The grouping axis of the Display menu, as one object so that value and
   *  handler cannot go missing individually and the name is not confused with
   *  `grouping` below, which describes the structure of the content.
   *  Without it the menu shows only the layout (templates: they
   *  have nothing to group). */
  groupBy?: ListGroupBy;
  /** A second sort for what is listed under each item (the entries under a tag). */
  subSort?: SubSort;
  /** A sort none of `sortModes` is, in words — shown checked above them (`SortOptions`). */
  otherSort?: string;
  search?: string;
  onSearch?: (v: string) => void;

  // FilterPanel (omit entirely for views with no filter concept)
  filters?: ListFilters;

  // Content
  items: T[];
  itemKey: (item: T) => string;

  /** Above the content, also in the empty and "No results" case: the
   *  section heading of the main area (blocks: the custom blocks with a
   *  chevron, above the built-in ones). */
  contentHeader?: ReactNode;
  /** Below the content, also in the empty and "No results" case: a
   *  second area of the same module (blocks: the built-in ones). */
  contentFooter?: ReactNode;

  cardsClassName?: string;
  /** Grid of the "Large cards" view: one column instead of three.
   *  A separate prop instead of a variant of `cardsClassName`, because modules may
   *  fill the wide card differently. */
  wideCardsClassName?: string;
  /** <ContextMenu> stays caller-owned since its trigger is wired inside renderItem. */
  contextMenuSlot?: ReactNode;
}

/**
 * `grouping: { mode: 'custom' }` hands 100% of content rendering to the
 * caller (used by views whose grouping doesn't fit `category`/`timeline`,
 * e.g. Trash, and collections drawing their own list) — so it's the only mode where renderItem/isEmpty/
 * emptyState/hasNoResults don't apply. Every other mode requires them.
 */
type ListPageContentProps<T> =
  | {
      grouping: Exclude<ListGrouping<T>, { mode: 'custom' }>;
      renderItem: (item: T) => ReactNode;
      /** True empty state: no items exist at all (independent of search/filters). */
      isEmpty: boolean;
      emptyState: ListEmptyState;
      /** Search/filter produced zero results (only checked when `isEmpty` is false). */
      hasNoResults: boolean;
    }
  | {
      grouping: Extract<ListGrouping<T>, { mode: 'custom' }>;
      renderItem?: undefined;
      isEmpty?: undefined;
      emptyState?: undefined;
      hasNoResults?: undefined;
    };

type ListPageProps<T> = ListPageBaseProps<T> & ListPageContentProps<T>;

const DEFAULT_CARDS_CLASSNAME = 'grid grid-cols-3 gap-3';
const DEFAULT_WIDE_CARDS_CLASSNAME = 'grid grid-cols-1 gap-3';
const LIST_CLASSNAME = 'space-y-1.5';
const GROUPS_CLASSNAME = 'space-y-6';

/** What `ListBody` draws: the items in a layout, grouped or not, or the empty and "No results" notices. */
export interface ListBodyProps<T> {
  view?: ViewMode;
  items: T[];
  itemKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  grouping: Exclude<ListGrouping<T>, { mode: 'custom' }>;
  isEmpty: boolean;
  emptyState?: ListEmptyState;
  hasNoResults: boolean;
  /** Drawn for "No results", also when no group is left. */
  noResults: ReactNode;
  cardsClassName?: string;
  wideCardsClassName?: string;
}

/**
 * The content of a list without its head: rows or cards, flat, by month or
 * in groups — `ListPage`'s, and a section's on a page of several.
 */
export function ListBody<T>({
  view, items, itemKey, renderItem, grouping, isEmpty, emptyState, hasNoResults, noResults,
  cardsClassName = DEFAULT_CARDS_CLASSNAME, wideCardsClassName = DEFAULT_WIDE_CARDS_CLASSNAME,
}: ListBodyProps<T>) {
  // Without a view axis there is only the list; cards are a choice that
  // such a view does not offer.
  const renderItems = (subset: T[]) =>
    view !== undefined && isCardView(view) ? (
      <div className={isWideCardView(view) ? wideCardsClassName : cardsClassName}>
        {subset.map((item) => <Fragment key={itemKey(item)}>{renderItem(item)}</Fragment>)}
      </div>
    ) : (
      <div className={LIST_CLASSNAME}>
        {subset.map((item) => <Fragment key={itemKey(item)}>{renderItem(item)}</Fragment>)}
      </div>
    );

  if (isEmpty) return emptyState ? <EmptyState {...emptyState} /> : null;

  if (hasNoResults) return <>{noResults}</>;

  if (grouping.mode === 'flat') return renderItems(items);

  if (grouping.mode === 'timeline') {
    return (
      <div className="space-y-6">
        {grouping.groups.map((group) => (
          <div key={group.key ?? group.label}>
            {group.label && <CollapsibleGroupHeader label={group.label} />}
            {renderItems(group.items)}
          </div>
        ))}
      </div>
    );
  }

  // mode === 'category'
  // Empty groups are dropped centrally here: the category list is global,
  // so a category used by one view would otherwise also show up as an empty header
  // in another.
  // If no group remains, the "No results" notice kicks in,
  // which hasNoResults would otherwise supply.
  const groups = grouping.groups.filter((group) => group.items.length > 0);
  if (groups.length === 0) return <>{noResults}</>;
  return (
    <div className={GROUPS_CLASSNAME}>
      {groups.map((group) => (
        <div key={group.key ?? group.label}>
          {grouping.renderGroupHeader?.(group)}
          {grouping.isGroupCollapsed?.(group) ? null : renderItems(group.items)}
        </div>
      ))}
    </div>
  );
}

export default function ListPage<T>({
  title,
  primaryAction,
  extraActions,
  view,
  sort,
  onView,
  onSort,
  viewOptions,
  sortModes,
  sortDate,
  displayToggles,
  groupBy,
  subSort,
  otherSort,
  search,
  onSearch,
  filters,
  items,
  itemKey,
  renderItem,
  isEmpty,
  emptyState,
  hasNoResults,
  grouping,
  contentHeader,
  contentFooter,
  cardsClassName,
  wideCardsClassName,
  contextMenuSlot,
}: ListPageProps<T>) {
  const { t } = useTranslation();
  const readable = useSettingsStore((s) => s.settings.editor.readableLineLength);

  // One button clears search and filters together; which of them was active does not matter.
  const activeFilterCount = filters?.activeFilterCount ?? 0;
  const canReset = !!search?.trim() || activeFilterCount > 0;
  const noResults = (
    <NoResults
      query={search}
      filtered={activeFilterCount > 0}
      onReset={canReset ? () => {
        onSearch?.('');
        filters?.onClearAll?.();
      } : undefined}
    />
  );

  const renderContent = () => {
    // Custom mode owns 100% of its content — checked first so callers don't
    // need to pass meaningless isEmpty/hasNoResults values to opt out.
    if (grouping.mode === 'custom') return grouping.render();
    return (
      <ListBody<T>
        view={view}
        items={items}
        itemKey={itemKey}
        renderItem={renderItem!}
        grouping={grouping}
        isEmpty={isEmpty!}
        emptyState={emptyState}
        hasNoResults={hasNoResults!}
        noResults={noResults}
        cardsClassName={cardsClassName}
        wideCardsClassName={wideCardsClassName}
      />
    );
  };

  const displayProps = { view, onView, viewOptions, displayToggles, groupBy };
  const sortProps = { sort, onSort, sortModes, sortDate, inTimeline: view === 'timeline', subSort, otherSort };

  return (
    // The head keeps the area's width; title and content stand in the page
    // column (`.entry-column`), wider here than an entry's (`.list-page`).
    <div className="entry-page list-page h-full flex flex-col" data-readable={readable || undefined}>
      <ViewHeader
        search={search}
        onSearch={onSearch}
        searchPlaceholder={title ? t('search.placeholderIn', { name: title }) : t('search.placeholder')}
        primaryAction={primaryAction}
        extraActions={extraActions}
        display={hasDisplayOptions(displayProps) ? <DisplayOptions {...displayProps} /> : undefined}
        sort={hasSortOptions(sortProps) ? <SortOptions {...sortProps} /> : undefined}
        // A filter that is no list of chips (conditions on block values) needs room for its rows.
        filter={filters ? { content: <FilterPanel {...filters.panelProps} />, active: filters.activeFilterCount, roomy: !!filters.panelProps.extra } : undefined}
      />

      <div className="entry-page-scroll flex-1 overflow-y-auto">
        <div className="page-inset entry-column pt-5 pb-6">
          {title && <h1 className={`${ENTRY_TITLE_HEADING_CLASSES} truncate mb-5`}>{title}</h1>}
          {contentHeader}
          {renderContent()}
          {contentFooter}
        </div>
      </div>

      {contextMenuSlot}
    </div>
  );
}
