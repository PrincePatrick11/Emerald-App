import type { CanvasBackground } from '../editors/canvas';
import { luminance } from '../../themes/customTheme';

/**
 * The inks of the drawings that lie on a background of their block's — the
 * sigil's drawing and the bindrune: their palette, and the ink that stands
 * out on the background (the brush's start, the bindrune's runes).
 */

const LIGHT_INK = '#f8fafc';
/** The dark ink — also what stands out on the paper of an export. */
export const DARK_INK = '#111827';
/** The palette of these drawings. */
export const INK_PALETTE = [LIGHT_INK, '#00e699', '#f59e0b', '#ef4444', '#60a5fa', '#a78bfa', DARK_INK];
/** Above this luminance the light ink would vanish on the background. */
const LIGHT_LUMINANCE = 0.4;

/**
 * Is the background light, so that the light ink would vanish on it? Judged
 * by its fill (a gradient by its colours' mean) with the tint laid over it
 * at its strength; a picture alone says nothing, the light ink stays.
 */
function isLight(background: CanvasBackground | null): boolean {
  if (!background) return false;
  const { fill, tint } = background;
  const colors = fill.kind === 'color' ? [fill.color] : fill.kind === 'none' ? [] : fill.colors;
  // Without a fill the tint lies on the picture or the page: only a strong one counts.
  if (!colors.length) return !!tint && tint.opacity >= 0.5 && luminance(tint.color) > LIGHT_LUMINANCE;
  const fillLight = colors.reduce((sum, c) => sum + luminance(c), 0) / colors.length;
  const shown = tint ? fillLight * (1 - tint.opacity) + luminance(tint.color) * tint.opacity : fillLight;
  return shown > LIGHT_LUMINANCE;
}

/** The ink that stands out on the background: dark on a light one, light otherwise. */
export function inkFor(background: CanvasBackground | null): string {
  return isLight(background) ? DARK_INK : LIGHT_INK;
}
