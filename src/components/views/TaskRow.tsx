import { useTranslation } from 'react-i18next';
import { CalendarDays, CheckSquare, Flag, Link2, Plus, Square } from 'lucide-react';
import { useTaskStore } from '../../store/taskStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useUIStore } from '../../store/uiStore';
import { useTagMap, visibleTags } from '../../store/tagStore';
import { displayTitle } from '../../lib/entryTitle';
import { categoryLabel } from '../../lib/categories';
import { formatIsoDateShort } from '../../lib/formatDate';
import { dueGroupOf, PRIORITIES_HIGH_FIRST, subtasksOf, TASK_PRIORITY_COLORS, type DueFrame } from '../../lib/tasks';
import type { Task, TaskPriority } from '../../types';
import { DashboardRow, RENAME_INPUT_CLASS } from '../ui/DashboardItem';
import Button from '../ui/Button';
import CardTags from '../ui/CardTags';
import CategorySelect from '../ui/CategorySelect';
import CollapseChevron from '../ui/CollapseChevron';
import Dropdown from '../ui/Dropdown';
import RenameField from '../ui/RenameField';
import { LinkTarget } from '../sidebar/fields/LinkedEntryPicker';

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
 * the rest is in the context menu.
 */
export default function TaskRow({ task, ctx }: { task: Task; ctx: TaskRowContext }) {
  const { t } = useTranslation();
  // Like `.sidebar-item.active`: the mark hangs on the active view — it stays
  // while the deep link points at this row.
  const isTarget = useUIStore((s) => s.activeView.type === 'tasks' && s.activeView.id === task.id);
  const allTasks = useTaskStore((s) => s.tasks);
  const links = useTaskStore((s) => s.links);
  const updateTask = useTaskStore((s) => s.updateTask);
  const toggleComplete = useTaskStore((s) => s.toggleComplete);
  const categories = useCategoryStore((s) => s.categories);
  const tagMap = useTagMap();

  // "Show completed" applies at every level.
  const subtasks = ctx.sortTasks(subtasksOf(allTasks, task.id).filter((sub) => ctx.showCompleted || !sub.completed));
  const isExpanded = ctx.expanded.has(task.id);
  const taskLinks = links.filter((l) => l.task_id === task.id);
  const tags = visibleTags(task.tags, tagMap);
  const due = task.due_date ? dueGroupOf(task, ctx.frame) : null;

  return (
    <div>
      <DashboardRow
        data-task-id={task.id}
        className={`${task.completed ? 'opacity-50' : ''} ${isTarget ? 'row-target' : ''}`}
        onContextMenu={(e) => ctx.openMenu(task, e)}
      >
        <button
          onClick={() => toggleComplete(task.id)}
          className="text-muted hover:text-accent-raise flex-shrink-0"
          aria-label={task.completed ? t('tasks.markActive') : t('tasks.markCompleted')}
        >
          {task.completed ? <CheckSquare size={16} className="text-accent" /> : <Square size={16} />}
        </button>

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
                className={`min-w-0 max-w-[60%] flex-shrink-0 text-sm truncate cursor-default ${task.completed ? 'line-through text-subtle' : 'text-soft'}`}
                onDoubleClick={() => ctx.startRename(task)}
              >
                {displayTitle(t, 'task', task.title)}
              </span>
              {/* The title keeps up to 60 % of the room; the tags give way first ("+N") when the hover buttons appear. */}
              {tags.length > 0 && <CardTags tags={tags} className="flex-1 min-w-0" />}
            </>
          )}
        </div>

        {/* The everyday controls on hover: subtask, category, link. Before the
            links, so that appearing they take room from the tags (+N), not move the chips. */}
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

        {taskLinks.length > 0 && (
          <div className="flex items-center gap-1 flex-shrink-0">
            {taskLinks.map((link) => (
              <LinkTarget
                key={link.id}
                // A target in the trash or gone for good reads "Deleted".
                target={{ id: link.target_id, targetKind: link.target_type, label: t('properties.linkGone') }}
              />
            ))}
          </div>
        )}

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
