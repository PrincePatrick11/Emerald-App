import { useTranslation } from 'react-i18next';
import { Flag, Link2, Plus } from 'lucide-react';
import { useTaskStore } from '../../store/taskStore';
import { useCategoryStore } from '../../store/categoryStore';
import { selectAreaView, useTabStore } from '../../store/tabStore';
import { useAreaId } from '../layout/areas/AreaContext';
import { useTagMap, visibleTags } from '../../store/tagStore';
import { displayTitle } from '../../lib/entryTitle';
import { categoryLabel } from '../../lib/categories';
import { linkItemsByKey } from '../../lib/linkItems';
import { useLinkItems } from '../../hooks/useLinkItems';
import {
  linksOfTask, priorityLabel, PRIORITIES_HIGH_FIRST, subtasksOf, TASK_PRIORITY_COLORS, taskLinkTarget, type DueFrame,
} from '../../lib/tasks';
import type { Task, TaskPriority } from '../../types';
import { DashboardRow, RENAME_INPUT_CLASS } from '../ui/DashboardItem';
import AddField from '../ui/AddField';
import GiveWaySlot from '../ui/GiveWaySlot';
import ChipLine, { tagLineChip } from '../ui/ChipLine';
import CategorySelect, { ROW_CHIP_BUTTON_CLASS } from '../ui/CategorySelect';
import CollapseChevron from '../ui/CollapseChevron';
import Dropdown from '../ui/Dropdown';
import RenameField from '../ui/RenameField';
import { linkLineChip } from '../sidebar/fields/LinkedEntryPicker';
import TaskCheck from './TaskCheck';
import TaskDueDate from './TaskDueDate';

/** An icon-only chip button, the height of every chip in the row. */
const ROW_CHIP_ICON_BUTTON_CLASS = `${ROW_CHIP_BUTTON_CLASS} justify-center`;

/** What every row of the list shares — the list's state, handed down the tree. */
export interface TaskRowContext {
  frame: DueFrame;
  showCompleted: boolean;
  expanded: ReadonlySet<string>;
  toggleExpand: (id: string) => void;
  /** The row being renamed and its text. */
  renaming: { id: string; value: string } | null;
  setRenameValue: (value: string) => void;
  commitRename: () => void;
  cancelRename: () => void;
  startRename: (task: Task) => void;
  /** Opens the task's detail dialog. */
  openTask: (task: Task) => void;
  /** Shows the name field for a new subtask below `task`. */
  startAddingSubtask: (task: Task) => void;
  /** The task whose name field is shown. */
  addingSubtask: { parentId: string; token: number } | null;
  createSubtask: (parent: Task, title: string) => void;
  /** Closes the field opened with `token` — unless it was opened again meanwhile. */
  stopAddingSubtask: (token: number) => void;
  pickLink: (task: Task) => void;
  openMenu: (task: Task, event: React.MouseEvent) => void;
  /** Subtasks in the list's order. */
  sortTasks: (tasks: Task[]) => Task[];
}

/**
 * One task of the list with its subtasks below it, at any depth: the tick,
 * the title, its tags, its links (a click opens the target) and its category
 * (always shown; it gives way after the tags and links, before the title), the due date
 * (overdue in red) and the priority. Subtask and link sit on hover;
 * the rest is in the context menu. A click on the row opens the detail dialog.
 */
export default function TaskRow({ task, ctx }: { task: Task; ctx: TaskRowContext }) {
  const { t } = useTranslation();
  // Like `.sidebar-item.active`: the mark hangs on the active view — it stays
  // while the deep link points at this row.
  const areaId = useAreaId();
  const isTarget = useTabStore((s) => {
    const view = selectAreaView(s, areaId);
    return view.type === 'tasks' && view.id === task.id;
  });
  const allTasks = useTaskStore((s) => s.tasks);
  const links = useTaskStore((s) => s.links);
  const updateTask = useTaskStore((s) => s.updateTask);
  const categories = useCategoryStore((s) => s.categories);
  const tagMap = useTagMap();

  // "Show completed" applies at every level.
  const subtasks = ctx.sortTasks(subtasksOf(allTasks, task.id).filter((sub) => ctx.showCompleted || !sub.completed));
  const isExpanded = ctx.expanded.has(task.id);
  // Set by hand and those in the description (#222).
  const taskLinks = linksOfTask(task, links);
  const tags = visibleTags(task.tags, tagMap);
  const token = ctx.addingSubtask?.token ?? 0;
  const linkItems = linkItemsByKey(useLinkItems());
  const chips = [
    ...tags.map((tag) => tagLineChip(tag, true)),
    ...taskLinks.map((link) => linkLineChip(taskLinkTarget(link, t('properties.linkGone')), linkItems, t)),
  ];

  return (
    <div>
      <DashboardRow
        data-task-id={task.id}
        className={`${task.completed ? 'opacity-50' : ''} ${isTarget ? 'row-target' : ''}`}
        onContextMenu={(e) => ctx.openMenu(task, e)}
        // A click on the row opens the task; its own controls (tick, chevron,
        // hover buttons, links, priority, their menus) and the rename field keep theirs.
        onClick={(e) => {
          if (ctx.renaming?.id === task.id || (e.target as HTMLElement).closest('button, input, .list-toolbar-menu')) return;
          ctx.openTask(task);
        }}
      >
        <TaskCheck task={task} />

        {subtasks.length > 0
          ? <CollapseChevron collapsed={!isExpanded} onToggle={() => ctx.toggleExpand(task.id)} />
          : <span className="w-3.5 flex-shrink-0" />}

        {ctx.renaming?.id === task.id ? (
          <div className="flex-1 min-w-0">
            <RenameField
              value={ctx.renaming.value}
              onChange={ctx.setRenameValue}
              onCommit={ctx.commitRename}
              onCancel={ctx.cancelRename}
              className={`${RENAME_INPUT_CLASS} text-sm text-soft`}
            />
          </div>
        ) : (
          <>
            {/* Straight in the row, so the order of giving way is plain flex: the chip line
                has no room of its own and goes first, the category chip after it, the title last. */}
            {/* -ml-1: the chips sit 8px from the title, not the row's 12px gap. */}
            <span
              className={`min-w-0 shrink text-sm truncate ${task.completed ? 'line-through text-subtle' : 'text-soft'}`}
            >
              {displayTitle(t, 'task', task.title)}
            </span>
            {/* Tags and links share what the title leaves and give way ("+N", at the
                least "+N" alone, in a very narrow row nothing) — also when the hover buttons appear. */}
            {chips.length > 0
              ? <ChipLine chips={chips} className="flex-1 min-w-0 -ml-1" plusOnly compact />
              : <span className="flex-1" />}
          </>
        )}

        {/* The everyday controls on hover: subtask, link. Appearing,
            they take room from the tags and links (+N), never from the title. */}
        <div className="row-hover-controls items-center gap-1.5 flex-shrink-0">
          <button type="button" className={ROW_CHIP_ICON_BUTTON_CLASS} onClick={() => ctx.startAddingSubtask(task)} title={t('tasks.addSubtask')} aria-label={t('tasks.addSubtask')}>
            <Plus size={12} />
          </button>
          <button type="button" className={ROW_CHIP_ICON_BUTTON_CLASS} onClick={() => ctx.pickLink(task)} title={t('tasks.linkEntry')} aria-label={t('tasks.linkEntry')}>
            <Link2 size={12} />
          </button>
        </div>

        <TaskDueDate task={task} frame={ctx.frame} className="text-xs flex-shrink-0" quietClassName="text-muted" />

        {/* Always shown, after the due date — the hover buttons and the date stand to its left, so it never moves.
            In a tight row it gives way after the tags and links ("+N"), before the title. */}
        <GiveWaySlot>
          <CategorySelect
            categories={categories}
            value={task.category_id}
            onChange={(categoryId) => updateTask(task.id, { category_id: categoryId })}
            getLabel={(c) => categoryLabel(t, c)}
            align="right"
            portal
            title={t('filters.category')}
          />
        </GiveWaySlot>

        <Dropdown<TaskPriority>
          value={task.priority}
          options={PRIORITIES_HIGH_FIRST.map((p) => ({
            value: p,
            label: t('tasks.priority.' + p),
            icon: <Flag size={12} />,
            className: task.priority === p ? TASK_PRIORITY_COLORS[p] : undefined,
          }))}
          onChange={(priority) => updateTask(task.id, { priority })}
          align="right"
          trigger={({ open, toggle }) => (
            <button
              onClick={toggle}
              aria-haspopup="listbox"
              aria-expanded={open}
              className={`flex items-center h-[22px] px-1.5 rounded-md text-xs flex-shrink-0 task-priority-pill task-priority-pill-${task.priority}`}
              title={priorityLabel(t, task.priority)}
            >
              <Flag size={12} />
            </button>
          )}
        />
      </DashboardRow>

      {isExpanded && (subtasks.length > 0 || ctx.addingSubtask?.parentId === task.id) && (
        <div className="ml-6 mt-1.5 space-y-1.5">
          {subtasks.map((sub) => <TaskRow key={sub.id} task={sub} ctx={ctx} />)}
          {ctx.addingSubtask?.parentId === task.id && (
            <AddField
              // New for every opening: a click on "+" again gives a fresh, focused field.
              key={ctx.addingSubtask.token}
              autoFocus
              asRow
              titleSpacer
              placeholder={t('tasks.dialog.addSubtask')}
              onAdd={(title) => ctx.createSubtask(task, title)}
              onDone={() => ctx.stopAddingSubtask(token)}
            />
          )}
        </div>
      )}
    </div>
  );
}
