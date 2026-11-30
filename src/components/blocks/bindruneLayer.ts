import { SYMBOLS_BY_ID } from '../editors/canvas/symbols/packs';
import type { Rune } from '../../lib/blocks/bindrune';

/**
 * The runes of a bindrune as a layer: each rune's shape from the symbol
 * library's rune pack (centre lines in a box of 100 × 100), moved so that
 * all of them share one stave in the middle of the box, and scaled onto the
 * drawing's artboard. The same geometry is drawn as SVG under the editor and
 * into the stored picture (`drawBindrune`).
 */

/**
 * The x of a rune's main stave in its box — for the runes that have one.
 * Runes without a stave (Gebo, Ingwaz …) and those with two (Uruz, Hagalaz,
 * Ehwaz, Mannaz, Dagaz) are centred by their outline instead.
 */
const STAVE_X: Readonly<Record<string, number>> = {
  fehu: 38, thurisaz: 36, ansuz: 38, raidho: 34, wunjo: 36, naudiz: 50, isa: 50,
  eihwaz: 50, perthro: 30, algiz: 50, tiwaz: 50, berkano: 34, laguz: 38,
};

/** The middle of the box, where the shared stave stands. */
const STAVE = 50;

/** The rune's path data in its 100 × 100 box, as the symbol library has it. */
export function runePath(rune: Rune): string {
  return SYMBOLS_BY_ID.get(`runes.${rune.id}`)?.d ?? '';
}

/** The x of every point of a path made of `M`/`L` commands and their numbers (what the rune pack holds). */
function pathXs(d: string): number[] {
  const numbers = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  return numbers.filter((_, i) => i % 2 === 0);
}

/** How far the rune moves to the right to stand on the shared stave, or to be centred. */
export function runeShift(rune: Rune): number {
  const stave = STAVE_X[rune.id];
  if (stave !== undefined) return STAVE - stave;
  const xs = pathXs(runePath(rune));
  if (!xs.length) return 0;
  return STAVE - (Math.min(...xs) + Math.max(...xs)) / 2;
}

/** Where the 100 × 100 box lies on an artboard: as high as the artboard, in its middle. */
export function runeBox(width: number, height: number): { x: number; y: number; scale: number } {
  const scale = height / 100;
  return { x: (width - 100 * scale) / 2, y: 0, scale };
}

const pathCache = new Map<string, Path2D>();
function path2d(d: string): Path2D {
  let p = pathCache.get(d);
  if (!p) {
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
}

/**
 * The runes drawn onto a canvas of the artboard's size, in `color`, at the
 * opacity in percent shared by all of them. The runes are drawn whole first
 * and laid on at that opacity as one, so the shared stave and every other
 * place where two runes meet is no darker than the rest — as the SVG layer's
 * group opacity shows it.
 */
export function drawBindrune(
  ctx: CanvasRenderingContext2D, width: number, height: number,
  runes: readonly Rune[], opacity: number, weight: number, color: string,
): void {
  if (!runes.length) return;
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const lctx = layer.getContext('2d');
  if (!lctx) return;
  const box = runeBox(width, height);
  lctx.strokeStyle = color;
  lctx.lineCap = 'round';
  lctx.lineJoin = 'round';
  for (const rune of runes) {
    const d = runePath(rune);
    if (!d) continue;
    lctx.save();
    lctx.translate(box.x + runeShift(rune) * box.scale, box.y);
    lctx.scale(box.scale, box.scale);
    lctx.lineWidth = weight;
    lctx.stroke(path2d(d));
    lctx.restore();
  }
  ctx.save();
  ctx.globalAlpha = opacity / 100;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}
