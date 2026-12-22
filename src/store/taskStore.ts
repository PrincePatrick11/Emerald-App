import { create } from 'zustand';
import type Database from '../lib/sqlite';
import { getDb } from '../lib/db';
import { generateId, isoDayOrNull, nowIso } from '../lib/helpers';
import { needsWrite, stampFor, type WriteOptions } from '../lib/stamp';
import { serialKey, serialized } from '../lib/serialize';
import { fromRow, toInt, type DbRow } from '../lib/row';
import { readTagLinks, tagStatements } from '../lib/tagRefs';
import { subtreeIds, wouldLeaveTree } from '../lib/tasks';
import { manualLinkStatement, taskLinkStatements } from '../lib/linkDirectory';
import type { Statement } from '../lib/blockStore';
import { isTaskPriority, type LinkTargetKind, type Task, type TaskLink } from '../types';
import { useSettingsStore } from './settingsStore';

/**
 * The Tasks module's store: the tasks outside the trash with their tags, and
 * their links. The rules that need no database (branch, due groups, the
 * tasks linking to an entry) are in `lib/tasks.ts`.
 *
 * A task's branch is the task and its subtasks at any depth: completing,
 * deleting and restoring always take the whole branch.
 */

/**
 * The task that is open in the task list's dialog right now, if any. The list
 * and the sidebar mark its row from this — the tab itself stays on the plain
 * list, so it cannot carry the id. Not saved: a restart has no dialog open.
 * Fed by the task list's dialog only.
 */
export const useOpenTaskStore = create<{ id: string | null }>(() => ({ id: null }));

/** Tells the open-task mark which task is shown; `null` when no dialog is open. */
export function setOpenTaskId(id: string | null): void {
  if (useOpenTaskStore.getState().id !== id) useOpenTaskStore.setState({ id });
}

/** Clears the mark if it is still `id`'s — another task list may have taken it since. */
export function clearOpenTaskId(id: string): void {
  if (useOpenTaskStore.getState().id === id) useOpenTaskStore.setState({ id: null });
}

/** What a task can be given — on creation and on change. */
export type TaskFields = Pick<Task, 'title' | 'category_id' | 'parent_task_id' | 'priority' | 'description' | 'due_date' | 'tags'>;

/** `fields` brought into the shape the columns take: a valid priority, a due date as a day or none. */
function normalized<T extends Partial<TaskFields>>(fields: T): T {
  const out = { ...fields };
  if ('priority' in out && !isTaskPriority(out.priority)) out.priority = 'medium';
  if ('due_date' in out) out.due_date = isoDayOrNull(out.due_date);
  if ('description' in out) out.description ??= '';
  if ('tags' in out) out.tags = [...new Set(out.tags ?? [])];
  return out;
}

interface TaskState {
  tasks: Task[];
  links: TaskLink[];

  fetchAll: () => Promise<void>;
  /** A new task: empty title ("Untitled task" is shown, `displayTitle`), medium priority, unless `init` says otherwise. */
  createTask: (init?: Partial<TaskFields>) => Promise<Task>;
  updateTask: (id: string, patch: Partial<TaskFields>, options?: WriteOptions) => Promise<void>;
  /** Sets `id` done or open, and its subtasks with it. */
  setCompleted: (id: string, completed: boolean) => Promise<void>;
  toggleComplete: (id: string) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  restoreTask: (id: string) => Promise<void>;
  permanentlyDeleteTask: (id: string) => Promise<void>;

  addLink: (taskId: string, targetId: string, targetType: LinkTargetKind) => Promise<void>;
  removeLink: (id: string) => Promise<void>;
}

/** The tasks outside the trash, newest first, with their tags. */
async function selectLiveTasks(db: Database): Promise<Task[]> {
  const rows = await db.select<DbRow[]>(
    'SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY created_at DESC'
  );
  const tags = await readTagLinks(db, 'task');
  return rows.map((row) => {
    const task = fromRow.task(row);
    task.tags = tags.get(task.id) ?? [];
    return task;
  });
}

/** The links of the tasks outside the trash — those in the trash keep theirs for the way back. */
async function selectLiveLinks(db: Database): Promise<TaskLink[]> {
  const rows = await db.select<DbRow[]>(
    'SELECT * FROM task_links WHERE task_id IN (SELECT id FROM tasks WHERE deleted_at IS NULL)'
  );
  return rows.map(fromRow.taskLink);
}

/**
 * The tasks in the trash that went on their own — a subtask with the
 * stamp of its parent task belongs to that one (`deleteTask`) and comes back
 * with it (`restoreTask`). For the trash list.
 */
export async function selectTrashedTaskRoots(db: Database): Promise<{ id: string; title: string; deleted_at: string }[]> {
  return db.select(
    `SELECT t.id, t.title, t.deleted_at FROM tasks t
      WHERE t.deleted_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM tasks p WHERE p.id = t.parent_task_id AND p.deleted_at = t.deleted_at)`
  );
}

/**
 * `id` and its subtasks in the trash, from the database instead of from the
 * store, which knows only the active ones. With `trashedWith` only those that
 * arrived there with this stamp — i.e. with it, not earlier on their own.
 */
async function selectTrashedSubtree(db: Database, id: string, trashedWith?: string): Promise<string[]> {
  const rows = await db.select<{ id: string }[]>(
    `WITH RECURSIVE sub(id) AS (
       SELECT $1
       -- UNION, not UNION ALL: a circle A → B → A (from a broken backup) ends this way.
       UNION
       SELECT t.id FROM tasks t JOIN sub ON t.parent_task_id = sub.id
        WHERE t.deleted_at IS NOT NULL AND ($2 IS NULL OR t.deleted_at = $2)
     )
     SELECT id FROM sub`,
    [id, trashedWith ?? null]
  );
  return rows.map((r) => r.id);
}

/** The statement that writes a task's own columns — everything but tags and the trash stamp. */
function rowStatement(task: Task): [string, unknown[]] {
  return [
    `UPDATE tasks SET
      title=$1, category_id=$2, parent_task_id=$3, priority=$4, completed=$5,
      description=$6, due_date=$7, updated_at=$8
     WHERE id=$9`,
    [
      task.title, task.category_id, task.parent_task_id, task.priority, toInt(task.completed),
      task.description, task.due_date, task.updated_at, task.id,
    ],
  ];
}

/** The statements that insert a new, open task with its tags and links. */
function insertStatements(task: Task): Statement[] {
  return [
    [
      `INSERT INTO tasks (id, title, category_id, parent_task_id, priority, completed, description, due_date, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        task.id, task.title, task.category_id, task.parent_task_id, task.priority, 0,
        task.description, task.due_date, task.created_at, task.updated_at,
      ],
    ],
    ...tagStatements('task', task.id, task.tags),
    ...taskLinkStatements(task.id, task.description),
  ];
}

/** A new, open task from what is given; medium priority unless the vault's "Default priority" (Settings → Entries) says otherwise. */
function newTask(init: Partial<TaskFields>, now: string): Task {
  const fields = normalized(init);
  return {
    id: generateId(),
    title: fields.title ?? '',
    category_id: fields.category_id ?? null,
    parent_task_id: fields.parent_task_id ?? null,
    priority: fields.priority ?? useSettingsStore.getState().settings.tasks.defaultPriority,
    completed: false,
    description: fields.description ?? '',
    due_date: fields.due_date ?? null,
    tags: fields.tags ?? [],
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

/**
 * New tasks with these titles, each linked to the entry — the tasks a template
 * brings. As statements for the batch that writes the entry, so that both are
 * there or neither; `commit` puts them into the store once it is through. Each
 * task is stamped a millisecond older than the one before it: lists show the
 * newest first, so they keep the template's order.
 */
export function planLinkedTasks(titles: readonly string[], entryId: string): { ids: string[]; statements: Statement[]; commit: () => void } {
  const now = Date.now();
  const tasks = titles.map((title, i) => newTask({ title }, new Date(now - i).toISOString()));
  const links = tasks.map((task): TaskLink => ({ id: generateId(), task_id: task.id, target_id: entryId, target_type: 'entry' }));
  return {
    ids: tasks.map((task) => task.id),
    statements: [...tasks.flatMap(insertStatements), ...links.flatMap(linkStatements)],
    commit: () => {
      if (tasks.length) useTaskStore.setState((s) => ({ tasks: [...tasks, ...s.tasks], links: [...s.links, ...links] }));
    },
  };
}

/** Creates tasks with these titles, linked to the entry (`planLinkedTasks`); returns their IDs. */
export async function createLinkedTasks(titles: readonly string[], entryId: string): Promise<string[]> {
  const { ids, statements, commit } = planLinkedTasks(titles, entryId);
  if (!ids.length) return [];
  await (await getDb()).batch(statements);
  commit();
  return ids;
}

/** The statements that insert a hand-set link, in the link directory too; that row goes with this one (CASCADE). */
function linkStatements(link: TaskLink): Statement[] {
  return [
    [
      'INSERT INTO task_links (id, task_id, target_id, target_type) VALUES ($1,$2,$3,$4)',
      [link.id, link.task_id, link.target_id, link.target_type],
    ],
    manualLinkStatement(link.id),
  ];
}

export const useTaskStore = create<TaskState>((set, get) => {
  /**
   * Sets task `id` to the state `completedFor` gives for it, and its whole branch with
   * it. "Last modified" jumps only on the ticked task; on the subtasks it is a
   * consequence (`lib/stamp.ts`), and any that already had that state are
   * not written.
   */
  const completeBranch = (id: string, completedFor: (task: Task) => boolean) => serialized(serialKey('task', id), async () => {
    const task = get().tasks.find((t) => t.id === id);
    if (!task) return;
    const completed = completedFor(task);
    const db = await getDb();
    const now = nowIso();
    const branch = new Set(subtreeIds(get().tasks, id));
    const changed = get().tasks.filter((t) => branch.has(t.id) && (t.id === id || t.completed !== completed));
    const stamps = new Map(changed.map((t) => [t.id, t.id === id ? now : t.updated_at]));

    for (const t of changed) {
      const write = () => db.execute(
        'UPDATE tasks SET completed=$1, updated_at=$2 WHERE id=$3',
        [toInt(completed), stamps.get(t.id), t.id]
      );
      // Subtasks through their own chain, so that a simultaneous updateTask
      // on one does not revert its completed column. The root itself already
      // runs under this key — queueing would wait on itself.
      if (t.id === id) await write();
      else await serialized(serialKey('task', t.id), write);
    }

    set((s) => ({
      tasks: s.tasks.map((t) => {
        const updated_at = stamps.get(t.id);
        return updated_at ? { ...t, completed, updated_at } : t;
      }),
    }));
  });

  return {
    tasks: [],
    links: [],

    fetchAll: async () => {
      const db = await getDb();
      set({
        tasks: await selectLiveTasks(db),
        links: await selectLiveLinks(db),
      });
    },

    createTask: async (init = {}) => {
      const db = await getDb();
      const task = newTask(init, nowIso());
      await db.batch(insertStatements(task));
      set((s) => ({ tasks: [task, ...s.tasks] }));
      return task;
    },

    // serialized: see lib/serialize.ts. Same key as setCompleted — updateTask
    // writes the whole row from a snapshot merge, setCompleted reads the state
    // before writing; overlapping, one would overwrite the other.
    updateTask: (id, patch, { touch }: WriteOptions = {}) => serialized(serialKey('task', id), async () => {
      const task = get().tasks.find((t) => t.id === id);
      if (!task) return;
      const fields = normalized(patch);
      // A move under the task's own branch is dropped: the branch would leave the tree.
      if (fields.parent_task_id && wouldLeaveTree(get().tasks, id, fields.parent_task_id)) delete fields.parent_task_id;
      if (!needsWrite(task, fields, touch)) return;
      const db = await getDb();
      const merged: Task = { ...task, ...fields, updated_at: stampFor(task.updated_at, touch) };
      await db.batch([
        rowStatement(merged),
        ...('tags' in fields ? tagStatements('task', id, merged.tags) : []),
        // The description's chips: the link directory.
        ...('description' in fields ? taskLinkStatements(id, merged.description) : []),
      ]);
      set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? merged : t)) }));
    }),

    setCompleted: (id, completed) => completeBranch(id, () => completed),
    // The state is read inside the chain: two quick toggles flip twice instead
    // of both reading the old state.
    toggleComplete: (id) => completeBranch(id, (task) => !task.completed),

    deleteTask: async (id) => {
      const db = await getDb();
      const now = nowIso();
      const branch = subtreeIds(get().tasks, id);
      const gone = new Set(branch);

      // One stamp for all: `restoreTask` uses it to recognise what went together.
      await db.batch(branch.map((tid) => ['UPDATE tasks SET deleted_at=$1 WHERE id=$2', [now, tid]] as const));
      // Links and tags stay in the database, for the way back; links are cleared
      // by permanentlyDeleteTask, emptying the trash and — via ON DELETE
      // CASCADE — `runPeriodicCleanup`, tags with the row (CASCADE).
      set((s) => ({
        tasks: s.tasks.filter((t) => !gone.has(t.id)),
        links: s.links.filter((l) => !gone.has(l.task_id)),
      }));
    },

    restoreTask: async (id) => {
      const db = await getDb();
      const [row] = await db.select<{ deleted_at: string | null }[]>('SELECT deleted_at FROM tasks WHERE id=$1', [id]);
      // Already back — via its parent task or a second undo.
      if (!row?.deleted_at) return;
      // Along with the subtasks that went with it.
      const branch = await selectTrashedSubtree(db, id, row.deleted_at);
      await db.batch([
        ...branch.map((tid) => ['UPDATE tasks SET deleted_at=NULL WHERE id=$1', [tid]] as const),
        // If the parent task is still in the trash, the task moves up —
        // under an invisible parent task it would itself stay invisible.
        ['UPDATE tasks SET parent_task_id=NULL WHERE id=$1 AND parent_task_id IN (SELECT id FROM tasks WHERE deleted_at IS NOT NULL)', [id]],
      ]);
      set({ tasks: await selectLiveTasks(db), links: await selectLiveLinks(db) });
    },

    permanentlyDeleteTask: async (id) => {
      const db = await getDb();
      // Only from the trash: all subtasks in it go too, including those that
      // went on their own earlier — without their parent task they would be roots.
      const branch = await selectTrashedSubtree(db, id);
      const gone = new Set(branch);

      // Links pointing at the task have no foreign key (polymorphic); its own
      // links and tags go with the row (CASCADE).
      await db.batch(branch.flatMap((tid) => [
        ['DELETE FROM task_links WHERE task_id=$1 OR (target_type=\'task\' AND target_id=$1)', [tid]] as const,
        ['DELETE FROM tasks WHERE id=$1', [tid]] as const,
      ]));
      set((s) => ({
        tasks: s.tasks.filter((t) => !gone.has(t.id)),
        links: s.links.filter((l) => !gone.has(l.task_id) && !(l.target_type === 'task' && gone.has(l.target_id))),
      }));
    },

    addLink: async (taskId, targetId, targetType) => {
      // A task does not link to itself.
      if (targetType === 'task' && targetId === taskId) return;
      // Already linked: nothing to do (the table holds each link only once).
      if (get().links.some((l) => l.task_id === taskId && l.target_id === targetId && l.target_type === targetType)) return;
      const db = await getDb();
      const link: TaskLink = { id: generateId(), task_id: taskId, target_id: targetId, target_type: targetType };
      await db.batch(linkStatements(link));
      set((s) => ({ links: [...s.links, link] }));
    },

    removeLink: async (id) => {
      const db = await getDb();
      // Its row in the link directory goes with it (CASCADE).
      await db.execute('DELETE FROM task_links WHERE id=$1', [id]);
      set((s) => ({ links: s.links.filter((l) => l.id !== id) }));
    },
  };
});
