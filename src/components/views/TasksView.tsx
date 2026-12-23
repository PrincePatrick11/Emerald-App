import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckSquare, Link2, Pencil, Square, Trash2,
} from '../../lib/emeraldIconSet';
import { useTaskStore, setOpenTaskId, clearOpenTaskId } from '../../store/taskStore';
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
import { usePersistedFlag } from '../../hooks/usePersistedFlag';
import { useDeepLink } from '../../hooks/useDeepLink';
import { useAreaId, useOwnView } from '../layout/areas/AreaContext';
import { replaceAreaView } from '../../store/tabStore';
import { useNewFormRequest } from '../../hooks/useNewFormRequest';
import CollapsibleGroupHeader from '../ui/CollapsibleGroupHeader';
import { LinkPickerModal } from '../editors/text';
import CollectionList, { useCollectionState } from './CollectionList';
import { CATEGORY_CHIP, NO_CATEGORY_CHIP } from '../../lib/views';
import { useTaskFilters } from './collectionFilters';
import TaskRow, { type TaskRowContext } from './TaskRow';
import TaskDialog, { type TaskDialogTarget } from './TaskDialog';
import type { Task } from '../../types';

const SHOW_COMPLETED_FLAG = 'tasks-show-completed';

/**
 * The Tasks module: its tasks as a collection (`CollectionList`)
 * — search, sorting, the filter lists and "Show completed" in the sidebar —
 * drawn as `TaskRow`s, ungrouped or grouped by category.
 */
export default function TasksView() {
  const { t } = useTranslation();
  const state = useCollectionState('tasks');
  const tasks = useTaskStore((s) => s.tasks);
  const updateTask = useTaskStore((s) => s.updateTask);
  const toggleComplete = useTaskStore((s) => s.toggleComplete);
  const addLink = useTaskStore((s) => s.addLink);
  const categories = useCategoryStore((s) => s.categories);
  const getCategory = useCategoryStore((s) => s.getCategory);

  // "Show completed" is a preference like the view, not a filter: per vault,
  // left alone by a reset.
  const [showCompleted, , setShowCompleted] = usePersistedFlag(SHOW_COMPLETED_FLAG);
  const { isCollapsed, toggle: toggleCollapsed, expand: expandGroups } = useCollapsedSet('tasks');
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const [dialog, setDialog] = useState<TaskDialogTarget | null>(null);
  const areaId = useAreaId();
  const ownView = useOwnView();
  const openTask = (id: string) => setDialog({ mode: 'edit', id });
  // The row of the task in the dialog stays marked, in the list and the sidebar.
  const openId = dialog?.mode === 'edit' ? dialog.id : null;
  useEffect(() => {
    if (!openId) return;
    setOpenTaskId(openId);
    return () => clearOpenTaskId(openId);
  }, [openId]);

  // No refetch on mount: AppShell loads the tasks at startup and on vault
  // switch; after that the store keeps itself up to date.
  const listed = tasks.filter((task) => showCompleted || !task.completed);
  /** A task's category, or the bucket of those without one — no category and one in the trash read alike. */
  const categoryKey = (task: Task) => (task.category_id && getCategory(task.category_id) ? task.category_id : UNCATEGORIZED_KEY);

  // ── Creating and naming ─────────────────────────────────────────────

  const startRename = (task: Task) => setRenaming({ id: task.id, value: hasOwnTitle(task.title) ? task.title : '' });

  const commitRename = () => {
    if (!renaming) return;
    const title = renaming.value.trim();
    if (title) void updateTask(renaming.id, { title });
    setRenaming(null);
  };

  const cancelRename = () => setRenaming(null);

  /** "New task": the dialog, in the one category the filter shows, if it shows exactly one. */
  const openNew = () => {
    // Only a chip the sidebar shows counts: a selection whose chip went away (its
    // last task ticked or moved) filters nothing and must not pick the category.
    const shownChips = new Set(categoryFilter.chips.map((chip) => chip.value));
    const chosen = state.filter.filter((v) => v.startsWith(CATEGORY_CHIP) && shownChips.has(v));
    const categoryId = chosen.length === 1 && chosen[0] !== NO_CATEGORY_CHIP ? chosen[0].slice(CATEGORY_CHIP.length) : null;
    setDialog({ mode: 'new', init: { category_id: categoryId } });
  };

  /** Opens what hides `task` below the filters: its group, and the completed tasks if it is completed. */
  const reveal = (task: Task) => {
    if (task.completed) setShowCompleted(true);
    expandGroups(categoryKey(task));
  };

  /** A created task is brought into sight: the search goes, the filter shows its category. */
  const showCreated = (task: Task) => {
    state.setSearch('');
    reveal(task);
    const key = categoryKey(task);
    state.setFilter(key === UNCATEGORIZED_KEY ? [] : [CATEGORY_CHIP + key]);
  };

  // The rail's plus opened this view to create a task.
  useNewFormRequest(openNew);

  // ── The deep link from the global search ───────────────────────────

  /**
   * Tasks have no page of their own, so the view brings the row into sight —
   * and first clears what could hide it: search, filters, a collapsed group
   * and the hidden completed state.
   */
  useDeepLink({
    type: 'tasks',
    items: tasks,
    rowAttribute: 'data-task-id',
    block: 'center',
    onOpen: (target) => {
      state.reset();
      reveal(target);
      openTask(target.id);
      // The task is a dialog above the list: the tab stays the list's, in the history too.
      replaceAreaView(areaId, ownView, { type: 'tasks' });
    },
  });

  // ── The filter lists ───────────────────────────────────────────────

  const usedCategories = categoriesUsedBy(categories, listed);
  const filter = useTaskFilters(listed);
  const [categoryFilter] = filter; // the category list, first by `useTaskFilters`' contract

  // ── The list ───────────────────────────────────────────────────────

  const contextActions = (task: Task) => [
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

      {dialog && (
        <TaskDialog
          target={dialog}
          onClose={() => setDialog(null)}
          onCreated={showCreated}
        />
      )}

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
