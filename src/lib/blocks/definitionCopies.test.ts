import { describe, expect, it } from 'vitest';
import { changedValueUses, instantiateDefinition, withCopyValueUses, type BlockDefinition } from './definitions';
import { elementUses, fieldFallbackText, FIELDS_BLOCK_TYPE, parseFields, type ElementDef } from './fields';

const text = fieldFallbackText((key) => key);
const field = (id: string, kind: string, values: boolean): ElementDef =>
  ({ id, kind, label: id, uses: { info: true, panel: false, values } }) as ElementDef;
const definition = (elements: ElementDef[]): BlockDefinition => ({
  id: 'def-1', name: 'Status', icon: '🧩', elements, display: { readHideEmpty: true, readOnly: false },
  sort_order: 0, created_at: '', updated_at: '', deleted_at: null,
});
const valuesOf = (block: Parameters<typeof parseFields>[0]) =>
  Object.fromEntries(parseFields(block).elements.map((e) => [e.id, elementUses(e).values]));

describe('"Filter and sort" into the copies of a custom block', () => {
  const before = [field('st', 'select', false), field('lvl', 'number', true), field('note', 'shorttext', false)];

  it('names only the fields a save switched, not new ones', () => {
    const after = [field('st', 'select', true), field('lvl', 'number', true), field('note', 'shorttext', false), field('new', 'date', true)];
    expect([...changedValueUses(before, after)]).toEqual([['st', true]]);
    expect(changedValueUses(before, before).size).toBe(0);
    expect([...changedValueUses(before, [field('lvl', 'number', false)])]).toEqual([['lvl', false]]);
  });

  it('switches only that use in a copy of the definition, values and other uses kept', () => {
    const copy = instantiateDefinition(definition(before), text);
    const next = withCopyValueUses(copy, 'def-1', new Map([['st', true], ['lvl', false]]), text);
    expect(next).not.toBeNull();
    expect(valuesOf(next!)).toEqual({ st: true, lvl: false, note: false });
    expect(parseFields(next!).elements.every((e) => elementUses(e).info)).toBe(true);
    expect(next!.id).toBe(copy.id);
    expect(parseFields(next!).definition).toBe('def-1');
  });

  it('leaves a copy that already says so, a copy of another definition and other blocks alone', () => {
    const copy = instantiateDefinition(definition(before), text);
    expect(withCopyValueUses(copy, 'def-1', new Map([['lvl', true]]), text)).toBeNull();
    expect(withCopyValueUses(copy, 'def-2', new Map([['st', true]]), text)).toBeNull();
    expect(withCopyValueUses({ id: 'x', type: 'core.text', html: '<p>x</p>', attrs: {} }, 'def-1', new Map([['st', true]]), text)).toBeNull();
    expect(copy.type).toBe(FIELDS_BLOCK_TYPE);
  });
});
