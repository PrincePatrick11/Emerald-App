import { useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { SquareDashed, X } from '../../lib/emeraldIconSet';
import RenameField from '../ui/RenameField';
import TaskAddRow from '../views/TaskAddRow';
import type { TemplateTask } from '../../lib/blocks/templates';
import { newTemplateTasks } from '../../lib/templateTasks';

/**
 * The tasks a template brings, on its page before the content (Z49): the
 * rows of an entry's tasks, but recognisably none yet — a dashed square
 * instead of the tick. A click on a title renames it in place (emptied, the
 * task goes), "×" removes it. Part of the page's draft; `onChange` gets the
 * change as a function, so that one follows on the other.
 */
export default function TemplateTasks({ tasks, onChange, adding, onAddingChange }: {
  tasks: readonly TemplateTask[];
  onChange: (change: (tasks: TemplateTask[]) => TemplateTask[]) => void;
  adding: boolean;
  onAddingChange: (adding: boolean) => void;
}) {
  const { t } = useTranslation();
  const [renaming, setRenaming] = useState<TemplateTask | null>(null);
  if (tasks.length === 0 && !adding) return null;

  const remove = (id: string) => onChange((list) => list.filter((task) => task.id !== id));
  const commitRename = () => {
    if (!renaming) return;
    const { id } = renaming;
    const title = renaming.title.trim();
    if (title) onChange((list) => list.map((task) => (task.id === id ? { ...task, title } : task)));
    else remove(id);
    setRenaming(null);
  };

  return (
    <section className="mb-6" aria-label={t('entryHead.tasks')}>
      <p className="label-xs mb-2">{tasks.length > 0 ? t('templates.tasksCount', { total: tasks.length }) : t('entryHead.tasks')}</p>
      {tasks.map((task) => (
        <div key={task.id} className="entry-task-row template-task-row">
          <SquareDashed size={16} className="text-subtle flex-shrink-0" />
          {renaming?.id === task.id ? (
            <RenameField
              value={renaming.title}
              onChange={(title) => setRenaming({ id: task.id, title })}
              onCommit={commitRename}
              onCancel={() => setRenaming(null)}
              className="template-task-input selectable"
              ariaLabel={t('templates.renameTask')}
            />
          ) : (
            <>
              <button type="button" className="entry-task-title" title={task.title} onClick={() => setRenaming(task)}>
                {task.title}
              </button>
              <button
                type="button"
                className="block-row-action template-task-remove"
                title={t('templates.removeTask')}
                aria-label={t('templates.removeTask')}
                onClick={() => remove(task.id)}
              >
                <X size={12} />
              </button>
            </>
          )}
        </div>
      ))}
      <TaskAddRow
        adding={adding}
        onAddingChange={onAddingChange}
        // At once: a lock or closing the window saves the page's draft right after (`pendingAdds`).
        onAdd={(title) => flushSync(() => onChange((list) => [...list, ...newTemplateTasks([title])]))}
      />
    </section>
  );
}
