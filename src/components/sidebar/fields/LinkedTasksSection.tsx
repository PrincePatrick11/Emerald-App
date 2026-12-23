import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useEntryStore } from '../../../store/entryStore';
import { createLinkedTasks, useTaskStore } from '../../../store/taskStore';
import { displayTitle } from '../../../lib/entryTitle';
import { sortLinkedTasks, tasksOfEntry } from '../../../lib/tasks';
import { useLinkSources } from '../../../hooks/useLinkSources';
import type { Task } from '../../../types';
import TaskCheck from '../../views/TaskCheck';
import SidebarSection, { SidebarEmpty, SidebarItemRow } from './SidebarSection';
import { useShowHere } from '../../layout/areas/AreaContext';
import { taskView } from '../../../store/entryViews';

/**
 * An entry's tasks (#42): those created in it and those that link to it, by hand or in
 * their description (`tasksOfEntry`), in the properties window. Reading
 * and editing show the same list: a row ticks the task off
 * and opens its page on a click; the open ones
 * come first, the done ones struck through at the end (`sortLinkedTasks`).
 * Without tasks it says so; tasks are added in the entry's head
 * (`EntryTasks`), whose list is the same (`useLinkedTasks`). "Linked entries" shows what
 * the entry's text links to, "Linked from" the entries linking here; a task created
 * or linking here appears only in this section.
 */
export default function LinkedTasksSection({ entryId }: { entryId: string }) {
  const { t } = useTranslation();
  const linked = useLinkedTasks(entryId);
  const showHere = useShowHere();

  return (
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
            onClick={() => showHere(taskView(task.id))}
            view={taskView(task.id)}
          />
        );
      })}
    </SidebarSection>
  );
}

/** An entry's tasks (`tasksOfEntry`): the open ones first, the done ones at the end. */
export function useLinkedTasks(entryId: string): Task[] {
  const tasks = useTaskStore((s) => s.tasks);
  const links = useTaskStore((s) => s.links);
  const sources = useLinkSources('entry', entryId);
  return useMemo(() => sortLinkedTasks(tasksOfEntry(entryId, tasks, links, sources)), [entryId, tasks, links, sources]);
}

/**
 * Creates a task by its title, linked from the entry and in the category it has
 * at that moment; its details are set on the task's page. A failure is logged.
 */
export function useCreateLinkedTask(entryId: string): (title: string) => Promise<void> {
  return async (title: string) => {
    const entry = useEntryStore.getState().getEntry(entryId);
    if (!entry) return console.error('[useCreateLinkedTask] the entry is not loaded:', entryId);
    try {
      await createLinkedTasks([title], entry);
    } catch (e) {
      console.error('[useCreateLinkedTask] creating the task failed:', e);
    }
  };
}
