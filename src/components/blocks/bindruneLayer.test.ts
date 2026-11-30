import { describe, expect, it } from 'vitest';
import { ELDER_FUTHARK } from '../../lib/blocks/bindrune';
import { runeBox, runePath, runeShift } from './bindruneLayer';

const byId = (id: string) => ELDER_FUTHARK.find((r) => r.id === id)!;

/** The x values of a rune's points after its shift. */
function xs(id: string): number[] {
  const numbers = runePath(byId(id)).match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  return numbers.filter((_, i) => i % 2 === 0).map((x) => x + runeShift(byId(id)));
}

describe('bindrune layer', () => {
  it('has a shape for every rune of the elder futhark', () => {
    for (const rune of ELDER_FUTHARK) expect(runePath(rune), rune.id).not.toBe('');
  });

  it('puts the main stave of a one-stave rune in the middle', () => {
    for (const id of ['fehu', 'ansuz', 'berkano', 'perthro', 'laguz', 'tiwaz', 'isa']) {
      // The stave is the full-height line: x of its two ends after the shift.
      expect(xs(id), id).toContain(50);
    }
  });

  it('centres runes without a stave and those with two by their outline', () => {
    for (const id of ['gebo', 'ingwaz', 'kenaz', 'jera', 'sowilo', 'othala', 'uruz', 'hagalaz', 'ehwaz', 'mannaz', 'dagaz']) {
      const x = xs(id);
      expect((Math.min(...x) + Math.max(...x)) / 2, id).toBeCloseTo(50);
    }
  });

  it('keeps every rune inside its box', () => {
    for (const rune of ELDER_FUTHARK) {
      const x = xs(rune.id);
      expect(Math.min(...x), rune.id).toBeGreaterThanOrEqual(0);
      expect(Math.max(...x), rune.id).toBeLessThanOrEqual(100);
    }
  });

  it('lays the box over the artboard as high as it is, in its middle', () => {
    expect(runeBox(1200, 800)).toEqual({ x: 200, y: 0, scale: 8 });
  });
});
