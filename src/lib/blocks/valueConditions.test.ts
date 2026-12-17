import { describe, expect, it } from 'vitest';
import type { BlockValueOffer } from './blockType';
import {
  CONDITION_OPS, MAX_CONDITIONS, compareFieldData, conditionComplete, evaluateTree, isOptionGone, mapTreeConditions, parseConditionTree,
  pruneTree, shiftDay, testCondition, treeConditions, type ConditionTree, type ValueCondition,
} from './valueConditions';

const TODAY = '2026-12-14';
const date = (iso: string) => ({ kind: 'date' as const, iso });
const offer = (kind: BlockValueOffer['kind'], extra: Pick<BlockValueOffer, 'options'> = {}): BlockValueOffer =>
  ({ key: 'k', label: 'K', kind, sortable: true, ...extra });

describe('comparisons by kind', () => {
  it('offers per kind what the design names, "is empty" except for yes/no', () => {
    expect(CONDITION_OPS.date).toEqual(['lastDays', 'nextDays', 'before', 'after', 'empty']);
    expect(CONDITION_OPS.bool).toEqual(['is']);
    expect(CONDITION_OPS.choice).toEqual(['is', 'isNot', 'empty']);
  });

  it('counts "in the last / next N days" from today, both ends included', () => {
    const last = { key: 'k', op: 'lastDays' as const, arg: 30 };
    expect(testCondition(date('2026-11-14'), last, TODAY)).toBe(true);
    expect(testCondition(date('2026-11-13'), last, TODAY)).toBe(false);
    expect(testCondition(date(TODAY), last, TODAY)).toBe(true);
    expect(testCondition(date('2026-12-15'), last, TODAY)).toBe(false);
    const next = { key: 'k', op: 'nextDays' as const, arg: 7 };
    expect(testCondition(date('2026-12-21'), next, TODAY)).toBe(true);
    expect(testCondition(date('2026-12-22'), next, TODAY)).toBe(false);
    expect(testCondition(date('2026-12-13'), next, TODAY)).toBe(false);
  });

  it('reads a longer ISO string by its day, across a month end', () => {
    expect(testCondition(date('2026-12-14T23:00:00Z'), { key: 'k', op: 'after', arg: '2026-12-13' }, TODAY)).toBe(true);
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('lets "is empty" through only what has no value; every other comparison needs one', () => {
    expect(testCondition(null, { key: 'k', op: 'empty' }, TODAY)).toBe(true);
    expect(testCondition(date(TODAY), { key: 'k', op: 'empty' }, TODAY)).toBe(false);
    // "is not" too: an entry without the block is no "status other than done".
    expect(testCondition(null, { key: 'k', op: 'isNot', arg: 'done' }, TODAY)).toBe(false);
    expect(testCondition({ kind: 'choice', option: 'open' }, { key: 'k', op: 'isNot', arg: 'done' }, TODAY)).toBe(true);
  });

  it('compares yes/no, numbers, links and text', () => {
    expect(testCondition({ kind: 'bool', value: false }, { key: 'k', op: 'is', arg: false }, TODAY)).toBe(true);
    expect(testCondition({ kind: 'bool', value: true }, { key: 'k', op: 'is', arg: false }, TODAY)).toBe(false);
    expect(testCondition({ kind: 'number', value: 7 }, { key: 'k', op: 'gt', arg: 5 }, TODAY)).toBe(true);
    expect(testCondition({ kind: 'number', value: 5 }, { key: 'k', op: 'eq', arg: 5 }, TODAY)).toBe(true);
    const link = { kind: 'link' as const, id: 'a', targetKind: 'entry', label: 'A' };
    expect(testCondition(link, { key: 'k', op: 'linksTo', arg: { id: 'a', targetKind: 'entry', label: '' } }, TODAY)).toBe(true);
    expect(testCondition({ kind: 'text', text: 'Mondritual' }, { key: 'k', op: 'contains', arg: ' RITUAL ' }, TODAY)).toBe(true); // lang-ok
  });
});

describe('a condition without its value', () => {
  it('is incomplete — and so filters nothing — until its argument fits', () => {
    expect(conditionComplete({ key: 'k', op: 'is' }, offer('bool'))).toBe(false);
    expect(conditionComplete({ key: 'k', op: 'is', arg: true }, offer('bool'))).toBe(true);
    expect(conditionComplete({ key: 'k', op: 'lastDays', arg: -1 }, offer('date'))).toBe(false);
    expect(conditionComplete({ key: 'k', op: 'empty' }, offer('date'))).toBe(true);
    expect(conditionComplete({ key: 'k', op: 'contains', arg: '   ' }, offer('text'))).toBe(false);
  });

  it('counts an option that no longer exists as none', () => {
    const choice = offer('choice', { options: [{ id: 'a', label: 'A' }] });
    expect(conditionComplete({ key: 'k', op: 'is', arg: 'a' }, choice)).toBe(true);
    expect(conditionComplete({ key: 'k', op: 'is', arg: 'gone' }, choice)).toBe(false);
  });

  it('is not complete with a comparison of another kind', () => {
    expect(conditionComplete({ key: 'k', op: 'gt', arg: 3 }, offer('date'))).toBe(false);
  });
});

describe('stored form', () => {
  it('drops unknown comparisons and foreign keys, keeps a half-made condition', () => {
    expect(parseConditionTree({ mode: 'and', items: [
      { key: 'sigil.loaded', op: 'is' },
      { key: 'sigil.loaded', op: 'drop table' },
      { key: 'bad key!', op: 'is', arg: true },
      { key: 'field:x', op: 'linksTo', arg: { id: 'e1', targetKind: 'evil', label: 7 } },
      'nonsense',
    ] })).toEqual({ mode: 'and', items: [
      { key: 'sigil.loaded', op: 'is' },
      { key: 'field:x', op: 'linksTo', arg: { id: 'e1', targetKind: 'entry', label: '' } },
    ] });
  });

  it('reads groups one level deep, keeps an empty one, and reads nothing but the tree', () => {
    const loaded = { key: 'sigil.loaded', op: 'is', arg: true };
    expect(parseConditionTree({ mode: 'or', items: [
      { mode: 'or', items: [loaded, { mode: 'and', items: [loaded] }] },
      { mode: 'and', items: [] },
      loaded,
    ] })).toEqual({ mode: 'or', items: [
      { mode: 'or', items: [loaded] },
      { mode: 'and', items: [] },
      loaded,
    ] });
    // The list of conditions alone is not the stored form.
    expect(parseConditionTree([loaded])).toBeUndefined();
    expect(parseConditionTree({ mode: 'and', items: [] })).toBeUndefined();
    expect(parseConditionTree({ mode: 'xor', items: [loaded] })).toEqual({ mode: 'and', items: [loaded] });
  });

  it('caps conditions across the groups', () => {
    const many = Array.from({ length: MAX_CONDITIONS }, () => ({ key: 'n', op: 'empty' }));
    const tree = parseConditionTree({ mode: 'and', items: [{ mode: 'or', items: many }, { key: 'n', op: 'empty' }] });
    expect(treeConditions(tree)).toHaveLength(MAX_CONDITIONS);
  });
});

describe('combination', () => {
  const a: ValueCondition = { key: 'a', op: 'empty' };
  const b: ValueCondition = { key: 'b', op: 'empty' };
  const c: ValueCondition = { key: 'c', op: 'empty' };
  const holds = (keys: string[]) => (cond: ValueCondition) => keys.includes(cond.key);

  it('"all" needs every item, "one is enough" any', () => {
    expect(evaluateTree({ mode: 'and', items: [a, b] }, holds(['a']))).toBe(false);
    expect(evaluateTree({ mode: 'and', items: [a, b] }, holds(['a', 'b']))).toBe(true);
    expect(evaluateTree({ mode: 'or', items: [a, b] }, holds(['b']))).toBe(true);
    expect(evaluateTree({ mode: 'or', items: [a, b] }, holds([]))).toBe(false);
  });

  it('a group counts as one item with its own mode', () => {
    // (a or b) and c
    const tree: ConditionTree = { mode: 'and', items: [{ mode: 'or', items: [a, b] }, c] };
    expect(evaluateTree(tree, holds(['b', 'c']))).toBe(true);
    expect(evaluateTree(tree, holds(['a', 'b']))).toBe(false);
    // (a and b) or c
    const other: ConditionTree = { mode: 'or', items: [{ mode: 'and', items: [a, b] }, c] };
    expect(evaluateTree(other, holds(['a']))).toBe(false);
    expect(evaluateTree(other, holds(['a', 'b']))).toBe(true);
    expect(evaluateTree(other, holds(['c']))).toBe(true);
  });

  it('pruning drops what does not filter, and groups left empty', () => {
    const tree: ConditionTree = { mode: 'or', items: [{ mode: 'and', items: [a] }, { mode: 'and', items: [] }, b] };
    expect(pruneTree(tree, (cond) => cond.key !== 'a')).toEqual({ mode: 'or', items: [b] });
    expect(pruneTree(tree, () => false)).toBeUndefined();
    expect(mapTreeConditions(tree, (cond) => ({ ...cond, key: cond.key.toUpperCase() })).items[2]).toEqual({ key: 'B', op: 'empty' });
  });
});

describe('order', () => {
  it('orders dates by day, numbers by size, no before yes, choices by their name', () => {
    expect(compareFieldData(date('2026-01-02'), date('2026-01-10'))).toBeLessThan(0);
    expect(compareFieldData({ kind: 'number', value: 10 }, { kind: 'number', value: 9 })).toBeGreaterThan(0);
    expect(compareFieldData({ kind: 'bool', value: false }, { kind: 'bool', value: true })).toBeLessThan(0);
    const choice = offer('choice', { options: [{ id: 'z', label: 'aktiv' }, { id: 'a', label: 'ruht' }] });
    expect(compareFieldData({ kind: 'choice', option: 'z' }, { kind: 'choice', option: 'a' }, choice)).toBeLessThan(0);
  });
});

describe('an option no entry holds any more', () => {
  const open = { ...offer('choice', { options: [{ id: 'a', label: 'A' }] }), openOptions: true };
  const closed = offer('choice', { options: [{ id: 'a', label: 'A' }] });

  it('is gone only where the options are gathered from entries', () => {
    expect(isOptionGone(open, { key: 'k', op: 'is', arg: 'b' })).toBe(true);
    expect(isOptionGone(open, { key: 'k', op: 'is', arg: 'a' })).toBe(false);
    expect(isOptionGone(closed, { key: 'k', op: 'is', arg: 'b' })).toBe(false);
  });

  it('is not gone without an option or for a comparison that takes none', () => {
    expect(isOptionGone(open, { key: 'k', op: 'is' })).toBe(false);
    expect(isOptionGone(open, { key: 'k', op: 'is', arg: '' })).toBe(false);
    expect(isOptionGone(open, { key: 'k', op: 'empty' })).toBe(false);
  });
});
