import { describe, expect, it } from 'vitest';
import { gestureOf, isSelectClick, pruneSelection, selectAfterClick } from './listSelection';

const order = ['a', 'b', 'c', 'd', 'e'];

describe('selecting in a list', () => {
  it('toggles one item', () => {
    expect([...selectAfterClick(new Set(), 'b', 'toggle', null, order)]).toEqual(['b']);
    expect([...selectAfterClick(new Set(['b']), 'b', 'toggle', 'b', order)]).toEqual([]);
  });

  it('takes the range from the anchor, both ways, keeping what was selected', () => {
    expect([...selectAfterClick(new Set(['b']), 'd', 'range', 'b', order)].sort()).toEqual(['b', 'c', 'd']);
    expect([...selectAfterClick(new Set(['e']), 'b', 'range', 'd', order)].sort()).toEqual(['b', 'c', 'd', 'e']);
  });

  it('toggles alone when the anchor is not shown or missing', () => {
    expect([...selectAfterClick(new Set(), 'c', 'range', 'gone', order)]).toEqual(['c']);
    expect([...selectAfterClick(new Set(), 'c', 'range', null, order)]).toEqual(['c']);
  });

  it('reads the gesture off the keys', () => {
    expect(gestureOf({ shiftKey: true })).toBe('range');
    expect(gestureOf({ shiftKey: false })).toBe('toggle');
    expect(isSelectClick({ ctrlKey: false, metaKey: true, shiftKey: false })).toBe(true);
    expect(isSelectClick({ ctrlKey: false, metaKey: false, shiftKey: false })).toBe(false);
  });

  it('drops what no longer exists, and keeps the same set otherwise', () => {
    const selected = new Set(['a', 'b']);
    expect(pruneSelection(selected, new Set(order))).toBe(selected);
    expect([...pruneSelection(selected, new Set(['b']))]).toEqual(['b']);
  });
});
