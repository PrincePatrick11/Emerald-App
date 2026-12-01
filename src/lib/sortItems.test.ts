import { describe, expect, it } from 'vitest';
import { sortItems } from './sortItems';

describe('sorting by due date', () => {
  const items = [
    { title: 'none', created: '2026-01-03', due: null },
    { title: 'later', created: '2026-01-01', due: '2026-12-20' },
    { title: 'soon', created: '2026-01-02', due: '2026-12-02' },
  ];

  it('puts the soonest first and those without a date last', () => {
    const sorted = sortItems(items, 'due_asc', { date: (i) => i.created, due: (i) => i.due });
    expect(sorted.map((i) => i.title)).toEqual(['soon', 'later', 'none']);
  });

  it('breaks a tie with the tiebreak', () => {
    const tied = [{ title: 'b', created: '', due: null }, { title: 'a', created: '', due: null }];
    const sorted = sortItems(tied, 'due_asc', {
      date: (i) => i.created, due: (i) => i.due, tiebreak: (x, y) => x.title.localeCompare(y.title),
    });
    expect(sorted.map((i) => i.title)).toEqual(['a', 'b']);
  });
});
