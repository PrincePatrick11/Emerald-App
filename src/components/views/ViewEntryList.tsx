import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { LucideIcon } from 'lucide-react';
import ListPage, { type ListGroup, type ListGrouping } from '../ui/ListPage';
import CollapsibleGroupHeader from '../ui/CollapsibleGroupHeader';
import CardTags from '../ui/CardTags';
import { useCollapsedSet } from '../../hooks/useCollapsedSet';
import { useViewEntries } from '../../hooks/useViewEntries';
import { useViewPrefs } from '../../hooks/useViewPrefs';
import { useBlockSortLabel } from './SectionValueRules';
import { useEntryItems, useEntryRows } from '../../hooks/useEntryRows';
import { DEFAULT_DISPLAY, mainSection, viewDateField } from '../../lib/views';
import { categoriesUsedBy, categoryLabel, hasUncategorized, lookupCategory } from '../../lib/categories';
import { sortItems } from '../../lib/sortItems';
import { isCardView } from '../../lib/viewMode';
import { countByCategory, groupByCategory, groupByMonth, UNCATEGORIZED_EMOJI, UNCATEGORIZED_KEY } from '../../lib/groupBy';
import { useTagMap, visibleTags } from '../../store/tagStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useSessionState } from '../../store/sessionStore';
import type { GroupingMode, SortMode, ViewMode } from '../../store/uiStore';
import type { View as ListRow, Entry, ViewDisplay } from '../../types';

interface ViewEntryListProps {
  /** The view whose entries, filter rules, sorting and layout this is. */
  savedView: ListRow | undefined;
  title: string;
  newLabel: string;
  /** "New …" — with the category of the group header's "+". */
  onNew: (categoryId?: string) => void;
  emptyState: { icon: LucideIcon; title: string; description: string };
}

/**
 * The search and the category filter of a view's head, for the session: what
 * they leave of a list of entries (`narrow`), and the head's filter menu over
 * `entries` — the chips only show categories that occur there. A page of
 * several sections narrows each section with the same.
 */
export function useEntryFilters(scope: string, entries: readonly Entry[]) {
  const { t } = useTranslation();
  const tagMap = useTagMap();
  const categories = useCategoryStore((s) => s.categories);
  const [search, setSearch] = useSessionState(`${scope}.search`, '');
  const [filterCatIds, setFilterCatIds] = useSessionState<string[]>(`${scope}.filter`, []);

  const catById = Object.fromEntries(categories.map((c) => [c.id, c]));
  // Chips only show what occurs here (plus Other); catById stays the full
  // list so foreign categories resolve.
  const usedCategories = categoriesUsedBy(categories, entries);

  // Trimmed like the collections' search: a space at the edge finds the same.
  const query = search.trim().toLowerCase();
  const bySearch = (list: readonly Entry[]) => (query
    ? list.filter((e) =>
        e.title.toLowerCase().includes(query) ||
        visibleTags(e.tags, tagMap).some((tag) => tag.name.toLowerCase().includes(query)))
    : [...list]);
  const byCategory = (list: Entry[]) => (filterCatIds.length === 0
    ? list
    : list.filter((e) =>
        (!!e.category_id && filterCatIds.includes(e.category_id)) ||
        // The "No category" chip selects the orphans — their category_id
        // (deleted category) is never itself in the chip selection.
        (filterCatIds.includes(UNCATEGORIZED_KEY) && !lookupCategory(catById, e.category_id))));

  const searchFiltered = bySearch(entries);

  // "No category" only if there are orphans — or as long as the chip is still
  // selected: if it vanished under the active selection, a filter would stay
  // active that nothing displays anymore.
  const showUncatChip = hasUncategorized(categories, entries) || filterCatIds.includes(UNCATEGORIZED_KEY);
  // Counted over the search, without the category filter itself: the number
  // stays put while categories are selected and deselected.
  const catCounts = countByCategory(searchFiltered, (id) => !!lookupCategory(catById, id), (e) => e.category_id);
  const catChips = [
    ...usedCategories.map((c) => ({ value: c.id, label: categoryLabel(t, c), emoji: c.emoji, count: catCounts.get(c.id) ?? 0 })),
    ...(showUncatChip ? [{ value: UNCATEGORIZED_KEY, label: t('categories.uncategorized'), emoji: UNCATEGORIZED_EMOJI, count: catCounts.get(UNCATEGORIZED_KEY) ?? 0 }] : []),
  ];

  return {
    search,
    setSearch,
    query,
    filterCatIds,
    /** What search and category filter leave of `list`. */
    narrow: (list: readonly Entry[]) => byCategory(bySearch(list)),
    filtered: byCategory(searchFiltered),
    // Nothing to choose from (no entries yet): no Filter button.
    filters: (catChips.length > 0 || filterCatIds.length > 0) ? {
      activeFilterCount: filterCatIds.length > 0 ? 1 : 0,
      onClearAll: () => setFilterCatIds([]),
      panelProps: {
        chipLabel: t('filters.category'),
        chips: catChips,
        selectedChips: filterCatIds,
        onChipToggle: (v: string) => setFilterCatIds((prev) => prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]),
        onAllChips: () => setFilterCatIds([]),
        allChipsCount: searchFiltered.length,
      },
    } : undefined,
  };
}

interface EntryBodyOptions {
  viewId: string | undefined;
  /** Keys the collapsed category groups. */
  scope: `view:${string}`;
  dateField: 'created' | 'updated';
  info: ViewDisplay['info'];
  /** Every entry the list could show: what the rows and the category groups draw from. */
  entries: Entry[];
  /** What search and filter leave of them. */
  filtered: Entry[];
  /** The category filter's selection: a deselected category's group goes entirely. */
  filterCatIds: readonly string[];
  view: ViewMode;
  sort: SortMode;
  grouping: GroupingMode;
  newLabel: string;
  onNew: (categoryId?: string) => void;
  /** Only the first so many, in order (a section on a page of several). */
  limit?: number;
}

/**
 * The entries of a list as rows or cards: sorted, by month on the timeline or
 * grouped by category — the one way a view draws its entries, on its own
 * page and in a section. Every entry is drawn by the same rule (`entryIcon`)
 * and opens on the entry page inside its view.
 */
export function useEntryBody({
  viewId, scope, dateField, info, entries, filtered, filterCatIds, view, sort, grouping, newLabel, onNew, limit,
}: EntryBodyOptions): {
  sorted: Entry[];
  renderItem: (e: Entry) => ReactNode;
  listGrouping: Exclude<ListGrouping<Entry>, { mode: 'custom' }>;
  menu: ReactNode;
} {
  const { t } = useTranslation();
  const tagMap = useTagMap();
  const categories = useCategoryStore((s) => s.categories);
  const rows = useEntryRows({ viewId, dateField });
  const dateOf = rows.date;
  // Short or long info line: the view's setting.
  const { render, menu } = useEntryItems(rows, entries, info);
  const { isCollapsed: isCatCollapsed, toggle: toggleCatCollapse } = useCollapsedSet(scope);

  const catById = Object.fromEntries(categories.map((c) => [c.id, c]));
  const usedCategories = categoriesUsedBy(categories, entries);

  const all = sortItems(filtered, sort, { date: dateOf });
  const sorted = limit === undefined ? all : all.slice(0, limit);
  const timelineGroups = groupByMonth(sorted, dateOf);

  const renderItem = (e: Entry) => (isCardView(view)
    ? render(e, 'card', <CardTags tags={visibleTags(e.tags, tagMap)} />)
    : render(e, 'row'));

  // Hide deselected categories entirely instead of leaving them empty.
  const visibleCategories = filterCatIds.length > 0
    ? usedCategories.filter((c) => filterCatIds.includes(c.id))
    : usedCategories;
  // The orphan bucket catches entries whose category is in the trash —
  // otherwise they would vanish from the category grouping.
  const catGroups: ListGroup<Entry>[] = groupByCategory(
    sorted, visibleCategories, (e) => e.category_id,
    (c) => categoryLabel(t, c), t('categories.uncategorized'),
  );

  const renderCategoryHeader = (group: ListGroup<Entry>) => {
    if (group.key === UNCATEGORIZED_KEY) {
      return (
        <CollapsibleGroupHeader
          collapsed={isCatCollapsed(UNCATEGORIZED_KEY)}
          onToggleCollapse={() => toggleCatCollapse(UNCATEGORIZED_KEY)}
          emoji={UNCATEGORIZED_EMOJI}
          label={group.label}
          count={group.items.length}
        />
      );
    }
    const cat = catById[group.key!];
    if (!cat) return null;
    return (
      <CollapsibleGroupHeader
        emoji={cat.emoji}
        label={categoryLabel(t, cat)}
        collapsed={isCatCollapsed(cat.id)}
        onToggleCollapse={() => toggleCatCollapse(cat.id)}
        count={group.items.length}
        add={{ title: newLabel, onClick: () => onNew(cat.id) }}
      />
    );
  };

  const listGrouping: Exclude<ListGrouping<Entry>, { mode: 'custom' }> = view === 'timeline'
    ? { mode: 'timeline', groups: timelineGroups }
    : grouping === 'grouped'
      ? {
          mode: 'category',
          groups: catGroups,
          renderGroupHeader: renderCategoryHeader,
          isGroupCollapsed: (g) => isCatCollapsed(g.key!),
        }
      : { mode: 'flat' };

  return { sorted, renderItem, listGrouping, menu };
}

/**
 * The list of a view over entries: search, a category filter in the
 * sidebar, grouping by category, list, cards and timeline — the one list of
 * every view. View, sorting and grouping are the view's (`useViewPrefs`).
 */
export default function ViewEntryList({ savedView, title, newLabel, onNew, emptyState }: ViewEntryListProps) {
  const entries = useViewEntries(savedView?.id);

  // Keys the session's search and category selection and the collapsed groups.
  const scope = `view:${savedView?.id ?? ''}` as const;
  const section = savedView && mainSection(savedView);
  const dateField = viewDateField(section);
  const [{ view, sort, grouping }, setPrefs] = useViewPrefs(savedView, dateField);
  const blockSort = useBlockSortLabel(section?.sort);
  const { search, setSearch, filterCatIds, filtered, filters } = useEntryFilters(scope, entries);
  const { sorted, renderItem, listGrouping, menu } = useEntryBody({
    viewId: savedView?.id,
    scope,
    dateField,
    info: (section?.display ?? DEFAULT_DISPLAY).info,
    entries,
    filtered,
    filterCatIds,
    view,
    sort,
    grouping,
    newLabel,
    onNew,
  });

  return (
    <ListPage<Entry>
      title={title}
      // Wrapped, not passed through: onClick supplies a MouseEvent that
      // would otherwise end up as the category.
      primaryAction={{ label: newLabel, onClick: () => onNew() }}
      view={view}
      sort={sort}
      sortDate={dateField}
      onView={(v) => setPrefs({ view: v })}
      onSort={(s) => setPrefs({ sort: s })}
      otherSort={blockSort}
      groupBy={{ value: grouping, onChange: (g) => setPrefs({ grouping: g }) }}
      search={search}
      onSearch={setSearch}
      filters={filters}
      items={sorted}
      itemKey={(e) => e.id}
      renderItem={renderItem}
      isEmpty={entries.length === 0}
      emptyState={{ ...emptyState, actionLabel: newLabel, onAction: () => onNew() }}
      // In grouped mode ListPage decides itself: if no group survives, it
      // shows "No results". This branch must therefore not pre-empt it.
      hasNoResults={filtered.length === 0 && !(grouping === 'grouped' && view !== 'timeline')}
      grouping={listGrouping}
      contextMenuSlot={menu}
    />
  );
}
