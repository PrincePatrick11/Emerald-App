import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '../types';
import type { Template } from '../lib/blocks/templates';

const db = vi.hoisted(() => ({ execute: vi.fn(), batch: vi.fn(), select: vi.fn() }));

vi.hoisted(() => {
  // Several stores read it on import.
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} } as unknown as Storage;
});

vi.mock('../lib/db', () => ({ getDb: async () => db, nextEntryNumber: async () => 1 }));

import { useEntryStore } from './entryStore';
import { useTaskStore } from './taskStore';
import { useTemplateStore } from './templateStore';
import { applyTemplateFields, saveEntryAsTemplate, undoTemplateFields } from './templateApply';
import { forgetTemplateTasks, withdrawTemplateTasks } from './templateTasks';
import { deleteEntryWithUndo } from './entryActions';
import { baselineKey, baselines, beginDiscard, endDiscard, trackEntryWrite } from './entryEdit';
import { useUndoStore } from './undoStore';

const template: Template = {
  id: 'tpl', name: 'Ritual', icon: '🌙', title: '', content: '', tags: [],
  tasks: [{ id: 'a', title: 'Candles' }, { id: 'b', title: 'Note the result' }],
  sort_order: 0, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null,
};

/** An entry being edited, as after "Edit". */
const editEntry = (id: string, category_id: string | null = null) => {
  useEntryStore.setState({ entries: [{ id, category_id, title: 'E', content: '', tags: [], updated_at: '' } as unknown as Entry] });
  baselines.set(baselineKey('entry', id), { scope: 'entry', id, patch: {}, stamp: undefined, stored: () => null });
};

const titles = () => useTaskStore.getState().tasks.map((task) => task.title);

beforeEach(() => {
  db.execute.mockReset().mockResolvedValue({ rowsAffected: 1 });
  db.batch.mockReset().mockResolvedValue(undefined);
  // The category's start template.
  db.select.mockReset().mockImplementation(async (sql: string) => (sql.includes('template_id FROM categories') ? [{ template_id: 'tpl' }] : []));
  useTaskStore.setState({ tasks: [], links: [] });
  useEntryStore.setState({ entries: [] });
  useTemplateStore.setState({ templates: [template] });
  baselines.clear();
});

describe('a template with tasks', () => {
  it('gives a new entry its own open tasks, linked, in the template\'s order, in the entry\'s batch', async () => {
    const entry = await useEntryStore.getState().createEntry({ categoryId: 'c' });
    const { tasks, links } = useTaskStore.getState();
    expect(titles()).toEqual(['Candles', 'Note the result']);
    expect(tasks.every((task) => !task.completed)).toBe(true);
    // Newest first is how the lists load: the order holds after a restart.
    expect(tasks[0].created_at > tasks[1].created_at).toBe(true);
    expect(links.map((l) => [l.task_id, l.target_id, l.target_type])).toEqual(tasks.map((task) => [task.id, entry.id, 'entry']));
    expect(tasks.some((task) => template.tasks.some((own) => own.id === task.id))).toBe(false);
    expect(db.batch).toHaveBeenCalledTimes(1);
    expect(useTemplateStore.getState().templates[0].tasks).toEqual(template.tasks);
  });

  it('puts them into the category the entry has then, and leaves them there', async () => {
    const categories = () => useTaskStore.getState().tasks.map((task) => task.category_id);
    const entry = await useEntryStore.getState().createEntry({ categoryId: 'c' });
    expect(categories()).toEqual(['c', 'c']);
    await useEntryStore.getState().updateEntry(entry.id, { category_id: 'd' });
    expect(categories()).toEqual(['c', 'c']);

    useTaskStore.setState({ tasks: [], links: [] });
    editEntry('e1', 'd');
    await applyTemplateFields('e1', template);
    expect(categories()).toEqual(['d', 'd']);

    useTaskStore.setState({ tasks: [], links: [] });
    editEntry('e2');
    await applyTemplateFields('e2', template);
    expect(categories()).toEqual([null, null]);
  });

  it('gives a blank entry (import, duplicate) none', async () => {
    await useEntryStore.getState().createEntry({ categoryId: 'c', blank: true });
    expect(titles()).toEqual([]);
  });

  it('brings them when applied later, and Undo takes them back', async () => {
    editEntry('e1');
    await applyTemplateFields('e1', template);
    expect(titles()).toEqual(['Candles', 'Note the result']);
    await undoTemplateFields('e1', template);
    expect(titles()).toEqual([]);
  });

  it('brings none once Cancel has begun, and leaves them to the entry once the edit is done', async () => {
    editEntry('e1');
    beginDiscard('e1');
    await applyTemplateFields('e1', template);
    expect(titles()).toEqual([]);
    endDiscard('e1');
    baselines.clear();
    await applyTemplateFields('e1', template);
    expect(await withdrawTemplateTasks('e1')).toEqual([]);
    expect(titles()).toHaveLength(2);
  });

  it('deleting waits for a template still being inserted and takes its tasks along', async () => {
    editEntry('e1');
    trackEntryWrite('e1', Promise.resolve().then(() => applyTemplateFields('e1', template)));
    await deleteEntryWithUndo('e1');
    expect(titles()).toEqual([]);
    expect(useEntryStore.getState().entries).toEqual([]);
  });

  it('a task that cannot be taken back does not keep the deleted entry from its Undo', async () => {
    const entry = await useEntryStore.getState().createEntry({ categoryId: 'c' });
    const { deleteTask } = useTaskStore.getState();
    const [first, second] = useTaskStore.getState().tasks;
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    useTaskStore.setState({ deleteTask: (id) => (id === first.id ? Promise.reject(new Error('busy')) : deleteTask(id)) });
    await deleteEntryWithUndo(entry.id);
    expect(titles()).toEqual([first.title]);
    const restoreTask = vi.fn().mockResolvedValue(undefined);
    useTaskStore.setState({ restoreTask, deleteTask });
    useEntryStore.setState({ restoreEntry: vi.fn().mockResolvedValue(undefined) });
    await useUndoStore.getState().executeUndo();
    expect(restoreTask.mock.calls).toEqual([[second.id]]);
    error.mockRestore();
  });

  it('saving an entry as a template takes the titles of its tasks, done ones too, in their order', async () => {
    const entry = await useEntryStore.getState().createEntry({ categoryId: 'c' });
    const own = useTaskStore.getState().tasks;
    await useTaskStore.getState().createTask({ title: 'Of another entry' });
    await useTaskStore.getState().setCompleted(own[0].id, true);
    // The link directory's answer: both tasks, and an entry linking here.
    db.select.mockImplementation(async (sql: string) => (/FROM links/.test(sql)
      ? [...own.map((task) => ({ kind: 'task', id: task.id })), { kind: 'entry', id: 'e9' }] : []));
    const saved = await saveEntryAsTemplate(entry.id);
    expect(saved?.tasks.map((task) => task.title)).toEqual(['Candles', 'Note the result']);
    // Rows of the template's own; the entry's tasks stay as they are.
    expect(saved?.tasks.some((task) => own.some((other) => other.id === task.id))).toBe(false);
    expect(useTaskStore.getState().tasks.find((task) => task.id === own[0].id)?.completed).toBe(true);
  });

  it('leaves them alone once the edit is over', async () => {
    const entry = await useEntryStore.getState().createEntry({ categoryId: 'c' });
    forgetTemplateTasks(entry.id);
    expect(await withdrawTemplateTasks(entry.id)).toEqual([]);
    expect(titles()).toHaveLength(2);
  });

  it('a new entry deleted while still being made takes them along, and Undo asks for them back', async () => {
    const entry = await useEntryStore.getState().createEntry({ categoryId: 'c' });
    const ids = useTaskStore.getState().tasks.map((task) => task.id);
    await deleteEntryWithUndo(entry.id);
    expect(titles()).toEqual([]);
    const restoreTask = vi.fn().mockResolvedValue(undefined);
    useTaskStore.setState({ restoreTask });
    const restoreEntry = vi.fn().mockResolvedValue(undefined);
    useEntryStore.setState({ restoreEntry });
    await useUndoStore.getState().executeUndo();
    expect(restoreTask.mock.calls.map(([id]) => id)).toEqual(ids);
  });
});
