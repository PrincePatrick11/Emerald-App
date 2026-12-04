import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { displayTitle } from '../../lib/entryTitle';
import type { DueFrame } from '../../lib/tasks';
import type { Task } from '../../types';
import { DashboardRow } from '../ui/DashboardItem';
import TaskCheck from './TaskCheck';
import TaskDueDate from './TaskDueDate';

/**
 * A task as a short row that opens it: tick, title (struck through and
 * dimmed once done), `meta`, due date. A click anywhere but on the tick runs
 * `onOpen`. The subtasks in `TaskDialog` and the tasks in the tag window.
 */
export default function CompactTaskRow({ task, frame, onOpen, meta }: {
  task: Task;
  frame: DueFrame;
  onOpen: (id: string) => void;
  /** Before the due date — the number of a subtask's own subtasks. */
  meta?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <DashboardRow className={task.completed ? 'opacity-50' : ''} onClick={(e) => {
      if (!(e.target as HTMLElement).closest('button')) onOpen(task.id);
    }}>
      <TaskCheck task={task} />
      <button
        type="button"
        onClick={() => onOpen(task.id)}
        className={`flex-1 min-w-0 text-left text-sm truncate ${task.completed ? 'line-through text-subtle' : 'text-soft'}`}
      >
        {displayTitle(t, 'task', task.title)}
      </button>
      {meta}
      <TaskDueDate task={task} frame={frame} className="text-xs flex-shrink-0" quietClassName="text-muted" />
    </DashboardRow>
  );
}
