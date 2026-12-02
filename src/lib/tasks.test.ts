import { describe, expect, it } from 'vitest';
import type { Task, TaskLink } from '../types';
import { isoDayOrNull } from './helpers';
import {
  descriptionLinks, dueFrame, dueGroupOf, groupByDue, linksOfTask, sortLinkedTasks, subtasksOf, subtreeIds, tasksLinkingTo,
  wouldLeaveTree,
} from './tasks';

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id, title: id, category_id: null, parent_task_id: null, priority: 'medium', completed: false,
    description: '', due_date: null, tags: [], created_at: '', updated_at: '', deleted_at: null, ...fields,
  };
}

describe('the branch of a task', () => {
  const tasks = [
    task('a'), task('b', { parent_task_id: 'a' }), task('c', { parent_task_id: 'b' }),
    task('d', { parent_task_id: 'a' }), task('x'),
  ];

  it('is the task and its subtasks at any depth, the task first', () => {
    expect(subtreeIds(tasks, 'a')).toEqual(['a', 'b', 'd', 'c']);
    expect(subtreeIds(tasks, 'x')).toEqual(['x']);
  });

  it('ends on a circle of parent tasks', () => {
    const circle = [task('p', { parent_task_id: 'q' }), task('q', { parent_task_id: 'p' })];
    expect(subtreeIds(circle, 'p').sort()).toEqual(['p', 'q']);
  });

  it('a move under the task itself or its branch would leave the tree', () => {
    expect(wouldLeaveTree(tasks, 'a', 'c')).toBe(true);
    expect(wouldLeaveTree(tasks, 'a', 'a')).toBe(true);
    expect(wouldLeaveTree(tasks, 'b', 'd')).toBe(false);
  });

  it('subtasks are only the direct ones', () => {
    expect(subtasksOf(tasks, 'a').map((t) => t.id)).toEqual(['b', 'd']);
  });
});

describe('due groups', () => {
  // Wednesday, 2 December 2026.
  const wednesday = new Date(2026, 11, 2, 15, 0);

  it('the week ends on the day before the first weekday of the language', () => {
    expect(dueFrame(wednesday, 1)).toEqual({ today: '2026-12-02', weekEnd: '2026-12-06' });
    expect(dueFrame(wednesday, 0)).toEqual({ today: '2026-12-02', weekEnd: '2026-12-05' });
    // On the last day of the week, the week is that day.
    expect(dueFrame(new Date(2026, 11, 6), 1).weekEnd).toBe('2026-12-06');
  });

  it('sorts an open task by date: overdue, today, this week, later, none', () => {
    const frame = dueFrame(wednesday, 1);
    const open = (due_date: string | null) => ({ due_date, completed: false });
    expect(dueGroupOf(open('2026-12-01'), frame)).toBe('overdue');
    expect(dueGroupOf(open('2026-12-02'), frame)).toBe('today');
    expect(dueGroupOf(open('2026-12-06'), frame)).toBe('thisWeek');
    expect(dueGroupOf(open('2026-12-07'), frame)).toBe('later');
    expect(dueGroupOf(open(null), frame)).toBe('none');
  });

  it('puts every done task under "Done", never under "Overdue"', () => {
    const frame = dueFrame(wednesday, 1);
    for (const due_date of ['2026-11-01', '2026-12-02', '2027-01-01', null]) {
      expect(dueGroupOf({ due_date, completed: true }, frame)).toBe('done');
    }
  });

  it('groups every task once, every group present', () => {
    const frame = dueFrame(wednesday, 1);
    const groups = groupByDue([
      task('a', { due_date: '2026-11-01' }), task('b'), task('c', { due_date: '2026-12-02' }),
      task('d', { due_date: '2026-11-01', completed: true }),
    ], frame);
    expect(Object.fromEntries(Object.entries(groups).map(([g, list]) => [g, list.map((t) => t.id)]))).toEqual({
      overdue: ['a'], today: ['c'], thisWeek: [], later: [], none: ['b'], done: ['d'],
    });
  });
});

describe('a due date', () => {
  it('is a day that exists in the calendar, any year', () => {
    expect(isoDayOrNull('2026-12-24')).toBe('2026-12-24');
    expect(isoDayOrNull('2028-02-29')).toBe('2028-02-29');
    expect(isoDayOrNull('0050-03-01')).toBe('0050-03-01');
    expect(isoDayOrNull('2026-02-30')).toBeNull();
    expect(isoDayOrNull('2026-12-24T10:00')).toBeNull();
    expect(isoDayOrNull(20261224)).toBeNull();
  });
});

describe('tasks linking to an entry', () => {
  it('are those with a link to the entry, not to a task of the same ID', () => {
    const tasks = [task('t1'), task('t2'), task('t3')];
    const links: TaskLink[] = [
      { id: 'l1', task_id: 't2', target_id: 'e1', target_type: 'entry' },
      { id: 'l2', task_id: 't3', target_id: 'e1', target_type: 'task' },
      { id: 'l3', task_id: 't1', target_id: 'e2', target_type: 'entry' },
    ];
    expect(tasksLinkingTo(tasks, links, 'e1').map((t) => t.id)).toEqual(['t2']);
    expect(tasksLinkingTo(tasks, links, 'none')).toEqual([]);
  });
});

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
    const links: TaskLink[] = [{ id: 'l1', task_id: T1, target_id: E1, target_type: 'entry' }];
    const shown = linksOfTask(own, links);
    expect(shown.map((l) => [l.target_id, !!l.link])).toEqual([[E1, true], [E2, false]]);
  });

  it('make the task one linking to the entry', () => {
    const tasks = [task('t1', { description: `<p>${chip(E2)}</p>` }), task('t2')];
    expect(tasksLinkingTo(tasks, [], E2).map((t) => t.id)).toEqual(['t1']);
  });
});

describe('the order of an entry\'s tasks', () => {
  it('puts the open ones first, soonest due on top, then by priority, the done ones last', () => {
    const list = [
      task('done', { completed: true, due_date: '2026-01-01', priority: 'high' }),
      task('none-low', { priority: 'low' }),
      task('late', { due_date: '2026-12-31' }),
      task('none-high', { priority: 'high' }),
      task('soon-low', { due_date: '2026-11-28', priority: 'low' }),
      task('soon-high', { due_date: '2026-11-28', priority: 'high' }),
      task('done-2', { completed: true }),
    ];
    expect(sortLinkedTasks(list).map((t) => t.id)).toEqual([
      'soon-high', 'soon-low', 'late', 'none-high', 'none-low', 'done', 'done-2',
    ]);
  });

  it('leaves the list it was given alone', () => {
    const list = [task('b', { completed: true }), task('a')];
    sortLinkedTasks(list);
    expect(list.map((t) => t.id)).toEqual(['b', 'a']);
  });
});
