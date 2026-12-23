import { describe, expect, it } from 'vitest';
import { sortItems } from './sortItems';

describe('sorting', () => {
  it('breaks a tie with the tiebreak', () => {
    const tied = [{ title: 'b', created: '2026-01-01' }, { title: 'a', created: '2026-01-01' }, { title: 'c', created: '2026-01-02' }];
    const sorted = sortItems(tied, 'date_desc', { date: (i) => i.created, tiebreak: (x, y) => x.title.localeCompare(y.title) });
    expect(sorted.map((i) => i.title)).toEqual(['c', 'a', 'b']);
  });
});
