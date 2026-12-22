import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Flag } from '../../../lib/emeraldIconSet';
import { useTaskStore } from '../../../store/taskStore';
import { displayTitle } from '../../../lib/entryTitle';
import {
  currentDueFrame, priorityLabel, sortLinkedTasks, TASK_PRIORITY_COLORS, type DueFrame,
} from '../../../lib/tasks';
import { useLinkSources } from '../../../hooks/useLinkSources';
import type { Task } from '../../../types';
import TaskCheck from '../../views/TaskCheck';
import TaskDueDate from '../../views/TaskDueDate';
import SidebarSection, { SidebarEmpty, SidebarItemRow } from './SidebarSection';
import { useTaskDialog } from '../../../hooks/useTaskDialog';

/**
 * The tasks that link to an entry (#42), by hand or in their description
 * (the link directory, `useLinkSources`), in the properties window. Reading
 * and editing show the same list: a row ticks the task off (its whole branch,
 * as in the list) and opens it in the task dialog on a click; the open ones
 * come first, the done ones struck through at the end (`sortLinkedTasks`).
 * Without tasks it says so; tasks are added in the entry's head
 * (`EntryTasks`), whose list is the same (`useLinkedTasks`). "Linked entries" shows what
 * the entry itself links to, "Linked from" the entries linking here; a task
 * linking here appears only in this section.
 *
 * Its state — the open dialog, the typed title — belongs to one entry: the
 * caller keys it by `entryId`, so when another entry comes up underneath
 * (a middle click on a link in the dialog opens and shows a new tab) it
 * starts afresh instead of carrying the dialog over to that entry.
 */
export default function LinkedTasksSection({ entryId }: { entryId: string }) {
  const { t } = useTranslation();
  const linked = useLinkedTasks(entryId);
  const { open: openTask, dialog } = useTaskDialog();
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
              lead={<TaskCheck task={task} />}
              label={title}
              title={title}
              done={task.completed}
              meta={<TaskMeta task={task} frame={frame} />}
              onClick={() => openTask(task.id)}
            />
          );
        })}
      </SidebarSection>

      {dialog}
    </>
  );
}

/** The tasks linking to an entry, by hand or in their description: the open ones first, the done ones at the end. */
export function useLinkedTasks(entryId: string): Task[] {
  const tasks = useTaskStore((s) => s.tasks);
  const sources = useLinkSources('entry', entryId);
  return useMemo(() => {
    const linking = new Set(sources.filter((s) => s.kind === 'task').map((s) => s.id));
    return sortLinkedTasks(tasks.filter((task) => linking.has(task.id)));
  }, [tasks, sources]);
}

/**
 * Creates a task by its title, linked to the entry; its details are set in
 * the task dialog. Two writes: a failed link leaves the task without it — it
 * exists, in the Tasks list, but not with the entry. Either failure is logged.
 */
export function useCreateLinkedTask(entryId: string): (title: string) => Promise<void> {
  const createTask = useTaskStore((s) => s.createTask);
  const addLink = useTaskStore((s) => s.addLink);
  return (title: string) => createTask({ title })
    .then((task) => addLink(task.id, entryId, 'entry'))
    .catch((e: unknown) => console.error('[useCreateLinkedTask] creating or linking the task failed:', e));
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
