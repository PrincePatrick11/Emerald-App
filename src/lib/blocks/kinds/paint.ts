import { Brush } from '../../emeraldIconSet';
import type { BlockTypeDef } from '../blockType';
import { isBlockDataBroken } from '../blockJson';
import { figureDisplay } from '../figureDisplay';
import { createPaintBlock, drawingImage, PAINT_BLOCK_TYPE, parseDrawing } from '../paint';
import { blockTypeTextKey, type RefReporter } from '../toolkit';
import type { BlockInstance } from '../types';

/**
 * A drawing's pictures: the rendered one and each layer's. Neither is a
 * picture of its own ("Images" lists neither, and a drawing keeps them when a
 * picture is deleted) — shared with the sigil's drawing part.
 */
export function reportDrawing(block: BlockInstance, report: RefReporter): void {
  const { render, doc } = parseDrawing(block);
  report.image(render, 'render');
  for (const layer of doc?.layers ?? []) report.image(layer.image, 'layer');
}

/** The paint block: a drawing of its own. No text; keeps its pictures. */
export const paintBlockType: BlockTypeDef = {
  id: PAINT_BLOCK_TYPE,
  origin: 'core',
  icon: Brush,
  labelKey: blockTypeTextKey(PAINT_BLOCK_TYPE, 'label'),
  descriptionKey: blockTypeTextKey(PAINT_BLOCK_TYPE, 'description'),
  group: 'media',
  dataVersion: 1,
  presets: [{ id: 'paint', labelKey: blockTypeTextKey(PAINT_BLOCK_TYPE, 'label'), descriptionKey: blockTypeTextKey(PAINT_BLOCK_TYPE, 'description'), icon: Brush, group: 'media', create: createPaintBlock }],
  isBroken: isBlockDataBroken,
  // The rendered picture, named after the block.
  export: (block) => {
    const file = drawingImage(block);
    return file ? [{ kind: 'image', file }] : [];
  },
  refs: reportDrawing,
  // Read mode shows nothing but its picture: no second view.
  display: figureDisplay({ align: 'center', size: 'wide' }),
};
