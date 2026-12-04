import { describe, expect, it } from 'vitest';
import { TAB_COLORS, TAB_COLOR_SHADES } from './tabColors';
import { TAG_COLORS } from '../store/tagStore';

/** TAG_COLORS' grey, left out of the tab colours: it would read as "no colour". */
const GREY = '#78716c';

describe('tab colours', () => {
  it('are the tag colours without the grey, in their order', () => {
    expect(TAB_COLORS.map((name) => TAB_COLOR_SHADES.dark[name])).toEqual(TAG_COLORS.filter((c) => c !== GREY));
  });
});
