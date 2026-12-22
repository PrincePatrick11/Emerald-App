import { Image, LayoutList } from '../emeraldIconSet';
import type { BlockAlign, BlockDisplayCaps, BlockReadView, BlockSize } from './blockType';

/*
 * The display offer the figures share (interface 16, `display.ts`). A file of
 * its own, free of the registry: the types declare it while the registry
 * loads them, and `display.ts` reads the registry.
 */

/** The read views of a figure that offers its picture alone: the whole block, or only its picture. */
export const FIGURE_VIEWS = { full: 'full', picture: 'picture' } as const;

const FIGURE_VIEW_OPTIONS: readonly BlockReadView[] = [
  { id: FIGURE_VIEWS.full, labelKey: 'blocks.display.viewFull', icon: LayoutList, fullWidth: true },
  { id: FIGURE_VIEWS.picture, labelKey: 'blocks.display.viewPicture', icon: Image },
];

/**
 * The offer of a block with a picture or a figure (sigil, bindrune, canvas,
 * altar, paint) — one rule for all of them: alignment and all four sizes,
 * applied while reading, with the type's start values; with `pictureView`
 * also the read view "the picture alone" beside the whole block (for a
 * figure that shows more than its picture). The view itself decides what
 * "the picture alone" leaves out (`FIGURE_VIEWS`). The whole block takes the
 * column's width, its picture beside its values; alignment and size act on
 * the picture alone.
 */
export function figureDisplay({ align, size, pictureView = false }: { align: BlockAlign; size: BlockSize; pictureView?: boolean }): BlockDisplayCaps {
  return {
    align: { initial: align },
    size: { initial: size },
    ...(pictureView ? { views: { options: FIGURE_VIEW_OPTIONS, initial: FIGURE_VIEWS.full } } : {}),
  };
}
