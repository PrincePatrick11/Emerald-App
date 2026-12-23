import { describe, expect, it } from 'vitest';
import {
  activeConditions, filterCanMatch, isCompositePage, mainSection, mapCollectionChips, matchesFilter, newSection, parseViewFilter, parseViewSections,
  parseViewSort, showsEverything, sortModeOf, viewDateField, viewEntries, viewEntriesOfSections,
} from './views';
import { serializeBlocks } from './blocks/blockHtml';
import type { Entry } from '../types';
import type { ConditionTree, ValueCondition } from './blocks/valueConditions';

/** Conditions that must all hold. */
const all = (...items: ValueCondition[]): ConditionTree => ({ mode: 'and', items });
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
  // A copy of a custom block: its field is keyed by the element (`field:n`).
  const config = JSON.stringify({ elements: [{ id: 'n', kind: 'number', label: 'Stufe', uses: { values: true } }], definition: 'd-n' });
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
    const shown = viewEntries(entries, { filter: { blocks: all({ key: 'field:n', op: 'gt', arg: 4 }) }, sort: { by: 'updated', dir: 'desc' } }, live2);
    expect(shown.map((e) => e.id)).toEqual(['b']);
  });

  it('ignores a condition still waiting for its value — it neither narrows nor counts', () => {
    const filter = { blocks: all({ key: 'field:n', op: 'gt' as const }) };
    expect(viewEntries(entries, { filter, sort: { by: 'updated', dir: 'desc' } }, live2)).toHaveLength(4);
    expect(activeConditions(filter, offers)).toHaveLength(0);
    expect(showsEverything({ filter })).toBe(true);
  });

  it('matches nothing once no block offers the value any more', () => {
    const shown = viewEntries(entries, { filter: { blocks: all({ key: 'field:gone', op: 'empty' }) }, sort: { by: 'updated', dir: 'desc' } }, live2);
    expect(shown).toHaveLength(0);
  });

  it('judges "shows everything" and "can match" as the filter does', () => {
    const choices = new Map([['field:s', { key: 'field:s', label: 'Status', kind: 'choice' as const, options: [{ id: 'on', label: 'on' }], sortable: true }]]);
    // An option deleted since: incomplete — it narrows nothing.
    const stale = { blocks: all({ key: 'field:s', op: 'is' as const, arg: 'gone' }) };
    expect(showsEverything({ filter: stale }, choices)).toBe(true);
    expect(showsEverything({ filter: { blocks: all({ key: 'field:s', op: 'is', arg: 'on' }) } }, choices)).toBe(false);
    // A value no longer offered narrows to nothing: a new entry cannot appear there.
    const gone = { blocks: all({ key: 'field:x', op: 'empty' as const }) };
    expect(showsEverything({ filter: gone }, choices)).toBe(false);
    expect(filterCanMatch(gone, { ...live, values: { offers: choices, today: '2026-12-14' } })).toBe(false);
    expect(filterCanMatch(stale, { ...live, values: { offers: choices, today: '2026-12-14' } })).toBe(true);
  });

  it('"is empty" takes entries without the block and with the field empty', () => {
    const shown = viewEntries(entries, { filter: { blocks: all({ key: 'field:n', op: 'empty' }) }, sort: { by: 'updated', dir: 'desc' } }, live2);
    expect(shown.map((e) => e.id)).toEqual(['empty', 'plain']);
  });

  it('sorts by the value both ways, entries without it last', () => {
    const asc = viewEntries(entries, { filter: {}, sort: { by: 'block', key: 'field:n', dir: 'asc' } }, live2);
    const desc = viewEntries(entries, { filter: {}, sort: { by: 'block', key: 'field:n', dir: 'desc' } }, live2);
    expect(asc.map((e) => e.id)).toEqual(['a', 'b', 'empty', 'plain']);
    expect(desc.map((e) => e.id)).toEqual(['b', 'a', 'empty', 'plain']);
  });

  describe('"and", "or" and groups', () => {
    const sort = { by: 'updated', dir: 'desc' } as const;
    const ids = (blocks: ConditionTree, extra: { categories?: string[] } = {}) =>
      viewEntries(entries, { filter: { ...extra, blocks }, sort }, live2).map((e) => e.id).sort();
    const low: ValueCondition = { key: 'field:n', op: 'lt', arg: 4 };
    const high: ValueCondition = { key: 'field:n', op: 'gt', arg: 6 };
    const none: ValueCondition = { key: 'field:n', op: 'empty' };

    it('"one is enough" lets through what passes any condition', () => {
      expect(ids({ mode: 'or', items: [low, high] })).toEqual(['a', 'b']);
      expect(ids({ mode: 'and', items: [low, high] })).toEqual([]);
    });

    it('a group is one item with its own mode', () => {
      // (low or high) and not empty → a, b; (low or high) or empty → all.
      expect(ids({ mode: 'and', items: [{ mode: 'or', items: [low, high] }, { key: 'field:n', op: 'gt', arg: 0 }] })).toEqual(['a', 'b']);
      expect(ids({ mode: 'or', items: [{ mode: 'or', items: [low, high] }, none] })).toEqual(['a', 'b', 'empty', 'plain']);
      // (low and high) or empty → only the empty ones.
      expect(ids({ mode: 'or', items: [{ mode: 'and', items: [low, high] }, none] })).toEqual(['empty', 'plain']);
    });

    it('an empty group and an incomplete condition neither narrow nor count', () => {
      const tree: ConditionTree = { mode: 'or', items: [{ mode: 'and', items: [] }, { key: 'field:n', op: 'gt' }, high] };
      expect(ids(tree)).toEqual(['b']);
      expect(activeConditions({ blocks: tree }, offers)).toEqual([high]);
      const idle: ConditionTree = { mode: 'and', items: [{ mode: 'or', items: [] }] };
      expect(ids(idle)).toHaveLength(4);
      expect(showsEverything({ filter: { blocks: idle } }, offers)).toBe(true);
    });

    it('counts the conditions of the groups too', () => {
      expect(activeConditions({ blocks: { mode: 'and', items: [{ mode: 'or', items: [low, high] }, none] } }, offers)).toHaveLength(3);
    });

    it('a value no longer offered is false: it blocks "and", under "or" the rest still match', () => {
      const gone: ValueCondition = { key: 'field:gone', op: 'empty' };
      expect(ids({ mode: 'and', items: [high, gone] })).toEqual([]);
      expect(ids({ mode: 'or', items: [high, gone] })).toEqual(['b']);
      expect(filterCanMatch({ blocks: { mode: 'or', items: [high, gone] } }, live2)).toBe(true);
      expect(filterCanMatch({ blocks: { mode: 'and', items: [high, { mode: 'or', items: [gone] }] } }, live2)).toBe(false);
    });

    it('holds together with the other rules of the filter', () => {
      const tree: ConditionTree = { mode: 'or', items: [low, high] };
      expect(ids(tree, { categories: ['c1'] })).toEqual([]);
    });
  });

  it('stores conditions and a block sort, and reads them back', () => {
    const filter = parseViewFilter(JSON.stringify({ blocks: all({ key: 'sigil.loaded', op: 'is', arg: true }) }));
    expect(filter).toEqual({ blocks: all({ key: 'sigil.loaded', op: 'is', arg: true }) });
    expect(parseViewSort({ by: 'block', key: 'sigil.targetDate', dir: 'asc' })).toEqual({ by: 'block', key: 'sigil.targetDate', dir: 'asc' });
    expect(parseViewSort({ by: 'block', dir: 'asc' })).toEqual({ by: 'created', dir: 'asc' });
    expect(sortModeOf({ by: 'block', key: 'x', dir: 'asc' })).toBe('manual');
  });
});

describe('sections of a view', () => {
  it('reads a collection section with its look, "open only" and chips — and drops a kind it does not know', () => {
    const sections = parseViewSections(JSON.stringify([
      { id: 'a', kind: 'entries', title: 'Sigils', filter: { categories: ['c1'] } },
      { id: 'b', kind: 'collection', collection: 'images', view: 'cards', filter: ['tag:t1', 3, 'tag:t1'] },
      { id: 'c', kind: 'collection', collection: 'tasks', view: 'cards', openOnly: false },
      { id: 'd', kind: 'collection', collection: 'calendar' },
      { id: 'e', kind: 'chart' },
    ]));
    expect(sections.map((section) => section.id)).toEqual(['a', 'b', 'c']);
    expect(sections[1]).toEqual({ id: 'b', kind: 'collection', title: '', collection: 'images', view: 'cards', openOnly: true, filter: ['tag:t1'] });
    // The tasks have no cards.
    expect(sections[2]).toMatchObject({ view: 'list', openOnly: false, filter: [] });
  });

  it('is the plain list with one entries section, a page otherwise', () => {
    expect(isCompositePage({ sections: [newSection('a')] })).toBe(false);
    expect(isCompositePage({ sections: [newSection('a'), newSection('b')] })).toBe(true);
    const tasksOnly = parseViewSections([{ id: 'x', kind: 'collection', collection: 'tasks' }]);
    expect(isCompositePage({ sections: tasksOnly })).toBe(true);
    expect(mainSection({ sections: tasksOnly })).toBeUndefined();
  });

  it('shows the entries of all its entry sections, each once, in the order of the first', () => {
    const entries = [
      { ...entry('c1', []), id: 'a', title: 'A', updated_at: '1', entry_number: 1 },
      { ...entry('c2', ['t1']), id: 'b', title: 'B', updated_at: '2', entry_number: 2 },
      { ...entry(null, []), id: 'c', title: 'C', updated_at: '3', entry_number: 3 },
    ] as unknown as Entry[];
    const both = { categories: new Set(['c1', 'c2']), tags: new Set(['t1']) };
    const first = newSection('s1', { filter: { categories: ['c1', 'c2'] }, sort: { by: 'title', dir: 'desc' } });
    const second = newSection('s2', { filter: { tags: ['t1'] } });
    expect(viewEntriesOfSections(entries, [first, second], both).map((e) => e.id)).toEqual(['b', 'a']);
    expect(viewEntriesOfSections(entries, [], both)).toEqual([]);
  });

  it('carries the tag and category IDs of a collection section\'s chips into another vault', () => {
    const [section] = parseViewSections([{ id: 'x', kind: 'collection', collection: 'tasks', filter: ['tag:t1', 'cat:c1', 'cat:gone', 'color:red', 'tag:t2'] }]);
    if (section.kind !== 'collection') throw new Error('a collection section');
    const mapped = mapCollectionChips(section, {
      tag: (id) => (id === 't1' ? 'T1' : id === 't2' ? 'T1' : null),
      category: (id) => (id === 'c1' ? 'C1' : null),
    });
    expect(mapped.filter).toEqual(['tag:T1', 'cat:C1', 'color:red']);
  });
});

describe('the entry\'s date', () => {
  it('is what views sort by and show unless they sort by "last changed"', () => {
    expect(parseViewSort(undefined)).toEqual({ by: 'created', dir: 'desc' });
    expect(newSection('s1').sort).toEqual({ by: 'created', dir: 'desc' });
    expect(viewDateField(undefined)).toBe('created');
    expect(viewDateField({ sort: { by: 'title', dir: 'asc' } })).toBe('created');
    expect(viewDateField({ sort: { by: 'block', key: 'x', dir: 'asc' } })).toBe('created');
    expect(viewDateField({ sort: { by: 'updated', dir: 'desc' } })).toBe('updated');
  });
});
