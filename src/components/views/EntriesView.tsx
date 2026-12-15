import { useMemo, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckSquare, Check, FolderOpen, List, ListChecks, Square, Tag as TagIcon, Trash2 } from 'lucide-react';
import { useEntryStore } from '../../store/entryStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useTagMap, useTagStore, visibleTags } from '../../store/tagStore';
import { useBlockDefinitionStore } from '../../store/blockDefinitionStore';
import { useViewStore } from '../../store/viewStore';
import { useSessionState } from '../../store/sessionStore';
import { valueScope } from '../../store/entryViews';
import { addTagTo, removeTagFrom, setCategoryOf, trashEntries } from '../../store/entryBulkActions';
import { useNewItemArea } from '../layout/areas/AreaContext';
import { useCollapsedSet } from '../../hooks/useCollapsedSet';
import { useEntryItems, useEntryRows } from '../../hooks/useEntryRows';
import { useListSelection } from '../../hooks/useListSelection';
import { AUX_VIEWS } from '../../lib/modules';
import { createEntryIn } from '../../lib/createItem';
import { categoriesUsedBy, categoryLabel, hasUncategorized, lookupCategory } from '../../lib/categories';
import { groupByCategory, UNCATEGORIZED_KEY } from '../../lib/groupBy';
import { activeConditions, entryTagIds, matchesFilter, startViewOf, type LiveIds } from '../../lib/views';
import { localIsoDay } from '../../lib/helpers';
import type { ConditionTree } from '../../lib/blocks/valueConditions';
import CollectionList, { useCollectionState } from './CollectionList';
import { SectionConditions, useValueCatalog } from './SectionValueRules';
import CollapsibleGroupHeader from '../ui/CollapsibleGroupHeader';
import CardTags from '../ui/CardTags';
import ContextMenu, { type ContextMenuAction } from '../ui/ContextMenu';
import type { ListExtraAction } from '../ui/ListPage';
import type { Entry } from '../../types';

/** The filter chip of entries without a category (or with one in the trash). */
const NO_CATEGORY = `category:${UNCATEGORIZED_KEY}`;
/** The glyph of "Uncategorized", as in the views and Tasks. */
const NO_CATEGORY_EMOJI = '📄';

/**
 * The rail view "Entries": every entry as a collection, to look after them —
 * the same scaffold as Tags, Images and Views, filtered by category, tags and
 * conditions on block values (the same rows as a view's page). A click opens
 * the entry as everywhere. "Select" (or a Ctrl/⌘ or Shift click) shows the
 * tick boxes and what can be done to the selected: category, tags, trash.
 */
export default function EntriesView() {
  const { t } = useTranslation();
  const entries = useEntryStore((s) => s.entries);
  const loading = useEntryStore((s) => s.loading);
  const categories = useCategoryStore((s) => s.categories);
  const tags = useTagStore((s) => s.tags);
  const tagMap = useTagMap();
  const definitions = useBlockDefinitionStore((s) => s.definitions);
  const startView = useViewStore((s) => startViewOf(s.savedViews));
  const newItemArea = useNewItemArea();
  const state = useCollectionState('entries');
  const { offers } = useValueCatalog();
  const [conditionTree, setConditionTree] = useSessionState<ConditionTree | undefined>('collection:entries.conditionTree', undefined);
  const { isCollapsed, toggle } = useCollapsedSet('entries');
  // `keyboard`: opened with Enter or Space — the first row takes the focus.
  const [menu, setMenu] = useState<{ kind: 'category' | 'tags'; x: number; y: number; keyboard: boolean } | null>(null);

  const ids = useMemo(() => entries.map((e) => e.id), [entries]);
  const selection = useListSelection('collection:entries', ids);
  const selectedEntries = entries.filter((e) => selection.selected.has(e.id));
  const count = selectedEntries.length;

  // The entry's own rows, as in a view; they open in the start view.
  const rows = useEntryRows({ dateField: 'updated' });
  const { render, menu: rowMenu } = useEntryItems(rows, entries);
  const catById = Object.fromEntries(categories.map((c) => [c.id, c]));
  const isUncategorized = (e: Entry) => !lookupCategory(catById, e.category_id);

  // The conditions are judged as a view's are: `matchesFilter` with what is offered today.
  const today = localIsoDay();
  const live: LiveIds = useMemo(() => ({
    categories: new Set(categories.map((c) => c.id)),
    tags: new Set(tags.map((tag) => tag.id)),
    values: valueScope(entries, definitions, today),
  }), [categories, tags, entries, definitions, today]);

  // As in the other collections, the chips offer only what the entries use.
  const usedCategories = categoriesUsedBy(categories, entries);
  const usedTags = visibleTags([...new Set(entries.flatMap(entryTagIds))], tagMap).sort((a, b) => a.name.localeCompare(b.name));
  const activeCount = activeConditions({ blocks: conditionTree }, offers).length;

  const onNew = () => {
    if (!startView) return;
    createEntryIn(startView.id, { areaId: newItemArea() }).catch((e: unknown) => console.error('[EntriesView] creating failed:', e));
  };

  const openMenu = (kind: 'category' | 'tags') => (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setMenu({ kind, x: box.right, y: box.bottom + 4, keyboard: event.detail === 0 });
  };

  // A change of category or tags keeps the selection: the next change can follow
  // on the same entries. What the trash took drops out of it by itself.
  const categoryActions = (): ContextMenuAction[] => [
    ...categories.map((c) => ({
      label: `${c.emoji} ${categoryLabel(t, c)}`,
      checked: count > 0 && selectedEntries.every((e) => e.category_id === c.id),
      onClick: () => void setCategoryOf(selection.selected, c.id),
    })),
    {
      label: t('categories.uncategorized'),
      separator: true,
      checked: count > 0 && selectedEntries.every(isUncategorized),
      onClick: () => void setCategoryOf(selection.selected, null),
    },
  ];

  // A tag the selected all carry as their own is removed; otherwise added to the rest.
  const tagActions = (): ContextMenuAction[] => tags.map((tag) => {
    const carrying = selectedEntries.filter((e) => e.tags.includes(tag.id)).length;
    const all = count > 0 && carrying === count;
    return {
      label: tag.name,
      checked: all,
      note: carrying > 0 && !all ? t('entriesCollection.tagPartial', { count: carrying, total: count }) : undefined,
      onClick: () => void (all ? removeTagFrom(selection.selected, tag.id) : addTagTo(selection.selected, tag.id)),
    };
  });

  // With the entries as drawn now: "select all" takes the visible hits.
  const extraActions = (drawn: string[]): ListExtraAction[] => {
    if (!selection.active) return [{ label: t('entriesCollection.select'), icon: <ListChecks size={14} />, onClick: selection.start, labelled: true }];
    const allSelected = drawn.length > 0 && drawn.every((id) => selection.selected.has(id));
    return [
      { label: t('entriesCollection.changeCategory'), icon: <FolderOpen size={14} />, onClick: openMenu('category') },
      { label: t('entriesCollection.changeTags'), icon: <TagIcon size={14} />, onClick: openMenu('tags') },
      allSelected
        ? { label: t('trash.deselectAll'), icon: <Square size={14} />, onClick: selection.clear }
        : { label: t('trash.selectAll'), icon: <CheckSquare size={14} />, onClick: () => selection.selectAll(drawn) },
      { label: t('entriesCollection.done'), icon: <Check size={14} />, onClick: selection.finish, labelled: true },
    ];
  };

  return (
    <>
      <CollectionList<Entry>
        state={state}
        title={t('nav.entries')}
        primaryAction={selection.active
          ? {
              label: t('entriesCollection.trash', { count }),
              danger: true,
              icon: <Trash2 size={14} className="flex-shrink-0" />,
              disabled: count === 0,
              onClick: () => void trashEntries(selection.selected),
            }
          : { label: t('views.newEntry'), onClick: onNew }}
        extraActions={extraActions}
        orderRef={selection.orderRef}
        loading={loading && entries.length === 0}
        items={entries}
        itemKey={(e) => e.id}
        itemTitle={rows.title}
        itemDate={(e) => e.updated_at}
        matchesSearch={(e, query) => visibleTags(entryTagIds(e), tagMap).some((tag) => tag.name.toLowerCase().includes(query))}
        filter={[
          {
            label: t('filters.category'),
            chips: [
              ...usedCategories.map((c) => ({
                value: `category:${c.id}`, label: categoryLabel(t, c), emoji: c.emoji,
                test: (e: Entry) => e.category_id === c.id,
              })),
              ...(hasUncategorized(categories, entries) ? [{
                value: NO_CATEGORY, label: t('categories.uncategorized'), emoji: NO_CATEGORY_EMOJI, test: isUncategorized,
              }] : []),
            ],
          },
          {
            label: t('filters.tags'),
            chips: usedTags.map((tag) => ({
              value: `tag:${tag.id}`, label: tag.name,
              icon: <span className="block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: tag.color }} />,
              test: (e: Entry) => entryTagIds(e).includes(tag.id),
            })),
          },
        ]}
        extraFilter={{
          label: t('views.filterBlocks'),
          active: activeCount,
          test: (e) => matchesFilter(e, { blocks: conditionTree }, live),
          clear: () => setConditionTree(undefined),
          content: (shown) => <SectionConditions tree={conditionTree} matchCount={shown} onChange={setConditionTree} compact />,
        }}
        groupings={[
          { value: 'flat', label: t('tasks.grouping.none'), icon: List },
          { value: 'grouped', label: t('tasks.grouping.category'), icon: FolderOpen },
        ]}
        groupItems={(items, grouping) => (grouping === 'grouped'
          ? groupByCategory(items, categories, (e) => e.category_id, (c) => categoryLabel(t, c), t('categories.uncategorized'))
          : null)}
        renderGroupHeader={(group) => {
          const cat = catById[group.key!];
          return (
            <CollapsibleGroupHeader
              emoji={cat?.emoji ?? NO_CATEGORY_EMOJI}
              label={group.label}
              count={group.items.length}
              collapsed={isCollapsed(group.key!)}
              onToggleCollapse={() => toggle(group.key!)}
            />
          );
        }}
        isGroupCollapsed={(group) => isCollapsed(group.key!)}
        describe={(e) => ({ title: rows.title(e), view: rows.view(e) })}
        renderItem={(e, layout) => {
          const select = {
            showBox: selection.active,
            selected: selection.selected.has(e.id),
            onClick: (event: MouseEvent) => selection.click(e.id, event),
          };
          return layout === 'card'
            ? render(e, 'card', <CardTags tags={visibleTags(e.tags, tagMap)} />, e.id, select)
            : render(e, 'row', undefined, e.id, select);
        }}
        emptyState={{
          icon: AUX_VIEWS.entries.icon,
          title: t('emptyState.allEntries.title'),
          description: t('emptyState.allEntries.description'),
          actionLabel: t('views.newEntry'),
          onAction: onNew,
        }}
      />
      {rowMenu}
      {menu && (
        <ContextMenu
          align="right"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          focusFirst={menu.keyboard}
          actions={menu.kind === 'category' ? categoryActions() : tagActions()}
        />
      )}
    </>
  );
}
