import { describe, expect, it } from 'vitest';
import { gridStep, stepRow } from './menuKeys';

describe('gridStep', () => {
  // Two rows of six: 0–5 and 6–11, as in the tab menu's colours.
  it('moves along a row and wraps inside it', () => {
    expect(gridStep(0, 'ArrowRight', 12, 6)).toBe(1);
    expect(gridStep(5, 'ArrowRight', 12, 6)).toBe(0);
    expect(gridStep(6, 'ArrowLeft', 12, 6)).toBe(11);
    expect(gridStep(7, 'ArrowLeft', 12, 6)).toBe(6);
  });

  it('moves between rows and leaves the block at its edges', () => {
    expect(gridStep(2, 'ArrowDown', 12, 6)).toBe(8);
    expect(gridStep(8, 'ArrowUp', 12, 6)).toBe(2);
    expect(gridStep(3, 'ArrowUp', 12, 6)).toBeNull();
    expect(gridStep(9, 'ArrowDown', 12, 6)).toBeNull();
  });

  it('lands on the last item of a shorter last row, and ignores other keys', () => {
    expect(gridStep(5, 'ArrowDown', 9, 6)).toBe(8);
    expect(gridStep(7, 'ArrowRight', 9, 6)).toBe(8);
    expect(gridStep(8, 'ArrowRight', 9, 6)).toBe(6);
    expect(gridStep(0, 'Enter', 12, 6)).toBeNull();
  });
});

describe('stepRow', () => {
  it('moves one row and wraps round at either end', () => {
    expect(stepRow('ArrowDown', 0, 3)).toBe(1);
    expect(stepRow('ArrowDown', 2, 3)).toBe(0);
    expect(stepRow('ArrowUp', 0, 3)).toBe(2);
    expect(stepRow('ArrowUp', 2, 3)).toBe(1);
  });

  it('leaves other keys and an empty list alone', () => {
    expect(stepRow('Enter', 1, 3)).toBeNull();
    expect(stepRow('ArrowDown', 0, 0)).toBeNull();
  });
});
