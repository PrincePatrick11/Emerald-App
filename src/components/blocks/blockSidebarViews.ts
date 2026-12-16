import type { ComponentType } from 'react';
import type { BlockAttrName, BlockInstance } from '../../lib/blocks/types';
import { FIELDS_BLOCK_TYPE } from '../../lib/blocks/fields';
import { ALTAR_BLOCK_TYPE, CANVAS_BLOCK_TYPE } from '../../lib/blocks/canvas';
import { MOON_BLOCK_TYPE } from '../../lib/blocks/moon';
import FieldsSidebarEdit from './FieldsSidebarEdit';
import CanvasSidebarEdit from './CanvasSidebarEdit';
import MomentSidebarEdit from './MomentSidebarEdit';

/**
 * Settings that a block type brings into the properties window: one
 * read and one edit variant, like the properties panels. The
 * block management shows them below the row of a selected block whose
 * type is listed here. Lookup goes via the
 * resolved type (`resolveBlockType`): a block with too new a data format
 * gets an edit view here just as little as in the stack.
 *
 * The text block registers nothing: title and visibility apply to every
 * block and are in the management list. The field block brings its
 * settings along (labels, options, display rules), the canvas block the
 * parts it offers, the moon phase — which shows only in the properties —
 * its own moment.
 *
 * Import rule: `BlockSidebarArea` and `BlockStack` (a block kept out of the
 * text shows its edit view there) import this file; it must not pull in
 * anything that loads TipTap, since the sidebar is loaded eagerly.
 */
interface BlockSidebarReadProps {
  block: BlockInstance;
}

export interface BlockSidebarEditProps extends BlockSidebarReadProps {
  /**
   * Set an instance attribute; goes through the stack, Cancel rolls it
   * back. Only the edit variant gets write access: a change
   * in read mode would end up in no autosave and be swallowed by the next
   * cancel baseline.
   */
  setAttr: (name: BlockAttrName, value: string | null) => void;
  /** Replace the whole block (attributes and inner HTML), for types whose fallback travels along. */
  update: (next: BlockInstance) => void;
}

interface BlockSidebarViews {
  Read?: ComponentType<BlockSidebarReadProps>;
  Edit?: ComponentType<BlockSidebarEditProps>;
}

export const BLOCK_SIDEBAR_VIEWS: ReadonlyMap<string, BlockSidebarViews> = new Map<string, BlockSidebarViews>([
  [FIELDS_BLOCK_TYPE, { Edit: FieldsSidebarEdit }],
  [CANVAS_BLOCK_TYPE, { Edit: CanvasSidebarEdit }],
  [ALTAR_BLOCK_TYPE, { Edit: CanvasSidebarEdit }],
  [MOON_BLOCK_TYPE, { Edit: MomentSidebarEdit }],
]);
