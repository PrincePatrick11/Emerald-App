import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task, TaskLink } from '../types';

const db = vi.hoisted(() => ({
  execute: vi.fn(),
  batch: vi.fn(),
  select: vi.fn(),
}));

vi.mock('../lib/db', () => ({ getDb: async () => db }));

import { createLinkedTasks, useTaskStore } from './taskStore';

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id, title: id, category_id: null, completed: false,
    description: '', tags: [], created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null, ...fields,
  };
}

/** Every statement written, as [sql, params] — `execute` and `batch` alike. */
function written(): [string, unknown[]][] {
  const out: [string, unknown[]][] = [];
  for (const call of db.execute.mock.calls) out.push([call[0], call[1] ?? []]);
  for (const call of db.batch.mock.calls) out.push(...(call[0] as [string, unknown[]][]));
  return out;
}

beforeEach(() => {
  db.execute.mockReset().mockResolvedValue({ rowsAffected: 1 });
  db.batch.mockReset().mockResolvedValue(undefined);
  db.select.mockReset().mockResolvedValue([]);
  useTaskStore.setState({
    tasks: [
      task('root'), task('linked'), task('other'),
    ],
    links: [
      { id: 'l1', task_id: 'linked', target_id: 'e1', target_type: 'entry', incoming: false },
      { id: 'l3', task_id: 'linked', target_id: 'root', target_type: 'task', incoming: false },
      { id: 'l2', task_id: 'other', target_id: 'e1', target_type: 'entry', incoming: false },
    ] satisfies TaskLink[],
  });
});

describe('creating', () => {
  it('writes the row and its tags in one batch and adds the task in front', async () => {
    const created = await useTaskStore.getState().createTask({
      title: 'New', tags: ['ta', 'tb', 'ta'],
    });
    expect(db.batch).toHaveBeenCalledTimes(1);
    const [statements] = db.batch.mock.calls[0] as [[string, unknown[]][]];
    expect(statements[0][0]).toMatch(/INSERT INTO tasks/);
    expect(statements.filter(([sql]) => sql.includes('task_tags')).length).toBe(3); // delete + two inserts
    expect(created).toMatchObject({ title: 'New', tags: ['ta', 'tb'], completed: false });
    expect(useTaskStore.getState().tasks[0].id).toBe(created.id);
  });

  it('starts untitled and empty', async () => {
    const created = await useTaskStore.getState().createTask();
    expect(created).toMatchObject({ title: '', description: '', tags: [] });
  });
});

describe('changing', () => {
  it('writes description and tags', async () => {
    await useTaskStore.getState().updateTask('other', { description: '<p>Hi</p>', tags: ['tx'] });
    const t = useTaskStore.getState().tasks.find((x) => x.id === 'other')!;
    expect(t).toMatchObject({ description: '<p>Hi</p>', tags: ['tx'] });
    const statements = written();
    expect(statements[0][0]).toMatch(/UPDATE tasks SET/);
    expect(statements.some(([sql, params]) => sql.includes('INSERT OR IGNORE INTO task_tags') && params.includes('tx'))).toBe(true);
  });

  it('writes a changed creation date, the task\'s date', async () => {
    const date = '2026-02-02T08:00:00.000Z';
    await useTaskStore.getState().updateTask('other', { created_at: date });
    expect(useTaskStore.getState().tasks.find((x) => x.id === 'other')!.created_at).toBe(date);
    const [sql, params] = written()[0];
    expect(sql).toMatch(/created_at=\$5/);
    expect(params[4]).toBe(date);
    // The later date moves it to the front: the list stays newest first.
    expect(useTaskStore.getState().tasks[0].id).toBe('other');
  });

  it('leaves the tags alone when the patch does not name them', async () => {
    await useTaskStore.getState().updateTask('other', { title: 'Renamed' });
    expect(written().some(([sql]) => sql.includes('task_tags'))).toBe(false);
  });

  it('gives a change as a function the task as the write before it left it', async () => {
    const add = (tag: string) => useTaskStore.getState().updateTask('other', (t) => ({ tags: [...t.tags, tag] }));
    await Promise.all([add('ta'), add('tb')]);
    expect(useTaskStore.getState().tasks.find((x) => x.id === 'other')!.tags).toEqual(['ta', 'tb']);
  });

  it('writes nothing when nothing changes', async () => {
    await useTaskStore.getState().updateTask('other', { title: 'other' });
    expect(written()).toEqual([]);
  });
});

describe('completing', () => {
  it('sets only the ticked task, with a new stamp', async () => {
    await useTaskStore.getState().setCompleted('root', true);
    const byId = Object.fromEntries(useTaskStore.getState().tasks.map((t) => [t.id, t]));
    expect(byId.root.completed).toBe(true);
    expect(byId.root.updated_at).not.toBe('2026-01-01T00:00:00.000Z');
    expect(byId.linked.completed || byId.other.completed).toBe(false);
    expect(written().map(([, params]) => params[2])).toEqual(['root']);
  });

  it('two quick toggles flip twice', async () => {
    await Promise.all([useTaskStore.getState().toggleComplete('other'), useTaskStore.getState().toggleComplete('other')]);
    expect(useTaskStore.getState().tasks.find((t) => t.id === 'other')!.completed).toBe(false);
    expect(written().map(([, params]) => params[0])).toEqual([1, 0]);
  });
});

describe('the trash', () => {
  it('deleting moves the one task and drops its links from memory', async () => {
    await useTaskStore.getState().deleteTask('linked');
    expect(written().map(([, params]) => params[1])).toEqual(['linked']);
    expect(useTaskStore.getState().tasks.map((t) => t.id)).toEqual(['root', 'other']);
    expect(useTaskStore.getState().links.map((l) => l.id)).toEqual(['l2']);
  });

  it('restoring brings back the one task, then reloads', async () => {
    await useTaskStore.getState().restoreTask('root');
    expect(written().map(([sql, params]) => [sql.startsWith('UPDATE tasks SET deleted_at=NULL'), params[0]])).toEqual([[true, 'root']]);
    expect(db.select.mock.calls.some(([sql]) => String(sql).includes('FROM tasks WHERE deleted_at IS NULL'))).toBe(true);
  });

  it('deleting for good takes the links from and to the task along, not the tasks linking to it', async () => {
    await useTaskStore.getState().permanentlyDeleteTask('root');
    expect(written().map(([sql]) => sql.split(' ').slice(0, 3).join(' '))).toEqual(['DELETE FROM task_links', 'DELETE FROM tasks']);
    expect(useTaskStore.getState().tasks.map((t) => t.id)).toEqual(['linked', 'other']);
    expect(useTaskStore.getState().links.map((l) => l.id)).toEqual(['l1', 'l2']);
  });
});

describe('links', () => {
  it('a task created in an entry is linked from the entry, and may still link back by hand', async () => {
    const [id] = await createLinkedTasks(['New'], { id: 'e7', category_id: 'c1' });
    const [sql, params] = written().find(([s]) => s.includes('INSERT INTO task_links'))!;
    expect(sql).toMatch(/incoming\)/);
    expect(params.slice(1)).toEqual([id, 'e7', 'entry', 1]);
    await useTaskStore.getState().addLink(id, 'e7', 'entry');
    expect(useTaskStore.getState().links.filter((l) => l.task_id === id).map((l) => l.incoming)).toEqual([true, false]);
  });

  it('adds a link once', async () => {
    await useTaskStore.getState().addLink('root', 'e9', 'entry');
    await useTaskStore.getState().addLink('root', 'e9', 'entry');
    expect(db.batch).toHaveBeenCalledTimes(1);
    // The row and its line in the link directory, in one batch.
    expect(written().map(([sql]) => sql.trim().split(' ').slice(0, 3).join(' '))).toEqual(['INSERT INTO task_links', 'INSERT INTO links']);
    expect(useTaskStore.getState().links.filter((l) => l.target_id === 'e9').length).toBe(1);
  });
});
