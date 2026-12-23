import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { displayTitle } from '../../lib/entryTitle';
import { middleClickHandlers } from '../../lib/mouseButtons';
import { useOpenInNewTabAction } from '../../hooks/useOpenInNewTabAction';
import { taskView } from '../../store/entryViews';
import { openInNewTab } from '../../store/tabStore';
import type { Task } from '../../types';
import { useAreaId } from '../layout/areas/AreaContext';
import ContextMenu from '../ui/ContextMenu';
import { ListRow } from '../ui/ListItem';
import TaskCheck from './TaskCheck';

/**
 * A task as a short row that opens it: tick, title (struck through and
 * dimmed once done). A click anywhere but on the tick runs
 * `onOpen`; a middle click and the context menu open the task in a new tab.
 * The tasks in the tag window and in a view's tasks section.
 */
export default function CompactTaskRow({ task, onOpen }: {
  task: Task;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const areaId = useAreaId();
  const openInNewTabAction = useOpenInNewTabAction();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const openNewTab = () => { openInNewTab(taskView(task.id), { area: areaId }); };
  return (
    <>
      <ListRow
        className={task.completed ? 'opacity-50' : ''}
        onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) onOpen(task.id); }}
        onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}
        {...middleClickHandlers((target) => { if (!(target as HTMLElement).closest('button')) openNewTab(); })}
      >
        <TaskCheck task={task} />
        <button
          type="button"
          onClick={() => onOpen(task.id)}
          {...middleClickHandlers(openNewTab)}
          className={`flex-1 min-w-0 text-left text-sm truncate ${task.completed ? 'line-through text-subtle' : 'text-soft'}`}
        >
          {displayTitle(t, 'task', task.title)}
        </button>
      </ListRow>
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} actions={[openInNewTabAction(taskView(task.id))]} onClose={() => setMenu(null)} />
      )}
    </>
  );
}
