import { describe, expect, it } from 'vitest';
import { foldOldTasks, type OldTask, type OldTaskLink } from './oldTaskFields';

const task = (id: string, fields: Partial<OldTask> = {}): OldTask => ({ id, title: id, description: '', tags: [], ...fields });
const link = (task_id: string, target_id: string, target_type = 'task'): OldTaskLink => ({ id: `${task_id}-${target_id}`, task_id, target_id, target_type });
const fold = (tasks: OldTask[], links: OldTaskLink[] = [], language = 'en') => foldOldTasks(tasks, links, language, link);
const only = (fields: Partial<OldTask>, language = 'en') => fold([task('a', fields)], [], language).tasks[0].description;

describe('the old fields of a task in its description', () => {
  it('are lines of their own in the app\'s language', () => {
    const fields = { due_date: '2026-05-12', priority: 'high' };
    expect(only(fields, 'de-AT')).toBe('<p>Fällig: 12. Mai 2026</p><p>Priorität: Hoch</p>'); // lang-ok
    expect(only(fields)).toBe('<p>Due: May 12, 2026</p><p>Priority: High</p>');
    expect(only(fields, 'es')).toBe('<p>Vence: 12 de mayo de 2026</p><p>Prioridad: Alta</p>'); // lang-ok
    expect(only(fields, 'fr')).toBe('<p>Échéance : 12 mai 2026</p><p>Priorité : Haute</p>'); // lang-ok
    expect(only({ due_date: '2026-05-01' }, 'fr')).toBe('<p>Échéance : 1er mai 2026</p>'); // lang-ok
  });

  it('stand before what was written there, and an unknown value stays as it stood', () => {
    expect(only({ due_date: 'soon <3', priority: 'urgent', description: '<p>x</p>' })).toBe('<p>Due: soon &lt;3</p><p>Priority: urgent</p><p>x</p>');
  });

  it('leave a task without them as it is', () => {
    expect(only({ description: '<p></p>' })).toBe('<p></p>');
    expect(only({ due_date: null, priority: '', parent_task_id: 'gone' })).toBe('');
  });
});

describe('old subtasks', () => {
  it('become a tick list, nested, in their old order, with all they held', () => {
    const { tasks, foldedInto } = fold([
      task('a', { description: '<p>x</p>', tags: ['t1'] }),
      task('b', { parent_task_id: 'a', sort_order: 1, completed: 1, title: 'B <b>' }),
      task('c', { parent_task_id: 'a', sort_order: 0, due_date: '2026-05-12', priority: 'low', description: '<p>note</p>', tags: ['t2', 't1'] }),
      task('d', { parent_task_id: 'c' }),
    ]);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].tags).toEqual(['t1', 't2']);
    const box = (done: boolean) => `<li data-type="taskItem" data-checked="${done}"><label><input type="checkbox"${done ? ' checked="checked"' : ''}><span></span></label><div>`;
    expect(tasks[0].description).toBe('<p>x</p><p>Subtasks:</p><ul data-type="taskList">'
      + `${box(false)}<p>c – Due: May 12, 2026 · Priority: Low</p><p>note</p><ul data-type="taskList">${box(false)}<p>d</p></div></li></ul></div></li>`
      + `${box(true)}<p>B &lt;b&gt;</p></div></li></ul>`);
    expect([...foldedInto].sort()).toEqual([['b', 'a'], ['c', 'a'], ['d', 'a']]);
  });

  it('hand their links to the task they are in, each once and none to itself', () => {
    const { links } = fold(
      [task('a'), task('b', { parent_task_id: 'a' }), task('z')],
      [link('b', 'e', 'entry'), link('a', 'e', 'entry'), link('z', 'b'), link('b', 'a')],
    );
    expect(links.map((l) => `${l.task_id}>${l.target_id}`)).toEqual(['a>e', 'z>a']);
  });

  it('stay tasks, linked, where only one of the two is in the trash', () => {
    const { tasks, links } = fold([task('a'), task('b', { parent_task_id: 'a', deleted_at: '2026' }), task('c', { parent_task_id: 'b' })]);
    expect(tasks.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(links.map((l) => `${l.task_id}>${l.target_id}`)).toEqual(['b>a', 'c>b']);
    expect(fold([task('a', { deleted_at: '2026' }), task('b', { parent_task_id: 'a', deleted_at: '2026' })]).tasks).toHaveLength(1);
  });

  it('of a file built to stall the import are done in a moment', () => {
    const depth = 10_000;
    const chain = Array.from({ length: depth }, (_, i) => [task(`n${i}`, { parent_task_id: `n${i - 1}` }), task(`leaf${i}`, { parent_task_id: `n${i}` })]).flat();
    const { tasks, foldedInto } = fold([...chain, task('open', { priority: 'low', description: '<'.repeat(500_000) })]);
    expect(tasks.map((t) => t.id)).toEqual(['n0', 'open']);
    expect(foldedInto.get(`leaf${depth - 1}`)).toBe('n0');
  });

  it('of a circle are all still there', () => {
    const { tasks } = fold([task('a', { parent_task_id: 'b' }), task('b', { parent_task_id: 'a' }), task('c', { parent_task_id: 'b' }), task('d', { parent_task_id: 'd' })]);
    expect(tasks.map((t) => t.id)).toEqual(['a', 'b', 'd']);
    expect(tasks[1].description).toContain('<p>c</p>');
  });
});
