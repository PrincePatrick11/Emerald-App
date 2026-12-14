import { describe, expect, it } from 'vitest';
import { activeConditions, filterCanMatch, matchesFilter, parseViewFilter, parseViewSort, showsEverything, sortModeOf, viewEntries } from './views';
import { serializeBlocks } from './blocks/blockHtml';
import type { Entry } from '../types';

const live = { categories: new Set(['c1']), tags: new Set(['t1']) };
const entry = (category_id: string | null, tags: string[]) => ({ id: 'e', content: '', created_at: '2026-01-01T12:00:00Z', category_id, tags });

describe('tag rule of a view filter', () => {
  it('lets through entries with a live tag of the rule', () => {
    expect(matchesFilter(entry('c1', ['t1']), { tags: ['t1'] }, live)).toBe(true);
  });

  it('matches nothing once the tag is in the trash or gone', () => {
    expect(matchesFilter(entry('c1', ['t2']), { tags: ['t2'] }, live)).toBe(false);
    expect(matchesFilter(entry('c1', ['t2']), { tags: [] }, live)).toBe(false);
  });

  it('keeps an empty tag list when read: it means nothing', () => {
    expect(parseViewFilter({ tags: [] })).toEqual({ tags: [] });
  });

  it('shows everything without a rule', () => {
    expect(matchesFilter(entry(null, []), {}, live)).toBe(true);
  });
});

describe('filterCanMatch', () => {
  it('is false when a rule names nothing alive, true otherwise', () => {
    expect(filterCanMatch({}, live)).toBe(true);
    expect(filterCanMatch({ categories: ['c1'], tags: ['t1'] }, live)).toBe(true);
    expect(filterCanMatch({ categories: ['x'] }, live)).toBe(false);
    expect(filterCanMatch({ tags: [] }, live)).toBe(false);
  });
});

describe('conditions and sorts on block values', () => {
  const offers = new Map([['field:n', { key: 'field:n', label: 'Stufe', kind: 'number' as const, sortable: true }]]);
  const scope = { offers, today: '2026-12-14' };
  const config = JSON.stringify({ elements: [{ id: 'n', kind: 'number', label: 'Stufe', uses: { values: true } }] });
  const withLevel = (id: string, level: number | null, updated: string): Entry => ({
    id, title: id, category_id: null, tags: [], deleted_at: null, created_at: updated, updated_at: updated,
    content: serializeBlocks([{
      id: `b-${id}`, type: 'core.fields', html: '',
      attrs: { 'data-block-config': config, ...(level === null ? {} : { 'data-block-data': JSON.stringify({ values: { n: level } }) }) },
    }]),
  });
  const plain = { ...withLevel('plain', null, '2026-12-01T10:00:00Z'), content: '<p>no blocks</p>' };
  const entries = [withLevel('a', 3, '2026-12-03T10:00:00Z'), withLevel('b', 7, '2026-12-02T10:00:00Z'), withLevel('empty', null, '2026-12-04T10:00:00Z'), plain];
  const live2 = { ...live, values: scope };

  it('lets through only entries whose value passes', () => {
    const shown = viewEntries(entries, { filter: { blocks: [{ key: 'field:n', op: 'gt', arg: 4 }] }, sort: { by: 'updated', dir: 'desc' } }, live2);
    expect(shown.map((e) => e.id)).toEqual(['b']);
  });

  it('ignores a condition still waiting for its value — it neither narrows nor counts', () => {
    const filter = { blocks: [{ key: 'field:n', op: 'gt' as const }] };
    expect(viewEntries(entries, { filter, sort: { by: 'updated', dir: 'desc' } }, live2)).toHaveLength(4);
    expect(activeConditions(filter, offers)).toHaveLength(0);
    expect(showsEverything({ filter })).toBe(true);
  });

  it('matches nothing once no block offers the value any more', () => {
    const shown = viewEntries(entries, { filter: { blocks: [{ key: 'field:gone', op: 'empty' }] }, sort: { by: 'updated', dir: 'desc' } }, live2);
    expect(shown).toHaveLength(0);
  });

  it('judges "shows everything" and "can match" as the filter does', () => {
    const choices = new Map([['field:s', { key: 'field:s', label: 'Status', kind: 'choice' as const, options: [{ id: 'on', label: 'on' }], sortable: true }]]);
    // An option deleted since: incomplete — it narrows nothing.
    const stale = { blocks: [{ key: 'field:s', op: 'is' as const, arg: 'gone' }] };
    expect(showsEverything({ filter: stale }, choices)).toBe(true);
    expect(showsEverything({ filter: { blocks: [{ key: 'field:s', op: 'is', arg: 'on' }] } }, choices)).toBe(false);
    // A value no longer offered narrows to nothing: a new entry cannot appear there.
    const gone = { blocks: [{ key: 'field:x', op: 'empty' as const }] };
    expect(showsEverything({ filter: gone }, choices)).toBe(false);
    expect(filterCanMatch(gone, { ...live, values: { offers: choices, today: '2026-12-14' } })).toBe(false);
    expect(filterCanMatch(stale, { ...live, values: { offers: choices, today: '2026-12-14' } })).toBe(true);
  });

  it('"is empty" takes entries without the block and with the field empty', () => {
    const shown = viewEntries(entries, { filter: { blocks: [{ key: 'field:n', op: 'empty' }] }, sort: { by: 'updated', dir: 'desc' } }, live2);
    expect(shown.map((e) => e.id)).toEqual(['empty', 'plain']);
  });

  it('sorts by the value both ways, entries without it last', () => {
    const asc = viewEntries(entries, { filter: {}, sort: { by: 'block', key: 'field:n', dir: 'asc' } }, live2);
    const desc = viewEntries(entries, { filter: {}, sort: { by: 'block', key: 'field:n', dir: 'desc' } }, live2);
    expect(asc.map((e) => e.id)).toEqual(['a', 'b', 'empty', 'plain']);
    expect(desc.map((e) => e.id)).toEqual(['b', 'a', 'empty', 'plain']);
  });

  it('stores conditions and a block sort, and reads them back', () => {
    const filter = parseViewFilter(JSON.stringify({ blocks: [{ key: 'sigil.loaded', op: 'is', arg: true }] }));
    expect(filter).toEqual({ blocks: [{ key: 'sigil.loaded', op: 'is', arg: true }] });
    expect(parseViewSort({ by: 'block', key: 'sigil.targetDate', dir: 'asc' })).toEqual({ by: 'block', key: 'sigil.targetDate', dir: 'asc' });
    expect(parseViewSort({ by: 'block', dir: 'asc' })).toEqual({ by: 'updated', dir: 'asc' });
    expect(sortModeOf({ by: 'block', key: 'x', dir: 'asc' })).toBe('manual');
  });
});
