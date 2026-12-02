import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Flag } from 'lucide-react';
import { useTaskStore } from '../../../store/taskStore';
import { displayTitle } from '../../../lib/entryTitle';
import {
  currentDueFrame, priorityLabel, sortLinkedTasks, tasksLinkingTo, TASK_PRIORITY_COLORS, type DueFrame,
} from '../../../lib/tasks';
import type { Task } from '../../../types';
import type TaskDialogType from '../../views/TaskDialog';
import TaskCheck from '../../views/TaskCheck';
import TaskDueDate from '../../views/TaskDueDate';
import AddField from '../../ui/AddField';
import SidebarSection, { SidebarEmpty, SidebarItemRow } from './SidebarSection';

type TaskDialogComponent = typeof TaskDialogType;

/**
 * The task dialog brings the text editor, so it is loaded when it is first
 * opened, not with the sidebar — and shown only once it is there: under a
 * `Suspense` that waited for it, the editor would mount into effects React
 * reconnects, and TipTap's view is gone by then.
 */
const loadTaskDialog = (): Promise<TaskDialogComponent> => import('../../views/TaskDialog').then((m) => m.default);

/**
 * The tasks that link to an entry (#42), by hand or in their description,
 * in the right sidebar. Reading and editing show the same list: a row ticks
 * the task off (its whole branch, as in the list) and opens it in the task
 * dialog on a click; the open ones come first, the done ones struck through
 * at the end (`sortLinkedTasks`). Like the tags (`TagsField`/`TagsSection`):
 * without tasks it says so, and only while `editing` a field below creates
 * a task by its title, linked to the entry; its details are set in the
 * dialog. "Linked entries" shows what the entry itself links to; a task
 * linking here appears only in this section.
 *
 * Its state — the open dialog, the typed title — belongs to one entry: the
 * caller keys it by `entryId`, so when another entry comes up underneath
 * (a middle click on a link in the dialog opens and shows a new tab) it
 * starts afresh instead of carrying the dialog over to that entry.
 */
export default function LinkedTasksSection({ entryId, editing }: { entryId: string; editing: boolean }) {
  const { t } = useTranslation();
  const tasks = useTaskStore((s) => s.tasks);
  const links = useTaskStore((s) => s.links);
  const linked = useMemo(() => sortLinkedTasks(tasksLinkingTo(tasks, links, entryId)), [tasks, links, entryId]);
  const createTask = useTaskStore((s) => s.createTask);
  const addLink = useTaskStore((s) => s.addLink);
  const [dialog, setDialog] = useState<{ id: string; Dialog: TaskDialogComponent } | null>(null);
  const openTask = (id: string) => {
    void loadTaskDialog()
      .then((Dialog) => setDialog({ id, Dialog }))
      .catch((e: unknown) => console.error('[LinkedTasksSection] loading the task dialog failed:', e));
  };
  // Two writes: a failed link leaves the task without it — it exists, in the
  // Tasks list, but not here. Either failure is logged; the field is empty again.
  const create = (title: string) => {
    void createTask({ title })
      .then((task) => addLink(task.id, entryId, 'entry'))
      .catch((e: unknown) => console.error('[LinkedTasksSection] creating or linking the task failed:', e));
  };
  const frame = currentDueFrame();

  return (
    <>
      <SidebarSection
        storageKey="entry-sidebar-tasks-open"
        label={t('properties.linkedTasks')}
        count={linked.length}
      >
        {linked.length === 0 && <SidebarEmpty>{t('properties.noLinkedTasks')}</SidebarEmpty>}
        {linked.map((task) => {
          const title = displayTitle(t, 'task', task.title);
          return (
            <SidebarItemRow
              key={task.id}
              lead={<TaskCheck task={task} size={14} />}
              label={title}
              title={title}
              done={task.completed}
              meta={<TaskMeta task={task} frame={frame} />}
              onClick={() => openTask(task.id)}
            />
          );
        })}
        {editing && (
          <AddField className="mt-1 ml-[9px] mr-3" placeholder={t('properties.addLinkedTask')} onAdd={create} />
        )}
      </SidebarSection>

      {dialog && (
        <dialog.Dialog target={{ mode: 'edit', id: dialog.id }} onClose={() => setDialog(null)} onOpenTask={openTask} />
      )}
    </>
  );
}

/** Due date and the priority's flag, dimmed once done. */
function TaskMeta({ task, frame }: { task: Task; frame: DueFrame }) {
  const { t } = useTranslation();
  const priority = priorityLabel(t, task.priority);
  return (
    <>
      <TaskDueDate task={task} frame={frame} />
      <span className={`${TASK_PRIORITY_COLORS[task.priority]}${task.completed ? ' opacity-50' : ''}`} title={priority} aria-label={priority} role="img">
        <Flag size={12} />
      </span>
    </>
  );
}
