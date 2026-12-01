import { useTranslation } from 'react-i18next';
import { CalendarDays, Flag, Link2, Plus } from 'lucide-react';
import { useTaskStore } from '../../store/taskStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useUIStore } from '../../store/uiStore';
import { useTagMap, visibleTags } from '../../store/tagStore';
import { displayTitle } from '../../lib/entryTitle';
import { categoryLabel } from '../../lib/categories';
import { formatIsoDateShort } from '../../lib/formatDate';
import { linkItemsByKey } from '../../lib/linkItems';
import { useLinkItems } from '../../hooks/useLinkItems';
import {
  dueGroupOf, linksOfTask, PRIORITIES_HIGH_FIRST, subtasksOf, TASK_PRIORITY_COLORS, taskLinkTarget, type DueFrame,
} from '../../lib/tasks';
import type { Task, TaskPriority } from '../../types';
import { DashboardRow, RENAME_INPUT_CLASS } from '../ui/DashboardItem';
import Button from '../ui/Button';
import ChipLine, { tagLineChip } from '../ui/ChipLine';
import CategorySelect from '../ui/CategorySelect';
import CollapseChevron from '../ui/CollapseChevron';
import Dropdown from '../ui/Dropdown';
import RenameField from '../ui/RenameField';
import { linkLineChip } from '../sidebar/fields/LinkedEntryPicker';
import TaskCheck from './TaskCheck';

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
  addSubtask: (task: Task) => void;
  pickLink: (task: Task) => void;
  openMenu: (task: Task, event: React.MouseEvent) => void;
  /** Subtasks in the list's order. */
  sortTasks: (tasks: Task[]) => Task[];
}

/**
 * One task of the list with its subtasks below it, at any depth: the tick,
 * the title, its tags, its links (a click opens the target), the due date
 * (overdue in red) and the priority. Subtask, category and link sit on hover;
 * the rest is in the context menu. A click on the row opens the detail dialog.
 */
export default function TaskRow({ task, ctx }: { task: Task; ctx: TaskRowContext }) {
  const { t } = useTranslation();
  // Like `.sidebar-item.active`: the mark hangs on the active view — it stays
  // while the deep link points at this row.
  const isTarget = useUIStore((s) => s.activeView.type === 'tasks' && s.activeView.id === task.id);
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
  const linkItems = linkItemsByKey(useLinkItems());
  const chips = [
    ...tags.map(tagLineChip),
    ...taskLinks.map((link) => linkLineChip(taskLinkTarget(link, t('properties.linkGone')), linkItems, t)),
  ];
  const due = task.due_date ? dueGroupOf(task, ctx.frame) : null;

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

        <div className="flex-1 min-w-0 flex items-center gap-2">
          {ctx.renaming?.id === task.id ? (
            <RenameField
              value={ctx.renaming.value}
              onChange={ctx.setRenameValue}
              onCommit={ctx.commitRename}
              onCancel={ctx.cancelRename}
              className={`${RENAME_INPUT_CLASS} text-sm text-soft`}
            />
          ) : (
            <>
              <span
                className={`min-w-0 shrink text-sm truncate ${task.completed ? 'line-through text-subtle' : 'text-soft'}`}
              >
                {displayTitle(t, 'task', task.title)}
              </span>
              {/* The title takes its room first; tags and links share the rest and give way
                  ("+N", at the least "+N" alone, in a very narrow row nothing) — also when the hover buttons appear. */}
              {chips.length > 0 && <ChipLine chips={chips} className="flex-1 min-w-0" plusOnly />}
            </>
          )}
        </div>

        {/* The everyday controls on hover: subtask, category, link. Appearing,
            they take room from the tags and links (+N), never from the title. */}
        <div className="row-hover-controls items-center gap-1.5 flex-shrink-0">
          <Button tone="neutral" compact small onClick={() => ctx.addSubtask(task)} title={t('tasks.addSubtask')} aria-label={t('tasks.addSubtask')}>
            <Plus size={12} />
          </Button>
          <CategorySelect
            categories={categories}
            value={task.category_id}
            onChange={(categoryId) => updateTask(task.id, { category_id: categoryId })}
            getLabel={(c) => categoryLabel(t, c)}
            align="right"
            title={t('filters.category')}
          />
          <Button tone="neutral" compact small onClick={() => ctx.pickLink(task)} title={t('tasks.linkEntry')} aria-label={t('tasks.linkEntry')}>
            <Link2 size={12} />
          </Button>
        </div>

        {task.due_date && (
          <span
            className={`flex items-center gap-1 text-xs flex-shrink-0 whitespace-nowrap ${
              due === 'overdue' ? 'text-danger font-semibold' : due === 'today' ? 'text-accent' : 'text-muted'}`}
            title={t('tasks.dueDate')}
          >
            <CalendarDays size={12} />
            {due === 'today' ? t('tasks.due.today') : formatIsoDateShort(task.due_date)}
          </span>
        )}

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
              className={`flex items-center px-1.5 py-0.5 rounded-md text-xs flex-shrink-0 task-priority-pill task-priority-pill-${task.priority}`}
              title={`${t('tasks.filter.priority')}: ${t('tasks.priority.' + task.priority)}`}
            >
              <Flag size={12} />
            </button>
          )}
        />
      </DashboardRow>

      {isExpanded && subtasks.length > 0 && (
        <div className="ml-6 mt-1.5 space-y-1.5">
          {subtasks.map((sub) => <TaskRow key={sub.id} task={sub} ctx={ctx} />)}
        </div>
      )}
    </div>
  );
}
