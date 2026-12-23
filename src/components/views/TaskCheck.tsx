import { useTranslation } from 'react-i18next';
import { CheckSquare, Square } from '../../lib/emeraldIconSet';
import { useTaskStore } from '../../store/taskStore';
import type { Task } from '../../types';

/**
 * A task's tick: done or open (`toggleComplete`).
 * The task row, an entry's Tasks section, a list of links — one size everywhere; larger only in the head of the task's own page.
 */
export default function TaskCheck({ task, size = 16, className = '' }: {
  task: Pick<Task, 'id' | 'completed'>;
  size?: number;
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
      {task.completed ? <CheckSquare size={size} className="text-accent" /> : <Square size={size} />}
    </button>
  );
}
