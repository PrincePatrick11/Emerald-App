import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckSquare, Link2, Pencil, Square, Trash2,
} from '../../lib/emeraldIconSet';
import { useTaskStore } from '../../store/taskStore';
import { useCategoryStore } from '../../store/categoryStore';
import { deleteTaskWithUndo } from '../../store/entryActions';
import type { GroupingMode } from '../../store/uiStore';
import type { ListGroup } from '../ui/ListPage';
import { hasOwnTitle } from '../../lib/entryTitle';
import { TASKS_VIEW } from '../../lib/modules';
import { linkTargetKindOf } from '../../lib/internalLinkHtml';
import { categoriesUsedBy, categoryLabel } from '../../lib/categories';
import { groupByCategory, UNCATEGORIZED_EMOJI, UNCATEGORIZED_KEY } from '../../lib/groupBy';
import { useCollapsedSet } from '../../hooks/useCollapsedSet';
import { useOpenInNewTabAction } from '../../hooks/useOpenInNewTabAction';
import { usePersistedFlag } from '../../hooks/usePersistedFlag';
import { useAreaId, useOwnView } from '../layout/areas/AreaContext';
import { openInNewTab, showInArea } from '../../store/tabStore';
import { taskView } from '../../store/entryViews';
import { createItem } from '../../lib/createItem';
import CollapsibleGroupHeader from '../ui/CollapsibleGroupHeader';
import { LinkPickerModal } from '../editors/text';
import CollectionList, { useCollectionState } from './CollectionList';
import { CATEGORY_CHIP, NO_CATEGORY_CHIP } from '../../lib/views';
import { useTaskFilters } from './collectionFilters';
import TaskRow, { type TaskRowContext } from './TaskRow';
import TaskPage from './TaskPage';
import type { Task } from '../../types';

const SHOW_COMPLETED_FLAG = 'tasks-show-completed';

/**
 * The Tasks module: the list, or with an id (`{ type: 'tasks', id }`) that
 * task's page. A task that is gone (deleted, another vault) shows the list.
 */
export default function TasksView() {
  const { id } = useOwnView();
  const task = useTaskStore((s) => (id ? s.tasks.find((x) => x.id === id) : undefined));
  return task ? <TaskPage key={task.id} task={task} /> : <TaskList />;
}

/**
 * The tasks as a collection (`CollectionList`)
 * — search, sorting, the filter lists and "Show completed" in the sidebar —
 * drawn as `TaskRow`s, ungrouped or grouped by category.
 */
function TaskList() {
  const { t } = useTranslation();
  const state = useCollectionState('tasks');
  const tasks = useTaskStore((s) => s.tasks);
  const updateTask = useTaskStore((s) => s.updateTask);
  const toggleComplete = useTaskStore((s) => s.toggleComplete);
  const addLink = useTaskStore((s) => s.addLink);
  const categories = useCategoryStore((s) => s.categories);

  // "Show completed" is a preference like the view, not a filter: per vault,
  // left alone by a reset.
  const [showCompleted, , setShowCompleted] = usePersistedFlag(SHOW_COMPLETED_FLAG);
  const { isCollapsed, toggle: toggleCollapsed } = useCollapsedSet('tasks');
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const areaId = useAreaId();
  const openInNewTabAction = useOpenInNewTabAction();
  const openTask = (id: string) => showInArea(taskView(id), areaId);

  // No refetch on mount: AppShell loads the tasks at startup and on vault
  // switch; after that the store keeps itself up to date.
  const listed = tasks.filter((task) => showCompleted || !task.completed);

  // ── Creating and naming ─────────────────────────────────────────────

  const startRename = (task: Task) => setRenaming({ id: task.id, value: hasOwnTitle(task.title) ? task.title : '' });

  const commitRename = () => {
    if (!renaming) return;
    const title = renaming.value.trim();
    if (title) void updateTask(renaming.id, { title });
    setRenaming(null);
  };

  const cancelRename = () => setRenaming(null);

  /** "New task": opens its page, in the one category the filter shows, if it shows exactly one. */
  const openNew = () => {
    // Only a chip the sidebar shows counts: a selection whose chip went away (its
    // last task ticked or moved) filters nothing and must not pick the category.
    const shownChips = new Set(categoryFilter.chips.map((chip) => chip.value));
    const chosen = state.filter.filter((v) => v.startsWith(CATEGORY_CHIP) && shownChips.has(v));
    const categoryId = chosen.length === 1 && chosen[0] !== NO_CATEGORY_CHIP ? chosen[0].slice(CATEGORY_CHIP.length) : undefined;
    void createItem('tasks', { categoryId, areaId });
  };

  // ── The filter lists ───────────────────────────────────────────────

  const usedCategories = categoriesUsedBy(categories, listed);
  const filter = useTaskFilters(listed);
  const [categoryFilter] = filter; // the category list, first by `useTaskFilters`' contract

  // ── The list ───────────────────────────────────────────────────────

  const contextActions = (task: Task) => [
    openInNewTabAction(taskView(task.id)),
    {
      label: task.completed ? t('tasks.markActive') : t('tasks.markCompleted'),
      icon: task.completed ? <Square size={14} /> : <CheckSquare size={14} />,
      onClick: () => void toggleComplete(task.id),
    },
    { label: t('tasks.linkEntry'), icon: <Link2 size={14} />, onClick: () => setLinkFor(task.id) },
    { label: t('contextMenu.rename'), icon: <Pencil size={14} />, onClick: () => startRename(task) },
    { label: t('contextMenu.delete'), icon: <Trash2 size={14} />, danger: true, onClick: () => void deleteTaskWithUndo(task.id) },
  ];

  const rowContext = (openMenu: TaskRowContext['openMenu']): TaskRowContext => ({
    renaming,
    setRenameValue: (value) => setRenaming((prev) => prev && { ...prev, value }),
    commitRename, cancelRename, startRename,
    openTask: (task) => openTask(task.id),
    openTaskInNewTab: (task) => openInNewTab(taskView(task.id), { area: areaId }),
    pickLink: (task) => setLinkFor(task.id),
    openMenu,
  });

  /** The groups for the chosen grouping — by category (in the categories' order, "No category" last). */
  const groupItems = (shown: Task[], grouping: GroupingMode): ListGroup<Task>[] | null => {
    if (grouping === 'grouped') {
      return groupByCategory(shown, usedCategories, (task) => task.category_id, (c) => categoryLabel(t, c), t('categories.uncategorized'));
    }
    return null;
  };

  const categoryEmoji = (key: string) =>
    (key === UNCATEGORIZED_KEY ? UNCATEGORIZED_EMOJI : usedCategories.find((c) => c.id === key)?.emoji);

  return (
    <>
      <CollectionList<Task>
        state={state}
        title={t('nav.tasks')}
        primaryAction={{ label: t('tasks.newTask'), onClick: openNew }}
        items={listed}
        itemKey={(task) => task.id}
        itemTitle={(task) => task.title}
        itemDate={(task) => task.created_at}
        dateField="created"
        listOnly
        displayToggles={[{ label: t('tasks.showCompleted'), icon: CheckSquare, checked: showCompleted, onChange: setShowCompleted }]}
        groupable
        filter={filter}
        // Rows draw themselves (`renderItem`); `describe` is only the fallback the frame asks for.
        describe={(task) => ({ title: task.title, onOpen: () => openTask(task.id) })}
        renderItem={(task, _layout, openMenu) => <TaskRow task={task} ctx={rowContext(openMenu)} />}
        groupItems={groupItems}
        renderGroupHeader={(group) => (
          <CollapsibleGroupHeader
            emoji={categoryEmoji(group.key!)}
            label={group.label}
            count={group.items.length}
            collapsed={isCollapsed(group.key!)}
            onToggleCollapse={() => toggleCollapsed(group.key!)}
          />
        )}
        isGroupCollapsed={(group) => isCollapsed(group.key!)}
        contextActions={contextActions}
        emptyState={{
          icon: TASKS_VIEW.icon,
          title: t('emptyState.tasks.title'),
          description: t('emptyState.tasks.description'),
          actionLabel: t('tasks.newTask'),
          onAction: openNew,
        }}
      />

      {linkFor && (
        <LinkPickerModal
          onSelect={(item) => { void addLink(linkFor, item.id, linkTargetKindOf(item.targetKind)); }}
          onClose={() => setLinkFor(null)}
          exclude={(item) => item.targetKind === 'task' && item.id === linkFor}
        />
      )}
    </>
  );
}
