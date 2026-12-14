import { useState, type MouseEvent, type MutableRefObject, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import ListPage, { type ListEmptyState, type ListExtraAction, type ListGroup, type ListPrimaryAction } from '../ui/ListPage';
import ListItem, { CardContent, RowContent } from '../ui/ListItem';
import ContextMenu, { type ContextMenuAction } from '../ui/ContextMenu';
import EmptyState, { NoResults } from '../ui/EmptyState';
import type { DisplayToggle, SortDateField, SubSort } from '../ui/ListToolbar';
import type { ListGroupBy } from '../ui/ListPage';
import { sortItems } from '../../lib/sortItems';
import { groupByMonth } from '../../lib/groupBy';
import { isCardView } from '../../lib/viewMode';
import { useSessionState } from '../../store/sessionStore';
import { useUIStore, type GroupingMode, type ListPrefs, type SortMode, type ViewMode } from '../../store/uiStore';
import type { CollectionId } from '../../lib/modules';
import type { ActiveView } from '../../types';

/**
 * One collection's working state: view, sorting and grouping (per vault, through
 * `collectionPrefs`, so they survive a restart), search and filter (for the
 * session, like a view's). A hook of its own so that a view can clear
 * search and filter itself (`reset`) — a deep link, a newly created item they
 * would hide.
 */
export function useCollectionState(id: CollectionId) {
  const prefs = useUIStore((s) => s.collectionPrefs[id]);
  const setCollectionPrefs = useUIStore((s) => s.setCollectionPrefs);
  const [search, setSearch] = useSessionState(`collection:${id}.search`, '');
  const [filter, setFilter] = useSessionState<string[]>(`collection:${id}.filter`, []);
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

/**
 * A filter of its own below the chip lists (the entries' conditions on block
 * values): what the filter menu shows under `label`, and the test behind it.
 * It narrows before the chips count, like the search.
 */
interface CollectionExtraFilter<T> {
  label: string;
  /** The menu's content; `shown` is how many items pass everything now. */
  content: (shown: number) => ReactNode;
  /** How many of its rules filter now. */
  active: number;
  test: (item: T) => boolean;
  clear: () => void;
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

interface CollectionListProps<T extends object> {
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
  extraFilter?: CollectionExtraFilter<T>;
  /** With a due date "due soonest first" is on offer (`due_asc`). */
  itemDue?: (item: T) => string | null;
  /** Only the list view — items that have no card (tasks with their subtasks). */
  listOnly?: boolean;
  /** Preferences of the view under its layout buttons (tasks: "Show completed"). */
  displayToggles?: DisplayToggle[];
  /** The ways the list can be grouped; `groupItems` makes the groups. Without it there is no grouping section. */
  groupings?: ListGroupBy['options'];
  describe: (item: T) => CollectionItemLook;
  /** The item as a whole, for collections whose item is not a plain row or card
   *  (images, a tag being renamed); `undefined` falls back to `describe`. */
  renderItem?: (item: T, layout: 'row' | 'card', openMenu: (item: T, event: React.MouseEvent) => void, sort: SortMode) => ReactNode | undefined;
  /** The groups of the list view for the chosen `grouping`, in their order; `null` leaves it
   *  ungrouped. `ListPage` draws them — header (`renderGroupHeader`), folding
   *  (`isGroupCollapsed`), and empty groups dropped — as in the entry views. */
  groupItems?: (items: T[], grouping: GroupingMode) => ListGroup<T>[] | null;
  renderGroupHeader?: (group: ListGroup<T>) => ReactNode;
  isGroupCollapsed?: (group: ListGroup<T>) => boolean;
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
  primaryAction?: ListPrimaryAction;
  /** Icon buttons before the primary action (the entries' selection); as a
   *  function it gets the keys as drawn now (for "select all"). */
  extraActions?: ListExtraAction[] | ((drawn: string[]) => ListExtraAction[]);
  /** Filled with the keys in the order they are drawn — for a selection's ranges. */
  orderRef?: MutableRefObject<string[]>;
  emptyState: ListEmptyState;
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
 * blocks, lexicon, symbols — on the same `ListPage` as the entries: search,
 * filter chips, sorting and view (list, cards, timeline where there is a date)
 * in the view's head (`ViewHeader`). An item opens its editor — a page or a dialog — as
 * `describe` says.
 */
export default function CollectionList<T extends object>({
  state, title, items, itemKey, itemTitle, itemDate, dateField = 'updated', noTimeline, itemCount, manualOrder,
  matchesSearch, filter, extraFilter, itemDue, listOnly, displayToggles, groupings, groupItems, renderGroupHeader, isGroupCollapsed, describe, renderItem, renderList, subSort, itemAttribute, highlighted, contextActions, primaryAction, extraActions, orderRef, emptyState,
  collapsed = false, loading = false, contentHeader, contentFooter, cardsClassName,
}: CollectionListProps<T>) {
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

  const narrowed = extraFilter?.active ? items.filter(extraFilter.test) : items;
  const searched = query
    ? narrowed.filter((item) => itemTitle(item).toLowerCase().includes(query) || !!matchesSearch?.(item, query))
    : narrowed;
  const filterLists = !filter ? [] : Array.isArray(filter) ? filter : [filter];
  // A selected chip that no longer exists filters nothing.
  const activeIn = (list: CollectionFilter<T>) => list.chips.filter((chip) => selected.includes(chip.value));
  const passes = (list: CollectionFilter<T>, item: T) => {
    const active = activeIn(list);
    if (!active.length) return true;
    return list.match === 'all' ? active.every((chip) => chip.test(item)) : active.some((chip) => chip.test(item));
  };
  const activeChipCount = filterLists.reduce((n, list) => n + activeIn(list).length, 0);
  const activeFilterCount = activeChipCount + (extraFilter?.active ?? 0);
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

  const openMenu = (item: T, e: MouseEvent) => {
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
      <ListItem {...target} layout={layout} onContextMenu={onContextMenu}>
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
      </ListItem>
    );
  };

  // Fresh from `items` where it is there, else as it was opened on (a subtask).
  const ctxItem = ctxMenu ? items.find((item) => itemKey(item) === ctxMenu.key) ?? ctxMenu.item : undefined;
  const custom = !cards && !timeline && renderList;
  const groups = !cards && !timeline && !hidden ? groupItems?.(shown, grouping) ?? null : null;
  const months = timeline && !hidden ? groupByMonth(shown, itemDate!) : null;
  // The keys as drawn: by month, or by group without the folded ones (`ListPage` drops empty groups).
  const drawnGroups = months ?? groups?.filter((group) => !isGroupCollapsed?.(group)) ?? [{ items: shown }];
  const drawnKeys = drawnGroups.flatMap((group) => group.items.map(itemKey));
  // For a selection's ranges, read at click time.
  if (orderRef) orderRef.current = drawnKeys;

  const common = {
    title,
    primaryAction,
    extraActions: typeof extraActions === 'function' ? extraActions(drawnKeys) : extraActions,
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
    filters: filterLists.some((list) => list.chips.length) || extraFilter ? {
      activeFilterCount,
      onClearAll: () => { setFilter([]); extraFilter?.clear(); },
      panelProps: {
        extra: extraFilter && { label: extraFilter.label, content: extraFilter.content(filtered.length) },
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
      <ListPage<T>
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
                  filtered={activeFilterCount > 0}
                  onReset={() => { reset(); extraFilter?.clear(); }}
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
    <ListPage<T>
      {...common}
      renderItem={renderOne}
      isEmpty={!hidden && items.length === 0}
      emptyState={emptyState}
      hasNoResults={!hidden && filtered.length === 0}
      grouping={timeline && !hidden
        ? { mode: 'timeline', groups: months ?? [] }
        : groups
          ? { mode: 'category', groups, renderGroupHeader, isGroupCollapsed }
          : { mode: 'flat' }}
    />
  );
}
