import { useTranslation } from 'react-i18next';
import { CalendarDays } from '../../lib/emeraldIconSet';
import { formatIsoDateShort } from '../../lib/formatDate';
import { dueGroupOf, type DueFrame } from '../../lib/tasks';
import type { Task } from '../../types';

/**
 * A task's due date: the calendar icon and the short date, "Today" in the
 * accent, an open task past its date in red. Nothing without a date. The
 * task row, a task's subtasks in its dialog and an entry's "Tasks" section.
 */
export default function TaskDueDate({ task, frame, size = 12, className = '', quietClassName = '' }: {
  task: Pick<Task, 'due_date' | 'completed'>;
  frame: DueFrame;
  size?: number;
  /** Appended — text size and layout per place. */
  className?: string;
  /** The colour of a date that is neither overdue nor today; else the place's own. */
  quietClassName?: string;
}) {
  const { t } = useTranslation();
  if (!task.due_date) return null;
  const due = dueGroupOf(task, frame);
  const tone = due === 'overdue' ? 'text-danger font-semibold' : due === 'today' ? 'text-accent' : quietClassName;
  return (
    <span className={`flex items-center gap-1 whitespace-nowrap ${tone} ${className}`} title={t('tasks.dueDate')}>
      <CalendarDays size={size} />
      {due === 'today' ? t('tasks.due.today') : formatIsoDateShort(task.due_date)}
    </span>
  );
}
