import { parseBlocks } from './blockHtml';
import { blockInterfaces, blockCountsLinks, resolveBlockType } from './blockTypes';
import { RefReporter, type BlockRef } from './toolkit';
import type { BlockInstance } from './types';
import type { LinkTargetKind } from '../../types';

/**
 * What a block points at. Its links go to the link directory (`links`,
 * `lib/linkDirectory.ts`) that "Linked from", "include linked entries" and
 * the export's link lists read; its pictures, icons and tags to `block_refs`,
 * which "Images", the image cleanup and the tags a block gives its entry
 * read. Both are rewritten whenever the block is saved (`blockStore.ts`). Each
 * type reports its own (`BlockTypeDef.refs`), the tags from its properties
 * (`properties.tags`); this file only asks, and knows no block type or field
 * kind. The categories a block's settings name are reported too, for the
 * import, but kept nowhere (`STORED_REF_KINDS`).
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
  return ref.kind === 'link' && ref.role === 'content';
}

/** Does the block link to this entry or task (`isLinkRef`)? */
export function blockLinksTo(block: BlockInstance, id: string): boolean {
  return blockRefs(block).some((ref) => isLinkRef(ref) && ref.target === id);
}

/** A link of a block: the target and whether it is an entry or a task. */
export interface BlockLink {
  id: string;
  targetKind: LinkTargetKind;
}

/**
 * The links a block contributes to its entry's links — what the link
 * directory (`links`) holds for it: those it shows (`isLinkRef`), and none at
 * all where the block does not count them (`blockCountsLinks`: a block this
 * version cannot read does, a hidden one only where its type says so). Each
 * target once.
 */
export function blockLinksOf(block: BlockInstance): BlockLink[] {
  if (!blockCountsLinks(block)) return [];
  const seen = new Set<string>();
  const out: BlockLink[] = [];
  for (const ref of blockRefs(block)) {
    if (!isLinkRef(ref)) continue;
    const targetKind = ref.targetKind ?? 'entry';
    const key = `${targetKind}:${ref.target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: ref.target, targetKind });
  }
  return out;
}

/**
 * The entries and tasks a content links to, in order — what "Linked entries"
 * lists, and the same set the link directory holds for the entry
 * (`blockLinksOf` over its blocks).
 */
export function linkedIdsOf(content: string): Set<string> {
  const ids = new Set<string>();
  for (const block of parseBlocks(content)) {
    for (const link of blockLinksOf(block)) ids.add(link.id);
  }
  return ids;
}
