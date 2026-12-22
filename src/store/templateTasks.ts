import { useTaskStore } from './taskStore';

/**
 * The tasks a template brought into an entry during its running edit, by
 * entry. They belong to that edit: whatever takes the template back — Undo in
 * its notice, Cancel, deleting the entry — takes them along
 * (`withdrawTemplateTasks`). Once the edit is over they are tasks like any
 * other (`forgetTemplateTasks`, called where the edit's baseline ends).
 * In memory only, like the baselines (`entryEdit`).
 */
const brought = new Map<string, string[]>();

export function rememberTemplateTasks(entryId: string, taskIds: readonly string[]): void {
  if (taskIds.length) brought.set(entryId, [...(brought.get(entryId) ?? []), ...taskIds]);
}

export function forgetTemplateTasks(entryId: string): void {
  brought.delete(entryId);
}

/**
 * Puts the tasks of the running edit into the trash and says which went — for
 * an undo that brings them back. One that fails is logged and stays; whatever
 * takes the template back goes ahead.
 */
export async function withdrawTemplateTasks(entryId: string): Promise<string[]> {
  const ids = brought.get(entryId) ?? [];
  brought.delete(entryId);
  const gone: string[] = [];
  for (const id of ids) {
    // Deleted by hand meanwhile: that is the user's.
    if (!useTaskStore.getState().tasks.some((task) => task.id === id)) continue;
    try {
      await useTaskStore.getState().deleteTask(id);
      gone.push(id);
    } catch (err) {
      console.error('[templateTasks] taking back a task failed:', err);
    }
  }
  return gone;
}
