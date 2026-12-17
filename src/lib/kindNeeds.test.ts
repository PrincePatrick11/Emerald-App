import { describe, expect, it } from 'vitest';
import { chosenFacts, entryNeeds } from './kindNeeds';
import type { EntryFact, KindSelection } from './dbBackup';

// Not from `dbBackup`: it pulls in the stores, which want a browser.
const allKinds = (): KindSelection => ({
  includeTasks: true, includeCategories: true, includeTemplates: true, includeViews: true,
  includeBlocks: true, includeTags: true, includeImages: true, includeLexicon: true,
});

const fact = (over: Partial<EntryFact>): EntryFact => ({
  category: null, tags: [], images: false, created: '2026-12-01T10:00:00.000Z', deleted: false, ...over,
});

describe('chosenFacts', () => {
  const facts = [
    fact({ category: 'journal' }),
    fact({ category: 'dreams', deleted: true }),
    fact({ category: null, created: '2026-01-01T10:00:00.000Z' }),
  ];

  it('takes the chosen categories and the uncategorized ones', () => {
    expect(chosenFacts(facts, { categoryIds: ['journal'], includeUncategorized: false })).toHaveLength(1);
    expect(chosenFacts(facts, { categoryIds: null, includeUncategorized: true })).toHaveLength(3);
  });

  it('leaves out the trash and what is outside the period, as the export does', () => {
    const all = { categoryIds: null, includeUncategorized: true };
    expect(chosenFacts(facts, all, { includeDeleted: false })).toHaveLength(2);
    expect(chosenFacts(facts, all, { includeDeleted: true, dateFrom: '2026-06-01' })).toHaveLength(2);
  });
});

describe('entryNeeds', () => {
  const chosen = [
    fact({ category: 'journal', tags: ['t1'], images: true }),
    fact({ category: 'own', tags: ['t2'] }),
  ];

  it('names only what the chosen entries need, and nothing missing while it is chosen', () => {
    const needs = entryNeeds([fact({ category: 'journal' })], allKinds());
    expect(needs).toEqual([{ kind: 'includeCategories', missing: false, here: false, losing: 0 }]);
  });

  it('counts the entries that lose a kind left out', () => {
    const needs = entryNeeds(chosen, { ...allKinds(), includeCategories: false, includeImages: false });
    expect(needs.find((n) => n.kind === 'includeCategories')).toMatchObject({ missing: true, losing: 2 });
    expect(needs.find((n) => n.kind === 'includeImages')).toMatchObject({ missing: true, losing: 1 });
    expect(needs.find((n) => n.kind === 'includeTags')).toMatchObject({ missing: false });
  });

  it('on a merge, what the vault has already is no loss', () => {
    const needs = entryNeeds(chosen, { ...allKinds(), includeCategories: false, includeTags: false }, {
      categoryHere: (id) => id === 'journal' || id === 'own',
      tagHere: (id) => id === 't1',
    });
    expect(needs.find((n) => n.kind === 'includeCategories')).toMatchObject({ missing: false, here: true });
    expect(needs.find((n) => n.kind === 'includeTags')).toMatchObject({ missing: true, losing: 1 });
  });
});
