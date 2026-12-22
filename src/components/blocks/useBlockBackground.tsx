import { useMemo } from 'react';
import { parseCanvasBackground, type CanvasBackground } from '../editors/canvas';
import { blockBackground } from '../../lib/blocks/toolkit';
import type { BlockInstance } from '../../lib/blocks/types';

/**
 * The background under a block's drawing (`blockBackground`, the sigil and
 * the bindrune), parsed for the view. It is the canvas editor's background
 * (`CanvasBackground`) and is chosen with the canvas editor's own button and
 * panel in the drawing's bar (`DrawingBlock`'s `onBackgroundChange`); the
 * view writes a change with `withBlockBackground` into its latest block.
 */
export function useBlockBackground(block: BlockInstance): CanvasBackground | null {
  const raw = blockBackground(block);
  const key = JSON.stringify(raw);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the stored value
  return useMemo(() => parseCanvasBackground(raw), [key]);
}
