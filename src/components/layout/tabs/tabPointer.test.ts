import { describe, expect, it } from 'vitest';
import { clampDrag, opensMenu, pillClickAction, reorderIndex, shiftOf, type Slot } from './tabPointer';

describe('a click on a pill', () => {
  // The bug: only the title reacted — the pill's padding and the gap before the
  // close button swallowed the click. The whole pill selects now.
  it('selects anywhere but on the close button', () => {
    expect(pillClickAction(0, false, false)).toBe('select');
    expect(pillClickAction(0, true, false)).toBe('close');
  });

  it('closes with the middle button, and leaves the right one alone', () => {
    expect(pillClickAction(1, false, false)).toBe('close');
    expect(pillClickAction(1, true, false)).toBe('close');
    expect(pillClickAction(2, false, false)).toBe('none');
  });

  it('does not close a pinned tab with the middle button', () => {
    expect(pillClickAction(1, false, true)).toBe('none');
    expect(pillClickAction(0, false, true)).toBe('select');
  });
});

describe("the keys that open a tab's menu", () => {
  it('are the context-menu key and Shift+F10', () => {
    expect(opensMenu('ContextMenu', false)).toBe(true);
    expect(opensMenu('F10', true)).toBe(true);
    expect(opensMenu('F10', false)).toBe(false);
    expect(opensMenu('Enter', true)).toBe(false);
  });
});

describe('dragging a pill', () => {
  // Three pills of 100px with 2px gaps.
  const slots: Slot[] = [{ left: 0, width: 100 }, { left: 102, width: 100 }, { left: 204, width: 100 }];

  it('passes a neighbour once its edge crosses the neighbour’s centre', () => {
    expect(reorderIndex(slots, 0, 51)).toBe(0);
    expect(reorderIndex(slots, 0, 53)).toBe(1);
    expect(reorderIndex(slots, 0, 160)).toBe(2);
    expect(reorderIndex(slots, 2, -53)).toBe(1);
    expect(reorderIndex(slots, 2, -500)).toBe(0);
    expect(reorderIndex(slots, 1, 0)).toBe(1);
  });

  it('moves the others aside by its width plus the gap', () => {
    expect(shiftOf(slots, 1, 0, 2)).toBe(-102);
    expect(shiftOf(slots, 2, 0, 1)).toBe(0);
    expect(shiftOf(slots, 0, 2, 0)).toBe(102);
    expect(shiftOf(slots, 2, 2, 0)).toBe(0);
  });

  it('stays within the row', () => {
    expect(clampDrag(slots, 0, -40)).toBe(0);
    expect(clampDrag(slots, 0, 400)).toBe(204);
    expect(clampDrag(slots, 1, -400)).toBe(-102);
  });
});
