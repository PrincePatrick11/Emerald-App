import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarCheck, CalendarClock, CalendarOff, CalendarRange, CalendarX,
  CheckSquare, Flag, FolderOpen, Link2, List, Pencil, Plus, Square, Trash2, type LucideIcon,
} from 'lucide-react';
import { useTaskStore, setOpenTaskId, clearOpenTaskId } from '../../store/taskStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useTagMap, visibleTags } from '../../store/tagStore';
import { deleteTaskWithUndo } from '../../store/entryActions';
import { useSessionState } from '../../store/sessionStore';
import type { GroupingMode, SortMode } from '../../store/uiStore';
import type { ListGroup } from '../ui/ListPage';
import { hasOwnTitle } from '../../lib/entryTitle';
import { TASKS_VIEW } from '../../lib/modules';
import { linkTargetKindOf } from '../../lib/internalLinkHtml';
import { categoriesUsedBy, categoryLabel, hasUncategorized } from '../../lib/categories';
import { groupByCategory, UNCATEGORIZED_KEY } from '../../lib/groupBy';
import { sortItems } from '../../lib/sortItems';
import {
  DUE_GROUPS, currentDueFrame, dueGroupOf, groupByDue, PRIORITIES_HIGH_FIRST, TASK_PRIORITY_COLORS, type DueGroup,
} from '../../lib/tasks';
import { useCollapsedSet } from '../../hooks/useCollapsedSet';
import { usePersistedFlag } from '../../hooks/usePersistedFlag';
import { useDeepLink } from '../../hooks/useDeepLink';
import { useAreaId, useOwnView } from '../layout/areas/AreaContext';
import { replaceAreaView } from '../../store/tabStore';
import { useNewFormRequest } from '../../hooks/useNewFormRequest';
import CollapsibleGroupHeader from '../ui/CollapsibleGroupHeader';
import { LinkPickerModal } from '../editors/text';
import CollectionList, { useCollectionState } from './CollectionList';
import TaskRow, { type TaskRowContext } from './TaskRow';
import TaskDialog, { type TaskDialogTarget } from './TaskDialog';
import type { Task } from '../../types';

const SHOW_COMPLETED_FLAG = 'tasks-show-completed';

/** Filter chip values, one prefix per list — the lists share one selection. */
const CATEGORY = 'cat:';
const PRIORITY = 'prio:';
const TAG = 'tag:';
const DUE = 'due:';

const DUE_ICONS: Record<DueGroup, LucideIcon> = {
  overdue: CalendarX,
  today: CalendarCheck,
  thisWeek: CalendarRange,
  later: CalendarClock,
  none: CalendarOff,
  done: CheckSquare,
};

/** Collapse keys of the due groups, beside the category IDs in the same set. */
const dueKey = (group: DueGroup) => `${DUE}${group}`;

/**
 * The Tasks module: its top-level tasks as a collection (`CollectionList`)
 * — search, sorting, the filter lists and "Show completed" in the sidebar —
 * drawn as a tree of `TaskRow`s, ungrouped or grouped by category or by due date.
 */
export default function TasksView() {
  const { t } = useTranslation();
  const state = useCollectionState('tasks');
  const tasks = useTaskStore((s) => s.tasks);
  const createTask = useTaskStore((s) => s.createTask);
  const updateTask = useTaskStore((s) => s.updateTask);
  const toggleComplete = useTaskStore((s) => s.toggleComplete);
  const addLink = useTaskStore((s) => s.addLink);
  const categories = useCategoryStore((s) => s.categories);
  const getCategory = useCategoryStore((s) => s.getCategory);
  const tagMap = useTagMap();

  // "Show completed" is a preference like the view, not a filter: per vault,
  // left alone by a reset.
  const [showCompleted, , setShowCompleted] = usePersistedFlag(SHOW_COMPLETED_FLAG);
  const [expanded, setExpanded] = useSessionState<Set<string>>('tasks.expanded', new Set());
  const { isCollapsed, toggle: toggleCollapsed, expand: expandGroups } = useCollapsedSet('tasks');
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  // `token` tells a field reopened for the same parent from the one that is closing.
  const [addingSubtask, setAddingSubtask] = useState<{ parentId: string; token: number } | null>(null);
  const subtaskFieldCount = useRef(0);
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
  const roots = tasks.filter((task) => task.parent_task_id === null && (showCompleted || !task.completed));
  const frame = currentDueFrame();
  /** A task's category, or the bucket of those without one — no category and one in the trash read alike. */
  const categoryKey = (task: Task) => (task.category_id && getCategory(task.category_id) ? task.category_id : UNCATEGORIZED_KEY);

  const sortTasks = (list: Task[], sort: SortMode) => sortItems(list, sort, {
    date: (task) => task.created_at,
    due: (task) => task.due_date,
  });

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
    const chosen = state.filter.filter((v) => v.startsWith(CATEGORY) && shownChips.has(v));
    const categoryId = chosen.length === 1 && chosen[0] !== CATEGORY + UNCATEGORIZED_KEY ? chosen[0].slice(CATEGORY.length) : null;
    setDialog({ mode: 'new', init: { category_id: categoryId } });
  };

  /**
   * Opens what hides `task` below the filters: the groups of its top-level
   * task (the list groups only those), every parent row on the way, and the
   * completed tasks if one on the way is completed. Returns the top-level task.
   */
  const reveal = (task: Task): Task => {
    const ancestors: string[] = [];
    let root = task;
    // A completed task on the way up hides the target as much as its own state.
    let hiddenByCompleted = task.completed;
    for (let parentId = task.parent_task_id; parentId; ) {
      ancestors.push(parentId);
      const parent = tasks.find((t) => t.id === parentId);
      if (!parent) break;
      root = parent;
      hiddenByCompleted ||= parent.completed;
      parentId = parent.parent_task_id;
    }
    if (hiddenByCompleted) setShowCompleted(true);
    expandGroups(categoryKey(root), dueKey(dueGroupOf(root, frame)));
    if (ancestors.length) setExpanded((prev) => new Set([...prev, ...ancestors]));
    return root;
  };

  /** A created task is brought into sight: the search goes, the filter shows its top-level task's category. */
  const showCreated = (task: Task) => {
    state.setSearch('');
    const root = reveal(task);
    const key = categoryKey(root);
    state.setFilter(key === UNCATEGORIZED_KEY ? [] : [CATEGORY + key]);
  };

  // The rail's plus opened this view to create a task.
  useNewFormRequest(openNew);

  /** The name field for a new subtask — nothing is created until it has a name. */
  const startAddingSubtask = (parent: Task) => {
    // Only expand: an open parent would otherwise collapse and hide the field.
    setExpanded((prev) => new Set([...prev, parent.id]));
    setAddingSubtask({ parentId: parent.id, token: ++subtaskFieldCount.current });
  };

  const createSubtask = (parent: Task, title: string) => createTask({ title, parent_task_id: parent.id, category_id: parent.category_id })
    .catch((e: unknown) => console.error('[TasksView] creating the subtask failed:', e));

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // ── The deep link from the global search ───────────────────────────

  /**
   * Tasks have no page of their own, so the view brings the row into sight —
   * and first clears what could hide it: search, filters, a collapsed group,
   * collapsed parent rows and the hidden completed state.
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

  const usedCategories = categoriesUsedBy(categories, roots);
  const usedTags = visibleTags([...new Set(roots.flatMap((task) => task.tags))], tagMap)
    .sort((a, b) => a.name.localeCompare(b.name));
  const categoryFilter = {
    label: t('filters.category'),
    chips: [
      ...usedCategories.map((c) => ({
        value: CATEGORY + c.id, label: categoryLabel(t, c), emoji: c.emoji, test: (task: Task) => task.category_id === c.id,
      })),
      ...(hasUncategorized(categories, roots) ? [{
        value: CATEGORY + UNCATEGORIZED_KEY, label: t('categories.uncategorized'), emoji: '📄',
        test: (task: Task) => categoryKey(task) === UNCATEGORIZED_KEY,
      }] : []),
    ],
  };
  const filter = [
    categoryFilter,
    {
      label: t('tasks.filter.priority'),
      chips: PRIORITIES_HIGH_FIRST.map((p) => ({
        value: PRIORITY + p,
        label: t('tasks.priority.' + p),
        // The one coloured icon of the filter lists, on purpose: the flag looks as on the task.
        icon: <Flag size={14} className={TASK_PRIORITY_COLORS[p]} />,
        test: (task: Task) => task.priority === p,
      })),
    },
    {
      label: t('filters.tags'),
      chips: usedTags.map((tag) => ({
        value: TAG + tag.id,
        label: tag.name,
        icon: <span className="block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: tag.color }} />,
        test: (task: Task) => task.tags.includes(tag.id),
      })),
    },
    {
      label: t('tasks.dueDate'),
      chips: DUE_GROUPS.filter((g) => g !== 'done' || showCompleted).map((g) => {
        const Icon = DUE_ICONS[g];
        return {
          value: DUE + g,
          label: t('tasks.due.' + g),
          icon: <Icon size={14} />,
          test: (task: Task) => dueGroupOf(task, frame) === g,
        };
      }),
    },
  ];

  // ── The list ───────────────────────────────────────────────────────

  const contextActions = (task: Task) => [
    {
      label: task.completed ? t('tasks.markActive') : t('tasks.markCompleted'),
      icon: task.completed ? <Square size={14} /> : <CheckSquare size={14} />,
      onClick: () => void toggleComplete(task.id),
    },
    { label: t('tasks.addSubtask'), icon: <Plus size={14} />, onClick: () => startAddingSubtask(task) },
    { label: t('tasks.linkEntry'), icon: <Link2 size={14} />, onClick: () => setLinkFor(task.id) },
    { label: t('contextMenu.rename'), icon: <Pencil size={14} />, onClick: () => startRename(task) },
    { label: t('contextMenu.delete'), icon: <Trash2 size={14} />, danger: true, onClick: () => void deleteTaskWithUndo(task.id) },
  ];

  const rowContext = (openMenu: TaskRowContext['openMenu'], sort: SortMode): TaskRowContext => ({
    frame, showCompleted, expanded, toggleExpand,
    renaming,
    setRenameValue: (value) => setRenaming((prev) => prev && { ...prev, value }),
    commitRename, cancelRename, startRename,
    openTask: (task) => openTask(task.id),
    startAddingSubtask,
    addingSubtask,
    createSubtask,
    stopAddingSubtask: (token) => setAddingSubtask((current) => (current?.token === token ? null : current)),
    pickLink: (task) => setLinkFor(task.id),
    openMenu,
    sortTasks: (list) => sortTasks(list, sort),
  });

  /** The groups for the chosen grouping — by category (in the categories' order, "No category" last) or by due date. */
  const groupItems = (shown: Task[], grouping: GroupingMode): ListGroup<Task>[] | null => {
    if (grouping === 'grouped') {
      return groupByCategory(shown, usedCategories, (task) => task.category_id, (c) => categoryLabel(t, c), t('categories.uncategorized'));
    }
    if (grouping === 'due') {
      const byDue = groupByDue(shown, frame);
      return DUE_GROUPS.map((g) => ({ key: dueKey(g), label: t('tasks.due.' + g), items: byDue[g] }));
    }
    return null;
  };

  const categoryEmoji = (key: string) =>
    (key === UNCATEGORIZED_KEY ? '📄' : usedCategories.find((c) => c.id === key)?.emoji);

  return (
    <>
      <CollectionList<Task>
        state={state}
        title={t('nav.tasks')}
        primaryAction={{ label: t('tasks.newTask'), onClick: openNew }}
        items={roots}
        itemKey={(task) => task.id}
        itemTitle={(task) => task.title}
        itemDate={(task) => task.created_at}
        dateField="created"
        itemDue={(task) => task.due_date}
        listOnly
        displayToggles={[{ label: t('tasks.showCompleted'), icon: CheckSquare, checked: showCompleted, onChange: setShowCompleted }]}
        groupings={[
          { value: 'flat', label: t('tasks.grouping.none'), icon: List },
          { value: 'grouped', label: t('tasks.grouping.category'), icon: FolderOpen },
          { value: 'due', label: t('tasks.grouping.due'), icon: CalendarClock },
        ]}
        filter={filter}
        // Rows draw themselves (`renderItem`); `describe` is only the fallback the frame asks for.
        describe={(task) => ({ title: task.title, onOpen: () => openTask(task.id) })}
        renderItem={(task, _layout, openMenu, sort) => <TaskRow task={task} ctx={rowContext(openMenu, sort)} />}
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
          onOpenTask={openTask}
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
