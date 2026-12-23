import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '../types';

const db = vi.hoisted(() => ({ execute: vi.fn(), batch: vi.fn(), select: vi.fn() }));
vi.mock('../lib/db', () => ({ getDb: async () => db }));

import { serialKey, settled } from '../lib/serialize';
import { saveTaskEdit, taskEditFields } from './taskEdit';
import { useTaskStore } from './taskStore';

const STAMP = '2026-01-01T00:00:00.000Z';
const task = (): Task => useTaskStore.getState().tasks[0];
const targets = () => useTaskStore.getState().links.filter((l) => l.task_id === 't').map((l) => l.target_id).sort();

beforeEach(() => {
  db.execute.mockReset().mockResolvedValue({ rowsAffected: 1 });
  db.batch.mockReset().mockResolvedValue(undefined);
  useTaskStore.setState({
    tasks: [{
      id: 't', title: 'Read', category_id: 'c1', completed: false, description: '<p>Text</p>', tags: ['ta'],
      created_at: STAMP, updated_at: STAMP, deleted_at: null,
    }],
    links: [
      { id: 'l2', task_id: 't', target_id: 'e2', target_type: 'entry', incoming: false },
      { id: 'l1', task_id: 't', target_id: 'e1', target_type: 'entry', incoming: false },
      { id: 'l3', task_id: 'other', target_id: 'e9', target_type: 'entry', incoming: false },
    ],
  });
});

describe('a task being edited', () => {
  it('sees a link removal still being written, so Cancel can bring the link back', async () => {
    let finish = () => {};
    db.execute.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve({ rowsAffected: 1 }); }));
    const removal = useTaskStore.getState().removeLink('l1');
    const cancelled = settled(serialKey('task', 't')).then(() => targets());
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish();
    await removal;
    expect(await cancelled).toEqual(['e2']);
  });

  it('brings back everything Cancel promises, the tick apart', async () => {
    const before = taskEditFields('t')!;
    await saveTaskEdit('t', { title: 'Else', content: '<p>Else</p>' });
    await useTaskStore.getState().updateTask('t', { category_id: null, tags: [], created_at: '2026-02-02T08:00:00.000Z' });
    await useTaskStore.getState().removeLink('l1');
    await useTaskStore.getState().addLink('t', 'e5', 'entry');
    await useTaskStore.getState().toggleComplete('t');
    expect(taskEditFields('t')).not.toEqual(before);

    await saveTaskEdit('t', before, { touch: STAMP });
    expect(JSON.stringify(taskEditFields('t'))).toBe(JSON.stringify(before));
    expect(targets()).toEqual(['e1', 'e2']);
    expect(task()).toMatchObject({ completed: true, updated_at: STAMP });
    // Another task's links are not touched.
    expect(useTaskStore.getState().links.some((l) => l.id === 'l3')).toBe(true);
  });

  it('leaves the links alone when the save does not name them', async () => {
    await saveTaskEdit('t', { title: 'Else' });
    expect(targets()).toEqual(['e1', 'e2']);
  });

  it('counts an emptied text as one never written', async () => {
    await saveTaskEdit('t', { content: '<p></p>' });
    expect(task().description).toBe('');
  });

  it('is null, and saves nothing, once the task is gone', async () => {
    useTaskStore.setState({ tasks: [], links: [] });
    expect(taskEditFields('t')).toBeNull();
    await saveTaskEdit('t', { title: 'x', links: [{ id: 'e1', targetKind: 'entry' }] });
    expect(db.batch).not.toHaveBeenCalled();
  });
});
