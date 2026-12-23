import { describe, expect, it } from 'vitest';
import type { Task, TaskLink } from '../types';
import { descriptionLinks, linksOfTask, originLinksOf, sortLinkedTasks, tasksOfEntry } from './tasks';

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id, title: id, category_id: null, completed: false,
    description: '', tags: [], created_at: '', updated_at: '', deleted_at: null, ...fields,
  };
}

describe('links in the description (#222)', () => {
  const E1 = '11111111-1111-4111-8111-111111111111';
  const E2 = '22222222-2222-4222-8222-222222222222';
  const T1 = '33333333-3333-4333-8333-333333333333';
  const chip = (id: string, kind = 'entry', label = 'X') =>
    `<span data-type="internalLink" data-id="${id}" data-target-kind="${kind}" data-label="${label}">${label}</span>`;

  it('are the chips of the text, each target once, without invalid ones', () => {
    const html = `<p>${chip(E1)} and ${chip(E1)} and ${chip(T1, 'task')} ${chip('not-an-id')}</p>`;
    expect(descriptionLinks(html).map((l) => [l.target_type, l.target_id])).toEqual([['entry', E1], ['task', T1]]);
    expect(descriptionLinks('')).toEqual([]);
  });

  it('follow the hand-set links; a target that is both counts as set by hand', () => {
    const own = task(T1, { description: `<p>${chip(E1)} ${chip(E2)} ${chip(T1, 'task')}</p>` });
    const links: TaskLink[] = [{ id: 'l1', task_id: T1, target_id: E1, target_type: 'entry', incoming: false }];
    const shown = linksOfTask(own, links);
    expect(shown.map((l) => [l.target_id, !!l.link])).toEqual([[E1, true], [E2, false]]);
  });
});

describe('a task created in an entry', () => {
  const links: TaskLink[] = [{ id: 'l1', task_id: 'made', target_id: 'e1', target_type: 'entry', incoming: true }];

  it('is linked from the entry and links nowhere itself', () => {
    expect(linksOfTask(task('made'), links)).toEqual([]);
    expect(originLinksOf('made', links).map((l) => l.target_id)).toEqual(['e1']);
  });

  it('is one of the entry\'s tasks, beside those linking to it, each once', () => {
    const tasks = [task('other'), task('linking'), task('made')];
    const sources = [{ kind: 'task' as const, id: 'linking' }, { kind: 'task' as const, id: 'made' }, { kind: 'entry' as const, id: 'other' }];
    expect(tasksOfEntry('e1', tasks, links, sources).map((t) => t.id)).toEqual(['linking', 'made']);
    expect(tasksOfEntry('e2', tasks, links, []).length).toBe(0);
  });
});

describe('the order of an entry\'s tasks', () => {
  it('puts the open ones first, then the done ones, each newest first', () => {
    const list = [
      task('done-old', { completed: true, created_at: '2026-01-01T00:00:00.000Z' }),
      task('old', { created_at: '2026-01-02T00:00:00.000Z' }),
      task('done-new', { completed: true, created_at: '2026-05-01T00:00:00.000Z' }),
      task('new', { created_at: '2026-04-01T00:00:00.000Z' }),
    ];
    expect(sortLinkedTasks(list).map((t) => t.id)).toEqual(['new', 'old', 'done-new', 'done-old']);
  });

  it('leaves the list it was given alone', () => {
    const list = [task('b', { completed: true }), task('a')];
    sortLinkedTasks(list);
    expect(list.map((t) => t.id)).toEqual(['b', 'a']);
  });
});
