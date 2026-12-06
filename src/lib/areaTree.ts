import { areaLeaves, type AreaLeaf, type AreaNode, type AreaSplit } from './areaLayout';

/**
 * Changing the centre of the area tree (`lib/areaLayout.ts`) — the part
 * right of the left side area, a tree of areas with tabs. Pure functions over
 * nodes: each returns a new tree, or the very same one when nothing changes.
 *
 * Every split carries `sizes`, one share per child that adds up to 1; a
 * split never has fewer than two children (one left over takes its place),
 * and a child split never runs in its parent's direction (it merges into it).
 */

/** Where a new area goes beside an existing one. */
export type SplitSide = 'left' | 'right' | 'top' | 'bottom';

export const directionOf = (side: SplitSide): AreaSplit['direction'] => (side === 'left' || side === 'right' ? 'row' : 'column');
const before = (side: SplitSide) => side === 'left' || side === 'top';

/** `sizes` scaled to add up to 1; equal shares when unusable. */
export function normalizeSizes(sizes: readonly number[] | undefined, count: number): number[] {
  const usable = sizes && sizes.length === count && sizes.every((size) => Number.isFinite(size) && size > 0);
  if (!usable) return Array.from({ length: count }, () => 1 / count);
  const sum = sizes.reduce((total, size) => total + size, 0);
  return sizes.map((size) => size / sum);
}

/** The shares of split `node` — normalised, so a hand-built tree reads right too. */
export const sizesOf = (node: AreaSplit): number[] => normalizeSizes(node.sizes, node.children.length);

/** `nodes` with their shares, single children lifted and same-direction splits merged. */
function makeSplit(id: string, direction: AreaSplit['direction'], parts: { node: AreaNode; size: number }[]): AreaNode | null {
  const flat: { node: AreaNode; size: number }[] = [];
  for (const part of parts) {
    if (part.node.kind === 'split' && part.node.direction === direction) {
      const inner = sizesOf(part.node);
      part.node.children.forEach((child, index) => flat.push({ node: child, size: part.size * inner[index] }));
    } else {
      flat.push(part);
    }
  }
  if (!flat.length) return null;
  if (flat.length === 1) return flat[0].node;
  const sizes = normalizeSizes(flat.map((part) => part.size), flat.length);
  return { kind: 'split', id, direction, children: flat.map((part) => part.node), sizes };
}

/**
 * `root` with a new area `leaf` beside area `targetId` on `side`. Into the
 * parent split if that runs the same way — the target gives half its share —,
 * otherwise the target becomes a split of the two, half and half.
 * `splitId` names that split if one is needed.
 */
export function insertBeside(root: AreaNode, targetId: string, side: SplitSide, leaf: AreaLeaf, splitId: string): AreaNode {
  const direction = directionOf(side);
  const pair = (target: AreaNode): AreaNode => ({
    kind: 'split', id: splitId, direction, sizes: [0.5, 0.5],
    children: before(side) ? [leaf, target] : [target, leaf],
  });
  if (root.kind === 'area') return root.id === targetId ? pair(root) : root;

  const index = root.children.findIndex((child) => child.kind === 'area' && child.id === targetId);
  if (index >= 0 && root.direction === direction) {
    const sizes = sizesOf(root);
    const half = sizes[index] / 2;
    const at = before(side) ? index : index + 1;
    const children = [...root.children];
    children.splice(at, 0, leaf);
    const nextSizes = [...sizes];
    nextSizes[index] = half;
    nextSizes.splice(at, 0, half);
    return { ...root, children, sizes: nextSizes };
  }
  let changed = false;
  const children = root.children.map((child) => {
    const next = insertBeside(child, targetId, side, leaf, splitId);
    if (next !== child) changed = true;
    return next;
  });
  if (!changed) return root;
  // A pair that runs the parent's way merges into it.
  return makeSplit(root.id, root.direction, children.map((node, i) => ({ node, size: sizesOf(root)[i] }))) ?? root;
}

/**
 * `root` without area `id`; its share goes to its neighbours in proportion.
 * `null` if nothing is left.
 */
export function removeLeaf(root: AreaNode, id: string): AreaNode | null {
  if (root.kind === 'area') return root.id === id ? null : root;
  const sizes = sizesOf(root);
  let changed = false;
  const parts: { node: AreaNode; size: number }[] = [];
  root.children.forEach((child, index) => {
    const next = removeLeaf(child, id);
    if (next !== child) changed = true;
    if (next) parts.push({ node: next, size: sizes[index] });
  });
  if (!changed) return root;
  return makeSplit(root.id, root.direction, parts);
}

/** `root` with split `splitId`'s shares set to `sizes`. */
export function withSizes(root: AreaNode, splitId: string, sizes: readonly number[]): AreaNode {
  if (root.kind === 'area') return root;
  if (root.id === splitId) {
    if (sizes.length !== root.children.length) return root;
    const next = normalizeSizes(sizes, sizes.length);
    const current = sizesOf(root);
    return next.every((size, i) => Math.abs(size - current[i]) < 1e-6) ? root : { ...root, sizes: next };
  }
  let changed = false;
  const children = root.children.map((child) => {
    const next = withSizes(child, splitId, sizes);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...root, children } : root;
}

/** `root` with leaf `id` changed by `patch`. */
export function withLeaf(root: AreaNode, id: string, patch: (leaf: AreaLeaf) => AreaLeaf): AreaNode {
  if (root.kind === 'area') {
    if (root.id !== id) return root;
    const next = patch(root);
    return next;
  }
  let changed = false;
  const children = root.children.map((child) => {
    const next = withLeaf(child, id, patch);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...root, children } : root;
}

/** The areas whose top edge is the tree's top edge — those that border the title bar. */
export function topEdgeLeaves(node: AreaNode): AreaLeaf[] {
  if (node.kind === 'area') return [node];
  return node.direction === 'row' ? node.children.flatMap(topEdgeLeaves) : topEdgeLeaves(node.children[0]);
}

/** The narrowest width `node` can be drawn at, with each leaf at least `leafMin(leaf)` and `gap` between siblings. */
export function minWidthOf(node: AreaNode, leafMin: (leaf: AreaLeaf) => number, gap: number): number {
  if (node.kind === 'area') return leafMin(node);
  const widths = node.children.map((child) => minWidthOf(child, leafMin, gap));
  return node.direction === 'row'
    ? widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1)
    : Math.max(...widths);
}

/**
 * Which areas fold away so that `root` fits into `available` pixels: the
 * other areas one after the other, from the last (right, bottom) to the
 * first; `keep` never. Each fold lets the rest share the room. Returns the
 * ids folded, in folding order.
 */
export function areasToFold(root: AreaNode, keep: string, available: number, leafMin: (leaf: AreaLeaf) => number, gap: number): string[] {
  const folded: string[] = [];
  let tree: AreaNode | null = root;
  const candidates = areaLeaves(root).filter((leaf) => leaf.id !== keep).reverse();
  for (const leaf of candidates) {
    if (!tree || minWidthOf(tree, leafMin, gap) <= available) break;
    tree = removeLeaf(tree, leaf.id);
    folded.push(leaf.id);
  }
  return folded;
}

/** `root` without the areas `ids` — the tree as drawn while they are folded away. */
export function withoutLeaves(root: AreaNode, ids: readonly string[]): AreaNode | null {
  let tree: AreaNode | null = root;
  for (const id of ids) {
    if (!tree) return null;
    tree = removeLeaf(tree, id);
  }
  return tree;
}
