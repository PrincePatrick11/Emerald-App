import { describe, expect, it } from 'vitest';
import { entriesByTag } from './tagEntries';
import type { Entry } from '../types';

// The date the rows show and sort by is the entry's own (`created_at`); "last changed" plays no part.
const entry = (id: string, created_at: string, tags: string[], block_tags?: string[]) =>
  ({ id, title: id, created_at, updated_at: '2026-12-01', tags, block_tags }) as unknown as Entry;

describe('entriesByTag', () => {
  const a = entry('a', '2026-03-01', ['t1']);
  const b = entry('b', '2026-05-01', ['t1', 't2']);
  const c = entry('c', '2026-04-01', [], ['t1']);

  it('lists every entry under each tag it carries, the blocks\' tags included', () => {
    const map = entriesByTag([a, b, c], 'date_desc');
    expect(map.get('t1')?.map((e) => e.id)).toEqual(['b', 'c', 'a']);
    expect(map.get('t2')?.map((e) => e.id)).toEqual(['b']);
  });

  it('sorts by the date the rows show, in the order asked for', () => {
    expect(entriesByTag([a, b, c], 'date_asc').get('t1')?.map((e) => e.id)).toEqual(['a', 'c', 'b']);
  });

  it('has no key for a tag no entry carries', () => {
    expect(entriesByTag([a], 'date_desc').has('t2')).toBe(false);
  });
});
