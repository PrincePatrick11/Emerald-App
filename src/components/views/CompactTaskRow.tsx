import { useTranslation } from 'react-i18next';
import { displayTitle } from '../../lib/entryTitle';
import type { Task } from '../../types';
import { ListRow } from '../ui/ListItem';
import TaskCheck from './TaskCheck';

/**
 * A task as a short row that opens it: tick, title (struck through and
 * dimmed once done). A click anywhere but on the tick runs
 * `onOpen`. The tasks in the tag window and in a view's tasks section.
 */
export default function CompactTaskRow({ task, onOpen }: {
  task: Task;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <ListRow className={task.completed ? 'opacity-50' : ''} onClick={(e) => {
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
    </ListRow>
  );
}
