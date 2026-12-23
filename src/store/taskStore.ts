import { create } from 'zustand';
import type Database from '../lib/sqlite';
import { getDb } from '../lib/db';
import { generateId, nowIso } from '../lib/helpers';
import { needsWrite, stampFor, type WriteOptions } from '../lib/stamp';
import { serialKey, serialized } from '../lib/serialize';
import { fromRow, toInt, type DbRow } from '../lib/row';
import { readTagLinks, tagStatements } from '../lib/tagRefs';
import { manualLinkStatement, taskLinkStatements } from '../lib/linkDirectory';
import { ownLinksOf } from '../lib/tasks';
import { sortItems } from '../lib/sortItems';
import type { Statement } from '../lib/blockStore';
import type { Entry, LinkTargetKind, Task, TaskLink } from '../types';

/**
 * The Tasks module's store: the tasks outside the trash with their tags, and
 * their links. The rules that need no database (a task's links, the
 * tasks linking to an entry) are in `lib/tasks.ts`.
 */

/** What a task can be given — on creation and on change. */
export type TaskFields = Pick<Task, 'title' | 'category_id' | 'description' | 'tags'>;

/** What a change can name: the creation date too — the task's date, like an entry's. */
export type TaskPatch = Partial<TaskFields & Pick<Task, 'created_at'>>;

/** `fields` brought into the shape the columns take: a description that is text, each tag once. */
function normalized<T extends Partial<TaskFields>>(fields: T): T {
  const out = { ...fields };
  if ('description' in out) out.description ??= '';
  if ('tags' in out) out.tags = [...new Set(out.tags ?? [])];
  return out;
}

interface TaskState {
  tasks: Task[];
  links: TaskLink[];

  fetchAll: () => Promise<void>;
  /** A new task: empty title ("Untitled task" is shown, `displayTitle`) unless `init` says otherwise. */
  createTask: (init?: Partial<TaskFields>) => Promise<Task>;
  /** `patch` as a function gets the task as every earlier write left it. */
  updateTask: (id: string, patch: TaskPatch | ((task: Task) => TaskPatch), options?: WriteOptions) => Promise<void>;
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

/** The statement that writes a task's own columns — everything but tags and the trash stamp. */
function rowStatement(task: Task): [string, unknown[]] {
  return [
    `UPDATE tasks SET
      title=$1, category_id=$2, completed=$3,
      description=$4, created_at=$5, updated_at=$6
     WHERE id=$7`,
    [
      task.title, task.category_id, toInt(task.completed),
      task.description, task.created_at, task.updated_at, task.id,
    ],
  ];
}

/** The statements that insert a new, open task with its tags and links. */
function insertStatements(task: Task): Statement[] {
  return [
    [
      `INSERT INTO tasks (id, title, category_id, completed, description, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        task.id, task.title, task.category_id, 0,
        task.description, task.created_at, task.updated_at,
      ],
    ],
    ...tagStatements('task', task.id, task.tags),
    ...taskLinkStatements(task.id, task.description),
  ];
}

/** A new, open task from what is given. */
function newTask(init: Partial<TaskFields>, now: string): Task {
  const fields = normalized(init);
  return {
    id: generateId(),
    title: fields.title ?? '',
    category_id: fields.category_id ?? null,
    completed: false,
    description: fields.description ?? '',
    tags: fields.tags ?? [],
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

/**
 * New tasks with these titles, the entry linking to each (`incoming`), in the category it
 * has now (a later change of either does not touch the other) — the tasks a
 * template brings. As statements for the batch that writes the entry, so that both are
 * there or neither; `commit` puts them into the store once it is through. Each
 * task is stamped a millisecond older than the one before it: lists show the
 * newest first, so they keep the template's order.
 */
export function planLinkedTasks(titles: readonly string[], entry: Pick<Entry, 'id' | 'category_id'>): { ids: string[]; statements: Statement[]; commit: () => void } {
  const now = Date.now();
  const tasks = titles.map((title, i) => newTask({ title, category_id: entry.category_id }, new Date(now - i).toISOString()));
  const links = tasks.map((task): TaskLink => ({ id: generateId(), task_id: task.id, target_id: entry.id, target_type: 'entry', incoming: true }));
  return {
    ids: tasks.map((task) => task.id),
    statements: [...tasks.flatMap(insertStatements), ...links.flatMap(linkStatements)],
    commit: () => {
      if (tasks.length) useTaskStore.setState((s) => ({ tasks: [...tasks, ...s.tasks], links: [...s.links, ...links] }));
    },
  };
}

/** Creates tasks with these titles, linked from the entry and in its category (`planLinkedTasks`); returns their IDs. */
export async function createLinkedTasks(titles: readonly string[], entry: Pick<Entry, 'id' | 'category_id'>): Promise<string[]> {
  const { ids, statements, commit } = planLinkedTasks(titles, entry);
  if (!ids.length) return [];
  await (await getDb()).batch(statements);
  commit();
  return ids;
}

/** The statements that insert a row of `task_links`, in the link directory too; that row goes with this one (CASCADE). */
function linkStatements(link: TaskLink): Statement[] {
  return [
    [
      'INSERT INTO task_links (id, task_id, target_id, target_type, incoming) VALUES ($1,$2,$3,$4,$5)',
      [link.id, link.task_id, link.target_id, link.target_type, toInt(link.incoming)],
    ],
    manualLinkStatement(link.id),
  ];
}

export const useTaskStore = create<TaskState>((set, get) => {
  /** Sets task `id` to the state `completedFor` gives for it. */
  const complete = (id: string, completedFor: (task: Task) => boolean) => serialized(serialKey('task', id), async () => {
    const task = get().tasks.find((t) => t.id === id);
    if (!task) return;
    const completed = completedFor(task);
    const now = nowIso();
    const db = await getDb();
    await db.execute('UPDATE tasks SET completed=$1, updated_at=$2 WHERE id=$3', [toInt(completed), now, id]);
    set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, completed, updated_at: now } : t)) }));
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
      const fields = normalized(typeof patch === 'function' ? patch(task) : patch);
      if (!needsWrite(task, fields, touch)) return;
      const db = await getDb();
      const merged: Task = { ...task, ...fields, updated_at: stampFor(task.updated_at, touch) };
      await db.batch([
        rowStatement(merged),
        ...('tags' in fields ? tagStatements('task', id, merged.tags) : []),
        // The description's chips: the link directory.
        ...('description' in fields ? taskLinkStatements(id, merged.description) : []),
      ]);
      // A new date moves the task: the list stays newest first, as loaded.
      const moved = merged.created_at !== task.created_at;
      set((s) => {
        const tasks = s.tasks.map((t) => (t.id === id ? merged : t));
        return { tasks: moved ? sortItems(tasks, 'date_desc', { date: (t) => t.created_at }) : tasks };
      });
    }),

    setCompleted: (id, completed) => complete(id, () => completed),
    // The state is read inside the chain: two quick toggles flip twice instead
    // of both reading the old state.
    toggleComplete: (id) => complete(id, (task) => !task.completed),

    deleteTask: async (id) => {
      const db = await getDb();
      await db.execute('UPDATE tasks SET deleted_at=$1 WHERE id=$2', [nowIso(), id]);
      // Links and tags stay in the database, for the way back; links are cleared
      // by permanentlyDeleteTask, emptying the trash and — via ON DELETE
      // CASCADE — `runPeriodicCleanup`, tags with the row (CASCADE).
      set((s) => ({
        tasks: s.tasks.filter((t) => t.id !== id),
        links: s.links.filter((l) => l.task_id !== id),
      }));
    },

    restoreTask: async (id) => {
      const db = await getDb();
      await db.execute('UPDATE tasks SET deleted_at=NULL WHERE id=$1', [id]);
      set({ tasks: await selectLiveTasks(db), links: await selectLiveLinks(db) });
    },

    permanentlyDeleteTask: async (id) => {
      const db = await getDb();
      // Links pointing at the task have no foreign key (polymorphic); its own
      // links and tags go with the row (CASCADE).
      await db.batch([
        ['DELETE FROM task_links WHERE task_id=$1 OR (target_type=\'task\' AND target_id=$1)', [id]],
        ['DELETE FROM tasks WHERE id=$1', [id]],
      ]);
      set((s) => ({
        tasks: s.tasks.filter((t) => t.id !== id),
        links: s.links.filter((l) => l.task_id !== id && !(l.target_type === 'task' && l.target_id === id)),
      }));
    },

    // Links under the task's key too: Cancel waits for it, and must see a link that is just being set or removed.
    addLink: (taskId, targetId, targetType) => serialized(serialKey('task', taskId), async () => {
      // A task does not link to itself.
      if (targetType === 'task' && targetId === taskId) return;
      // Already linked: nothing to do (the table holds each link only once).
      if (ownLinksOf(taskId, get().links).some((l) => l.target_id === targetId && l.target_type === targetType)) return;
      const db = await getDb();
      const link: TaskLink = { id: generateId(), task_id: taskId, target_id: targetId, target_type: targetType, incoming: false };
      await db.batch(linkStatements(link));
      set((s) => ({ links: [...s.links, link] }));
    }),

    removeLink: (id) => serialized(serialKey('task', get().links.find((l) => l.id === id)?.task_id ?? id), async () => {
      const db = await getDb();
      // Its row in the link directory goes with it (CASCADE).
      await db.execute('DELETE FROM task_links WHERE id=$1', [id]);
      set((s) => ({ links: s.links.filter((l) => l.id !== id) }));
    }),
  };
});
