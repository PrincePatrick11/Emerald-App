import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task, TaskLink } from '../types';

const db = vi.hoisted(() => ({
  execute: vi.fn(),
  batch: vi.fn(),
  select: vi.fn(),
}));

vi.mock('../lib/db', () => ({ getDb: async () => db }));

import { clearOpenTaskId, setOpenTaskId, useOpenTaskStore, useTaskStore } from './taskStore';

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id, title: id, category_id: null, parent_task_id: null, priority: 'medium', completed: false,
    description: '', due_date: null, tags: [], created_at: '2026-01-01T00:00:00.000Z',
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
      task('root'), task('child', { parent_task_id: 'root' }),
      task('grandchild', { parent_task_id: 'child', completed: true }), task('other'),
    ],
    links: [
      { id: 'l1', task_id: 'child', target_id: 'e1', target_type: 'entry' },
      { id: 'l2', task_id: 'other', target_id: 'e1', target_type: 'entry' },
    ] satisfies TaskLink[],
  });
});

describe('creating', () => {
  it('writes the row and its tags in one batch and adds the task in front', async () => {
    const created = await useTaskStore.getState().createTask({
      title: 'New', due_date: '2026-12-24', tags: ['ta', 'tb', 'ta'], priority: 'high', parent_task_id: 'root',
    });
    expect(db.batch).toHaveBeenCalledTimes(1);
    const [statements] = db.batch.mock.calls[0] as [[string, unknown[]][]];
    expect(statements[0][0]).toMatch(/INSERT INTO tasks/);
    expect(statements.filter(([sql]) => sql.includes('task_tags')).length).toBe(3); // delete + two inserts
    expect(created).toMatchObject({ title: 'New', due_date: '2026-12-24', tags: ['ta', 'tb'], priority: 'high', parent_task_id: 'root', completed: false });
    expect(useTaskStore.getState().tasks[0].id).toBe(created.id);
  });

  it('starts untitled, medium, without due date', async () => {
    const created = await useTaskStore.getState().createTask();
    expect(created).toMatchObject({ title: '', priority: 'medium', due_date: null, description: '', tags: [] });
  });
});

describe('changing', () => {
  it('writes description, due date and tags; an impossible date becomes none', async () => {
    await useTaskStore.getState().updateTask('other', { description: '<p>Hi</p>', due_date: '2026-02-30', tags: ['tx'] });
    const t = useTaskStore.getState().tasks.find((x) => x.id === 'other')!;
    expect(t).toMatchObject({ description: '<p>Hi</p>', due_date: null, tags: ['tx'] });
    const statements = written();
    expect(statements[0][0]).toMatch(/UPDATE tasks SET/);
    expect(statements.some(([sql, params]) => sql.includes('INSERT OR IGNORE INTO task_tags') && params.includes('tx'))).toBe(true);
  });

  it('leaves the tags alone when the patch does not name them', async () => {
    await useTaskStore.getState().updateTask('other', { title: 'Renamed' });
    expect(written().some(([sql]) => sql.includes('task_tags'))).toBe(false);
  });

  it('writes nothing when nothing changes', async () => {
    await useTaskStore.getState().updateTask('other', { title: 'other' });
    expect(written()).toEqual([]);
  });

  it('does not move a task under its own subtask', async () => {
    await useTaskStore.getState().updateTask('root', { parent_task_id: 'grandchild' });
    expect(useTaskStore.getState().tasks.find((t) => t.id === 'root')!.parent_task_id).toBeNull();
    expect(written()).toEqual([]);
  });
});

describe('completing', () => {
  it('takes the branch along, and only the ticked task gets a new stamp', async () => {
    await useTaskStore.getState().setCompleted('root', true);
    const byId = Object.fromEntries(useTaskStore.getState().tasks.map((t) => [t.id, t]));
    expect(byId.root.completed && byId.child.completed && byId.grandchild.completed).toBe(true);
    expect(byId.other.completed).toBe(false);
    expect(byId.root.updated_at).not.toBe('2026-01-01T00:00:00.000Z');
    expect(byId.child.updated_at).toBe('2026-01-01T00:00:00.000Z');
    // The grandchild was done already: not written.
    expect(written().map(([, params]) => params[2])).toEqual(['root', 'child']);
  });

  it('two quick toggles flip twice', async () => {
    await Promise.all([useTaskStore.getState().toggleComplete('other'), useTaskStore.getState().toggleComplete('other')]);
    expect(useTaskStore.getState().tasks.find((t) => t.id === 'other')!.completed).toBe(false);
    expect(written().map(([, params]) => params[0])).toEqual([1, 0]);
  });

  it('opening a done parent opens its subtasks', async () => {
    await useTaskStore.getState().setCompleted('root', true);
    await useTaskStore.getState().toggleComplete('root');
    expect(useTaskStore.getState().tasks.filter((t) => t.id !== 'other').every((t) => !t.completed)).toBe(true);
  });
});

describe('the trash', () => {
  it('deleting moves the branch with one stamp and drops its links from memory', async () => {
    await useTaskStore.getState().deleteTask('root');
    const statements = written();
    expect(statements.map(([, params]) => params[1])).toEqual(['root', 'child', 'grandchild']);
    expect(new Set(statements.map(([, params]) => params[0])).size).toBe(1);
    expect(useTaskStore.getState().tasks.map((t) => t.id)).toEqual(['other']);
    expect(useTaskStore.getState().links.map((l) => l.id)).toEqual(['l2']);
  });

  it('restoring brings back the branch that went with the same stamp, then reloads', async () => {
    db.select.mockImplementation(async (sql: string) => {
      if (sql.startsWith('SELECT deleted_at')) return [{ deleted_at: '2026-02-02T00:00:00.000Z' }];
      if (sql.includes('WITH RECURSIVE')) return [{ id: 'root' }, { id: 'child' }];
      return [];
    });
    await useTaskStore.getState().restoreTask('root');
    const restored = written().filter(([sql]) => sql.startsWith('UPDATE tasks SET deleted_at=NULL')).map(([, params]) => params[0]);
    expect(restored).toEqual(['root', 'child']);
    const recursive = db.select.mock.calls.find(([sql]) => String(sql).includes('WITH RECURSIVE'))!;
    expect(recursive[1]).toEqual(['root', '2026-02-02T00:00:00.000Z']);
  });

  it('restoring a task that is already back does nothing', async () => {
    db.select.mockResolvedValue([{ deleted_at: null }]);
    await useTaskStore.getState().restoreTask('root');
    expect(written()).toEqual([]);
  });
});

describe('links', () => {
  it('adds a link once', async () => {
    await useTaskStore.getState().addLink('root', 'e9', 'entry');
    await useTaskStore.getState().addLink('root', 'e9', 'entry');
    expect(db.batch).toHaveBeenCalledTimes(1);
    // The row and its line in the link directory, in one batch.
    expect(written().map(([sql]) => sql.trim().split(' ').slice(0, 3).join(' '))).toEqual(['INSERT INTO task_links', 'INSERT INTO links']);
    expect(useTaskStore.getState().links.filter((l) => l.target_id === 'e9').length).toBe(1);
  });
});

describe('the task open in its dialog', () => {
  beforeEach(() => useOpenTaskStore.setState({ id: null }));

  it('is the one marked, until the dialog closes', () => {
    expect(useOpenTaskStore.getState().id).toBeNull();
    setOpenTaskId('t1');
    expect(useOpenTaskStore.getState().id).toBe('t1');
    setOpenTaskId('t2');
    expect(useOpenTaskStore.getState().id).toBe('t2');
    setOpenTaskId(null);
    expect(useOpenTaskStore.getState().id).toBeNull();
  });

  it('is cleared by a closing dialog only while it is still that dialog\'s', () => {
    setOpenTaskId('t1');
    setOpenTaskId('t2');
    clearOpenTaskId('t1');
    expect(useOpenTaskStore.getState().id).toBe('t2');
    clearOpenTaskId('t2');
    expect(useOpenTaskStore.getState().id).toBeNull();
  });
});
