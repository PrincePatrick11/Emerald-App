import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TAB_COLORS, MAX_TAB_COLORS, defaultTabColorName, isDefaultTabColors, nextTabColor, normalizeTabColors, tabColorShade,
} from './tabColors';
import { TAG_COLORS } from '../store/tagStore';

/** TAG_COLORS' grey, left out of the tab colours: it would read as "no colour". */
const GREY = '#78716c';

describe('tab colours', () => {
  it('start as the tag colours without the grey, in their order', () => {
    expect(DEFAULT_TAB_COLORS.map((def) => def.color)).toEqual(TAG_COLORS.filter((c) => c !== GREY));
  });

  it('read anything but a list as the built-in one', () => {
    expect(normalizeTabColors(undefined)).toEqual(DEFAULT_TAB_COLORS);
    expect(normalizeTabColors({ green: '#00e699' })).toEqual(DEFAULT_TAB_COLORS);
    expect(normalizeTabColors([])).toEqual(DEFAULT_TAB_COLORS);
    expect(normalizeTabColors([{ id: 'x', color: 'red' }])).toEqual(DEFAULT_TAB_COLORS);
  });

  it('drop broken and repeated entries, and stop at the maximum', () => {
    expect(normalizeTabColors([
      { id: 'a', color: '#AABBCC' },
      { id: 'a', color: '#000000' },
      { id: '', color: '#000000' },
      { id: 'b', color: 'red' },
      { id: 'accent', color: '#00ff00' },
      'c',
    ])).toEqual([{ id: 'a', color: '#aabbcc' }]);
    const many = Array.from({ length: MAX_TAB_COLORS + 5 }, (_, i) => ({ id: `c${i}`, color: '#123456' }));
    expect(normalizeTabColors(many)).toHaveLength(MAX_TAB_COLORS);
  });

  it('know a built-in colour by its name only while it is unchanged', () => {
    expect(defaultTabColorName({ id: 'green', color: '#00E699' })).toBe('green');
    expect(defaultTabColorName({ id: 'green', color: '#ff0000' })).toBeNull();
    expect(isDefaultTabColors(DEFAULT_TAB_COLORS)).toBe(true);
    expect(isDefaultTabColors(DEFAULT_TAB_COLORS.slice(1))).toBe(false);
  });

  it('are drawn a step darker on a light frame only', () => {
    expect(tabColorShade('#3b82f6', 'dark')).toBe('#3b82f6');
    expect(tabColorShade('#ffffff', 'light')).toBe('#cccccc');
    expect(tabColorShade('#000000', 'light')).toBe('#000000');
  });

  it('offer a built-in colour the list lacks for a new one', () => {
    expect(nextTabColor(DEFAULT_TAB_COLORS.slice(2))).toBe('#00e699');
    expect(nextTabColor(DEFAULT_TAB_COLORS)).toMatch(/^#[0-9a-f]{6}$/);
  });
});
