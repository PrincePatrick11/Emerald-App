import { parseBlocks } from './blockHtml';
import { blockInterfaces, blockCountsLinks, resolveBlockType } from './blockTypes';
import { RefReporter, type BlockRef } from './toolkit';
import type { BlockInstance } from './types';

/**
 * What a block points at — the one list (`block_refs`) that "Linked
 * entries", "include linked entries" in the export, "Images", the image
 * cleanup and the tags a block gives its entry all read. Rewritten whenever
 * the block is saved (`blockStore.ts`). Each type reports its own
 * (`BlockTypeDef.refs`), the tags from its properties (`properties.tags`);
 * this file only asks, and knows no block type or field kind. The categories
 * a block's settings name are reported too, for the import, but not kept in
 * `block_refs` (`STORED_REF_KINDS`).
 *
 * Pure: the database path and `scripts/check-blocks.mjs` run it under Node.
 */

export type { BlockRef, BlockRefRole } from './toolkit';

export function blockRefs(block: BlockInstance): BlockRef[] {
  const report = new RefReporter();
  const def = blockInterfaces(block);
  def.refs?.(block, report);
  for (const tag of def.properties?.tags?.(block) ?? []) report.tag(tag);
  return report.refs;
}

/** The tags the blocks of a content give their entry — the same the save writes to `block_refs`. */
export function blockTagsOf(blocks: readonly BlockInstance[]): string[] {
  const tags = new Set<string>();
  for (const block of blocks) {
    // Only types that give tags: the rest would report every link and picture for nothing.
    if (!resolveBlockType(block)?.properties?.tags) continue;
    for (const ref of blockRefs(block)) if (ref.kind === 'tag') tags.add(ref.target);
  }
  return [...tags];
}

/** The categories the blocks of a content name in their settings (a link field's filter), each once. */
export function blockCategoriesOf(blocks: readonly BlockInstance[]): string[] {
  const ids = new Set<string>();
  for (const block of blocks) {
    for (const ref of blockRefs(block)) if (ref.kind === 'category') ids.add(ref.target);
  }
  return [...ids];
}

/** Is the reference a link the block shows (a chip, a link field) — not a prefill or a picture? */
export function isLinkRef(ref: BlockRef): boolean {
  return ref.kind === 'entry' && ref.role === 'content';
}

/** Does the block link to this entry or task (`isLinkRef`)? */
export function blockLinksTo(block: BlockInstance, id: string): boolean {
  return blockRefs(block).some((ref) => isLinkRef(ref) && ref.target === id);
}

/**
 * The entries and tasks a content links to, in order — what "Linked entries"
 * lists, and the same set for the export's lists and "include linked entries":
 * links a block shows (`isLinkRef`), of every block that counts them
 * (`blockCountsLinks`: a block this version cannot read too, a hidden one only
 * where its type says so). Its references stay in `block_refs` regardless.
 */
export function linkedIdsOf(content: string): Set<string> {
  const ids = new Set<string>();
  for (const block of parseBlocks(content)) {
    if (!blockCountsLinks(block)) continue;
    for (const ref of blockRefs(block)) if (isLinkRef(ref)) ids.add(ref.target);
  }
  return ids;
}

/**
 * The block without a picture where it shows it as one of its own — its
 * type's `withoutImage`; a type without one (a drawing) keeps it, as does a
 * block this version cannot read (`blockReadState` newer or broken), which is
 * saved unchanged.
 */
export function blockWithoutImage(block: BlockInstance, file: string): BlockInstance {
  return blockInterfaces(block).withoutImage?.(block, file) ?? block;
}
