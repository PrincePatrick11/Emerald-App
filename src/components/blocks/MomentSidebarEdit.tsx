import { momentSource } from '../../lib/blocks/moment';
import BlockMomentRow from './BlockMomentRow';
import type { BlockSidebarEditProps } from './blockSidebarViews';

/**
 * The own moment of a block that shows only in the properties (the moon
 * phase): its date-and-time field below the block's row in the block list,
 * where the stack would otherwise have shown it. Nothing while the block
 * follows its entry's creation.
 */
export default function MomentSidebarEdit({ block, update }: BlockSidebarEditProps) {
  if (momentSource(block) !== 'custom') return null;
  return (
    <div className="block-fields block-fields--edit">
      <BlockMomentRow block={block} isEditing onBlockChange={update} />
    </div>
  );
}
