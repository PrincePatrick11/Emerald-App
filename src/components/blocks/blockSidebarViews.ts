import type { ComponentType } from 'react';
import type { BlockAttrName, BlockInstance } from '../../lib/blocks/types';
import { FIELDS_BLOCK_TYPE } from '../../lib/blocks/fields';
import { ALTAR_BLOCK_TYPE, CANVAS_BLOCK_TYPE } from '../../lib/blocks/canvas';
import { MOON_BLOCK_TYPE } from '../../lib/blocks/moon';
import FieldsSidebarEdit from './FieldsSidebarEdit';
import CanvasSidebarEdit from './CanvasSidebarEdit';
import MomentSidebarEdit from './MomentSidebarEdit';

/**
 * Settings that a block type brings along beyond its `settings`, shown
 * in the block's settings field as its `extra` (the name "sidebar" is from
 * when they stood in the properties window). Lookup goes via the
 * resolved type (`resolveBlockType`): a block with too new a data format
 * gets an edit view here just as little as in the stack.
 *
 * The text block registers nothing: title and visibility apply to every
 * block and are in the header and the settings field. The field block brings its
 * settings along (labels, options, display rules), the canvas block the
 * parts it offers, the moon phase — which shows only in the properties —
 * its own moment.
 */
export interface BlockSidebarEditProps {
  block: BlockInstance;
  /** Set an instance attribute; goes through the stack, Cancel rolls it back. Shown only while editing. */
  setAttr: (name: BlockAttrName, value: string | null) => void;
  /** Replace the whole block (attributes and inner HTML), for types whose fallback travels along. */
  update: (next: BlockInstance) => void;
}

interface BlockSidebarViews {
  Edit?: ComponentType<BlockSidebarEditProps>;
}

export const BLOCK_SIDEBAR_VIEWS: ReadonlyMap<string, BlockSidebarViews> = new Map<string, BlockSidebarViews>([
  [FIELDS_BLOCK_TYPE, { Edit: FieldsSidebarEdit }],
  [CANVAS_BLOCK_TYPE, { Edit: CanvasSidebarEdit }],
  [ALTAR_BLOCK_TYPE, { Edit: CanvasSidebarEdit }],
  [MOON_BLOCK_TYPE, { Edit: MomentSidebarEdit }],
]);
