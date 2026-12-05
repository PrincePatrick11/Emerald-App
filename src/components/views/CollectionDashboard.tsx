import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import Dashboard, { type DashboardEmptyState, type DashboardGroup, type DashboardPrimaryAction } from '../ui/Dashboard';
import DashboardItem, { CardContent, RowContent } from '../ui/DashboardItem';
import ContextMenu, { type ContextMenuAction } from '../ui/ContextMenu';
import EmptyState, { NoResults } from '../ui/EmptyState';
import type { DisplayToggle, SortDateField, SubSort } from '../ui/ListToolbar';
import type { DashboardGroupBy } from '../ui/Dashboard';
import { sortItems } from '../../lib/sortItems';
import { groupByMonth } from '../../lib/groupBy';
import { isCardView } from '../../lib/viewMode';
import { useSessionState } from '../../store/sessionStore';
import { useInStack } from '../layout/areas/AreaContext';
import { useUIStore, type GroupingMode, type ListPrefs, type SortMode, type ViewMode } from '../../store/uiStore';
import type { CollectionId } from '../../lib/modules';
import type { ActiveView } from '../../types';

/**
 * One collection's working state: view, sorting and grouping (per vault, through
 * `collectionPrefs`, so they survive a restart), search and filter (for the
 * session, like a dashboard's). A hook of its own so that a view can clear
 * search and filter itself (`reset`) — a deep link, a newly created item they
 * would hide.
 */
export function useCollectionState(id: CollectionId) {
  const prefs = useUIStore((s) => s.collectionPrefs[id]);
  const setCollectionPrefs = useUIStore((s) => s.setCollectionPrefs);
  // In a stack the list shows no search or filter: it keeps its own, empty, apart from the full view's.
  const scope = `${useInStack() ? 'stack:' : ''}collection:${id}`;
  const [search, setSearch] = useSessionState(`${scope}.search`, '');
  const [filter, setFilter] = useSessionState<string[]>(`${scope}.filter`, []);
  return {
    id,
    prefs,
    setPrefs: (patch: Partial<ListPrefs>) => setCollectionPrefs(id, patch),
    search,
    setSearch,
    /** The search as it is compared: trimmed, lower case. */
    query: search.trim().toLowerCase(),
    filter,
    setFilter,
    reset: () => { setSearch(''); setFilter([]); },
  };
}

type CollectionState = ReturnType<typeof useCollectionState>;

/** A filter value of a collection: a chip in the sidebar and the test behind it. */
interface CollectionChip<T> {
  value: string;
  label: string;
  emoji?: string;
  /** A small icon instead of an emoji (a priority's flag, a tag's colour). */
  icon?: ReactNode;
  /** Shown on hover, for a label that is short on purpose. */
  hint?: string;
  test: (item: T) => boolean;
}

/** One filter list in the sidebar: an item passes if it matches any of the
 *  selected chips — or, with `match: 'all'`, every one (pictures with all the chosen tags). */
interface CollectionFilter<T> {
  label: string;
  chips: CollectionChip<T>[];
  match?: 'any' | 'all';
}

/** How an item looks in a row and on a card, and what a click on it does:
 *  a page of its own (`view`) or a dialog (`onOpen`). */
type CollectionItemLook = {
  icon?: ReactNode;
  /** The card's larger icon; default `icon`. */
  cardIcon?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  /** At the end of a row, below the meta on a card ("unsaved", a count). */
  trailing?: ReactNode;
} & ({ view: ActiveView; onOpen?: undefined } | { view?: undefined; onOpen: () => void });

interface CollectionDashboardProps<T extends object> {
  state: CollectionState;
  title: string;
  items: readonly T[];
  itemKey: (item: T) => string;
  /** The name: what the name sorts compare and the search looks at. */
  itemTitle: (item: T) => string;
  /** With a date the date sorts are on offer, and the timeline unless `noTimeline`. */
  itemDate?: (item: T) => string;
  dateField?: SortDateField;
  noTimeline?: boolean;
  /** With a count "Most used" is on offer. */
  itemCount?: (item: T) => number;
  /** The items' own order is a sort of its own (`manual`, categories). */
  manualOrder?: boolean;
  /** What the search looks at besides the name. */
  matchesSearch?: (item: T, query: string) => boolean;
  /** Chips in the sidebar, one list or several (tasks: category, priority,
   *  tags, due date). With several an item has to pass every list that has a
   *  selection; chip values must then be unique across the lists. */
  filter?: CollectionFilter<T> | CollectionFilter<T>[];
  /** With a due date "due soonest first" is on offer (`due_asc`). */
  itemDue?: (item: T) => string | null;
  /** Only the list view — items that have no card (tasks with their subtasks). */
  listOnly?: boolean;
  /** Preferences of the view under its layout buttons (tasks: "Show completed"). */
  displayToggles?: DisplayToggle[];
  /** The ways the list can be grouped; `groupItems` makes the groups. Without it there is no grouping section. */
  groupings?: DashboardGroupBy['options'];
  describe: (item: T) => CollectionItemLook;
  /** The item as a whole, for collections whose item is not a plain row or card
   *  (images, a tag being renamed); `undefined` falls back to `describe`. */
  renderItem?: (item: T, layout: 'row' | 'card', openMenu: (item: T, event: React.MouseEvent) => void, sort: SortMode) => ReactNode | undefined;
  /** The groups of the list view for the chosen `grouping`, in their order; `null` leaves it
   *  ungrouped. `Dashboard` draws them — header (`renderGroupHeader`), folding
   *  (`isGroupCollapsed`), and empty groups dropped — as in the entry dashboards. */
  groupItems?: (items: T[], grouping: GroupingMode) => DashboardGroup<T>[] | null;
  renderGroupHeader?: (group: DashboardGroup<T>) => ReactNode;
  isGroupCollapsed?: (group: DashboardGroup<T>) => boolean;
  /** The list view drawn by the collection itself (tags: rows that expand; categories: drag handles).
   *  Gets the searched, filtered and sorted items; empty and "No results" are handled here. */
  renderList?: (items: T[], openMenu: (item: T, event: React.MouseEvent) => void, sort: SortMode) => ReactNode;
  /** The order of what `renderList` shows under each item (the entries under a tag); offered only while it draws. */
  subSort?: SubSort;
  /** A data attribute every item carries with its key, for the deep link that
   *  scrolls to it (`data-tag-id`) — in every view, cards included. */
  itemAttribute?: string;
  /** Items to mark as the target (a deep link's) with `row-target`. */
  highlighted?: (item: T) => boolean;
  contextActions?: (item: T) => ContextMenuAction[];
  primaryAction?: DashboardPrimaryAction;
  emptyState: DashboardEmptyState;
  /** A collapsible heading above the list: collapsed shows nothing below it. */
  collapsed?: boolean;
  /** Still loading: neither the empty state nor "No results" yet. */
  loading?: boolean;
  contentHeader?: ReactNode;
  contentFooter?: ReactNode;
  cardsClassName?: string;
}

/**
 * The one display of every collection — tags, categories, images, templates,
 * blocks, lexicon, symbols — on the same `Dashboard` as the entries: search,
 * filter chips, sorting and view (list, cards, timeline where there is a date)
 * in the right sidebar. An item opens its editor — a page or a dialog — as
 * `describe` says.
 */
export default function CollectionDashboard<T extends object>({
  state, title, items, itemKey, itemTitle, itemDate, dateField = 'updated', noTimeline, itemCount, manualOrder,
  matchesSearch, filter, itemDue, listOnly, displayToggles, groupings, groupItems, renderGroupHeader, isGroupCollapsed, describe, renderItem, renderList, subSort, itemAttribute, highlighted, contextActions, primaryAction, emptyState,
  collapsed = false, loading = false, contentHeader, contentFooter, cardsClassName,
}: CollectionDashboardProps<T>) {
  const { t } = useTranslation();
  // Kept with the key: an item drawn nested inside another (a subtask) is not in `items`.
  const [ctxMenu, setCtxMenu] = useState<{ key: string; item: T; x: number; y: number } | null>(null);
  const { prefs, setPrefs, search, setSearch, query, filter: selected, setFilter, reset } = state;

  const sortModes: SortMode[] = [
    ...(manualOrder ? ['manual' as const] : []),
    ...(itemDate ? ['date_desc' as const, 'date_asc' as const] : []),
    'alpha_asc', 'alpha_desc',
    ...(itemCount ? ['count_desc' as const] : []),
    ...(itemDue ? ['due_asc' as const] : []),
  ];
  const viewOptions: { value: ViewMode; label: string }[] = listOnly ? [{ value: 'list', label: t('listView.list') }] : [
    { value: 'list', label: t('listView.list') },
    { value: 'cards', label: t('listView.cards') },
    ...(itemDate && !noTimeline ? [{ value: 'timeline' as const, label: t('listView.timeline') }] : []),
  ];
  // A saved value this collection does not offer (another version, another
  // collection's habit) falls back to the first one on offer.
  const view = viewOptions.some((o) => o.value === prefs.view) ? prefs.view : viewOptions[0].value;
  const sort = sortModes.includes(prefs.sort) ? prefs.sort : sortModes[0];
  const timeline = view === 'timeline' && !!itemDate;
  const grouping = groupings?.some((o) => o.value === prefs.grouping) ? prefs.grouping : (groupings?.[0]?.value ?? 'flat');

  const searched = query
    ? items.filter((item) => itemTitle(item).toLowerCase().includes(query) || !!matchesSearch?.(item, query))
    : items;
  const filterLists = !filter ? [] : Array.isArray(filter) ? filter : [filter];
  // A selected chip that no longer exists filters nothing.
  const activeIn = (list: CollectionFilter<T>) => list.chips.filter((chip) => selected.includes(chip.value));
  const passes = (list: CollectionFilter<T>, item: T) => {
    const active = activeIn(list);
    if (!active.length) return true;
    return list.match === 'all' ? active.every((chip) => chip.test(item)) : active.some((chip) => chip.test(item));
  };
  const activeChipCount = filterLists.reduce((n, list) => n + activeIn(list).length, 0);
  const filtered = activeChipCount
    ? searched.filter((item) => filterLists.every((list) => passes(list, item)))
    : searched;
  // Each list counts under the others, not under itself: its numbers stay put
  // while you select and deselect within it.
  const baseFor = (list: CollectionFilter<T>) =>
    searched.filter((item) => filterLists.every((other) => other === list || passes(other, item)));
  const sorted = sortItems(filtered, timeline ? 'date_desc' : sort, {
    date: itemDate ?? (() => ''),
    title: itemTitle,
    count: itemCount,
    due: itemDue,
    tiebreak: (a, b) => itemTitle(a).localeCompare(itemTitle(b)),
  });
  // Collapsed and loading look the same: nothing below the heading.
  const hidden = collapsed || loading;
  const shown = hidden ? [] : sorted;
  const cards = isCardView(view);

  const openMenu = (item: T, e: React.MouseEvent) => {
    e.preventDefault();
    setCtxMenu({ key: itemKey(item), item, x: e.clientX, y: e.clientY });
  };

  const renderOne = (item: T) => {
    const own = renderLook(item);
    if (!itemAttribute && !highlighted) return own;
    // A flex wrapper, so that a card still fills its grid cell.
    return (
      <div {...(itemAttribute ? { [itemAttribute]: itemKey(item) } : {})}
        className={`flex rounded-xl ${highlighted?.(item) ? 'row-target' : ''}`}>
        {own}
      </div>
    );
  };

  const renderLook = (item: T) => {
    const layout = cards ? 'card' : 'row';
    const own = renderItem?.(item, layout, openMenu, sort);
    if (own !== undefined) return own;
    const { view: page, onOpen, icon, cardIcon, title: itemName, meta, trailing } = describe(item);
    const target = page ? { view: page } : { onOpen: onOpen! };
    const onContextMenu = contextActions ? (e: React.MouseEvent) => openMenu(item, e) : undefined;
    const look = { icon, cardIcon, title: itemName, meta, trailing };
    return (
      <DashboardItem {...target} layout={layout} onContextMenu={onContextMenu}>
        {cards ? (
          <CardContent icon={look.cardIcon ?? look.icon} title={look.title} meta={look.meta}>
            {!!look.trailing && <div className="mt-1">{look.trailing}</div>}
          </CardContent>
        ) : (
          <>
            <RowContent icon={look.icon} title={look.title} meta={look.meta} />
            {look.trailing}
          </>
        )}
      </DashboardItem>
    );
  };

  // Fresh from `items` where it is there, else as it was opened on (a subtask).
  const ctxItem = ctxMenu ? items.find((item) => itemKey(item) === ctxMenu.key) ?? ctxMenu.item : undefined;
  const custom = !cards && !timeline && renderList;
  const groups = !cards && !timeline && !hidden ? groupItems?.(shown, grouping) ?? null : null;

  const common = {
    title,
    primaryAction,
    view,
    sort,
    sortModes,
    sortDate: dateField,
    viewOptions,
    onView: (v: ViewMode) => setPrefs({ view: v }),
    onSort: (s: SortMode) => setPrefs({ sort: s }),
    search,
    onSearch: setSearch,
    displayToggles,
    groupBy: groupings && {
      value: grouping,
      onChange: (g: GroupingMode) => setPrefs({ grouping: g }),
      options: groupings,
    },
    filters: filterLists.some((list) => list.chips.length) ? {
      activeFilterCount: activeChipCount,
      onClearAll: () => setFilter([]),
      panelProps: {
        groups: filterLists.map((list) => {
          const base = baseFor(list);
          const values = new Set(list.chips.map((chip) => chip.value));
          return {
            label: list.label,
            chips: list.chips.map((chip) => ({
              value: chip.value, label: chip.label, emoji: chip.emoji, icon: chip.icon, hint: chip.hint, count: base.filter(chip.test).length,
            })),
            selected: selected.filter((v) => values.has(v)),
            onToggle: (v: string) => setFilter((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v])),
            // "All" clears this list only.
            onAll: () => setFilter((prev) => prev.filter((v) => !values.has(v))),
            allCount: base.length,
          };
        }),
      },
    } : undefined,
    items: shown,
    itemKey,
    contentHeader,
    contentFooter,
    cardsClassName,
    contextMenuSlot: ctxMenu && ctxItem && contextActions && (
      <ContextMenu x={ctxMenu.x} y={ctxMenu.y} onClose={() => setCtxMenu(null)} actions={contextActions(ctxItem)} />
    ),
  };

  if (custom) {
    return (
      <Dashboard<T>
        {...common}
        subSort={subSort}
        grouping={{
          mode: 'custom',
          render: () => {
            if (hidden) return null;
            if (items.length === 0) return <EmptyState {...emptyState} />;
            if (filtered.length === 0) {
              return (
                <NoResults
                  query={search}
                  filtered={activeChipCount > 0}
                  onReset={reset}
                />
              );
            }
            return renderList(shown, openMenu, sort);
          },
        }}
      />
    );
  }

  return (
    <Dashboard<T>
      {...common}
      renderItem={renderOne}
      isEmpty={!hidden && items.length === 0}
      emptyState={emptyState}
      hasNoResults={!hidden && filtered.length === 0}
      grouping={timeline && !hidden
        ? { mode: 'timeline', groups: groupByMonth(shown, itemDate!) }
        : groups
          ? { mode: 'category', groups, renderGroupHeader, isGroupCollapsed }
          : { mode: 'flat' }}
    />
  );
}
