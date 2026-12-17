import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anchoredStyle, horizontalPlacement, pointPlacement, verticalPlacement } from './menuPlacement';

/** A control's box at `left`/`top`, `width` × `height`. */
function box(left: number, top: number, width = 100, height = 30): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

beforeEach(() => vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 800 }));
afterEach(() => vi.unstubAllGlobals());

describe('verticalPlacement', () => {
  it('opens below with the gap where the menu fits', () => {
    expect(verticalPlacement(box(10, 100), 240)).toEqual({ style: { top: 134 }, upwards: false, room: 670 });
  });

  it('opens above where it does not fit below and there is more room above', () => {
    expect(verticalPlacement(box(10, 650), 240)).toEqual({ style: { bottom: 154 }, upwards: true, room: 650 });
  });

  it('takes the side with more room where the menu fits neither', () => {
    // A 600px menu: 388 above beats 358 below; then 288 above loses to 458 below.
    expect(verticalPlacement(box(10, 400), 600, 12).upwards).toBe(true);
    expect(verticalPlacement(box(10, 300), 600, 12).upwards).toBe(false);
  });

  it('counts the reserve on both sides', () => {
    // 800 − 580 − 12 = 208 below, 550 − 12 = 538 above.
    expect(verticalPlacement(box(10, 550), 240, 12)).toMatchObject({ upwards: true, room: 538 });
    expect(verticalPlacement(box(10, 550), 200, 12)).toMatchObject({ upwards: false, room: 208 });
  });
});

describe('horizontalPlacement', () => {
  it('lines up with the anchor without any edge', () => {
    expect(horizontalPlacement(box(1250, 0))).toEqual({ left: 1250 });
    expect(horizontalPlacement(box(1000, 0), { align: 'right' })).toEqual({ right: 180 });
  });

  it('shifts a menu of known width back inside the window', () => {
    expect(horizontalPlacement(box(1200, 0), { width: 256, edge: 12 })).toEqual({ left: 1012 });
    expect(horizontalPlacement(box(2, 0), { width: 256, edge: 12 })).toEqual({ left: 12 });
    expect(horizontalPlacement(box(2, 0, 20), { align: 'right', width: 256, edge: 12 })).toEqual({ right: 1012 });
  });

  it('keeps only the near edge while the width is not measured yet', () => {
    expect(horizontalPlacement(box(1270, 0), { width: 0, edge: 12 })).toEqual({ left: 1270 });
    expect(horizontalPlacement(box(2, 0), { width: 0, edge: 12 })).toEqual({ left: 12 });
  });

  it('flips to the anchor\'s right edge where the menu would run out', () => {
    expect(horizontalPlacement(box(900, 0), { width: 264, edge: 8, overflow: 'flip' })).toEqual({ left: 900 });
    expect(horizontalPlacement(box(1100, 0), { width: 264, edge: 8, overflow: 'flip' })).toEqual({ left: 936 });
    expect(horizontalPlacement(box(100, 0), { width: 1264, edge: 8, overflow: 'flip' })).toEqual({ left: 8 });
  });
});

describe('anchoredStyle', () => {
  it('is fixed on the overlay level', () => {
    expect(anchoredStyle(box(10, 100), { needed: 160 }).style).toEqual({ position: 'fixed', zIndex: 9999, top: 134, left: 10 });
  });
});

describe('pointPlacement', () => {
  it('starts at the point, flips back where it would hit the far edge, and stays inside', () => {
    expect(pointPlacement(100, 170, 800)).toBe(100);
    expect(pointPlacement(790, 170, 800)).toBe(620);
    expect(pointPlacement(100, 900, 800)).toBe(8);
    expect(pointPlacement(2, 50, 800)).toBe(8);
  });
});
