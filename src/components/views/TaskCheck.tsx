import { useTranslation } from 'react-i18next';
import { CheckSquare, Square } from '../../lib/emeraldIconSet';
import { useTaskStore } from '../../store/taskStore';
import type { Task } from '../../types';

/**
 * A task's tick: done or open, and its whole branch with it (`toggleComplete`).
 * The task row, the dialog's title and its subtasks, an entry's Tasks section — one size everywhere.
 */
export default function TaskCheck({ task, className = '' }: {
  task: Pick<Task, 'id' | 'completed'>;
  /** Appended — layout and spacing per place. */
  className?: string;
}) {
  const { t } = useTranslation();
  const toggleComplete = useTaskStore((s) => s.toggleComplete);
  const label = task.completed ? t('tasks.markActive') : t('tasks.markCompleted');
  return (
    <button
      type="button"
      onClick={() => void toggleComplete(task.id)}
      className={`text-muted hover:text-accent-raise flex-shrink-0${className ? ` ${className}` : ''}`}
      aria-label={label}
      title={label}
    >
      {task.completed ? <CheckSquare size={16} className="text-accent" /> : <Square size={16} />}
    </button>
  );
}
