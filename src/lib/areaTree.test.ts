import { describe, expect, it } from 'vitest';
import { areaLeaves, drawnTabAreaCount, type AreaLeaf, type AreaNode } from './areaLayout';
import {
  areasToFold, insertBeside, minWidthOf, removeLeaf, sizesOf, topEdgeLeaves, withSizes, withoutLeaves,
} from './areaTree';

const leaf = (id: string): AreaLeaf => ({ kind: 'area', id, content: 'tabs' });
const ids = (node: AreaNode | null) => (node ? areaLeaves(node).map((l) => l.id) : []);

describe('insertBeside', () => {
  it('turns a lone area into a pair, half and half', () => {
    const tree = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    expect(tree).toEqual({ kind: 'split', id: 's', direction: 'row', sizes: [0.5, 0.5], children: [leaf('a'), leaf('b')] });
  });

  it('puts the new area first on the left and on top', () => {
    expect(ids(insertBeside(leaf('a'), 'a', 'left', leaf('b'), 's'))).toEqual(['b', 'a']);
    const column = insertBeside(leaf('a'), 'a', 'top', leaf('b'), 's');
    expect(column.kind === 'split' && column.direction).toBe('column');
    expect(ids(column)).toEqual(['b', 'a']);
  });

  it('joins a split that runs the same way, the target giving half its share', () => {
    const row = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    const three = insertBeside(row, 'b', 'right', leaf('c'), 't');
    expect(ids(three)).toEqual(['a', 'b', 'c']);
    expect(three.kind === 'split' && sizesOf(three)).toEqual([0.5, 0.25, 0.25]);
  });

  it('nests a split across the parent', () => {
    const row = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    const tree = insertBeside(row, 'b', 'bottom', leaf('c'), 't');
    expect(tree.kind === 'split' && tree.direction).toBe('row');
    const right = tree.kind === 'split' ? tree.children[1] : null;
    expect(right?.kind === 'split' && right.direction).toBe('column');
    expect(ids(tree)).toEqual(['a', 'b', 'c']);
  });

  it('leaves the tree alone for an unknown target', () => {
    const row = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    expect(insertBeside(row, 'x', 'right', leaf('c'), 't')).toBe(row);
  });
});

describe('removeLeaf', () => {
  it('lifts the single child left over', () => {
    const row = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    expect(removeLeaf(row, 'b')).toEqual(leaf('a'));
  });

  it('gives the share to the others in proportion', () => {
    const three = insertBeside(insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's'), 'b', 'right', leaf('c'), 't');
    const two = removeLeaf(three, 'a');
    expect(two?.kind === 'split' && sizesOf(two)).toEqual([0.5, 0.5]);
  });

  it('merges a split into a parent of the same direction once its middle level is gone', () => {
    // a | (b / (c | d)) — removing b leaves c | d inside the row: a | c | d.
    let tree = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    tree = insertBeside(tree, 'b', 'bottom', leaf('c'), 't');
    tree = insertBeside(tree, 'c', 'right', leaf('d'), 'u');
    const next = removeLeaf(tree, 'b');
    expect(next?.kind === 'split' && next.direction).toBe('row');
    expect(next?.kind === 'split' && next.children.every((child) => child.kind === 'area')).toBe(true);
    expect(ids(next)).toEqual(['a', 'c', 'd']);
    expect(next?.kind === 'split' && sizesOf(next).reduce((sum, size) => sum + size, 0)).toBeCloseTo(1);
  });

  it('returns the same tree when the area is not in it', () => {
    const row = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    expect(removeLeaf(row, 'x')).toBe(row);
  });
});

describe('withSizes', () => {
  it('sets normalised shares', () => {
    const row = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    const next = withSizes(row, 's', [3, 1]);
    expect(next.kind === 'split' && next.sizes).toEqual([0.75, 0.25]);
  });

  it('ignores a wrong count and an unchanged value', () => {
    const row = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    expect(withSizes(row, 's', [1, 1, 1])).toBe(row);
    expect(withSizes(row, 's', [1, 1])).toBe(row);
  });
});

describe('topEdgeLeaves', () => {
  it('takes every area of a row and the first of a column', () => {
    let tree = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    tree = insertBeside(tree, 'b', 'bottom', leaf('c'), 't');
    tree = insertBeside(tree, 'a', 'top', leaf('d'), 'u');
    expect(topEdgeLeaves(tree).map((l) => l.id)).toEqual(['d', 'b']);
  });
});

describe('folding', () => {
  const min = () => 300;

  it('needs the sum across a row and the widest down a column', () => {
    let tree = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    expect(minWidthOf(tree, min, 10)).toBe(610);
    tree = insertBeside(tree, 'b', 'bottom', leaf('c'), 't');
    expect(minWidthOf(tree, min, 10)).toBe(610);
  });

  it('folds the others from the last on, never the kept one', () => {
    const tree = insertBeside(insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's'), 'b', 'right', leaf('c'), 't');
    expect(areasToFold(tree, 'a', 1000, min, 0)).toEqual([]);
    expect(areasToFold(tree, 'a', 700, min, 0)).toEqual(['c']);
    expect(areasToFold(tree, 'c', 400, min, 0)).toEqual(['b', 'a']);
    expect(areasToFold(tree, 'a', 100, min, 0)).toEqual(['c', 'b']);
  });

  it('draws the tree without the folded areas', () => {
    const tree = insertBeside(leaf('a'), 'a', 'right', leaf('b'), 's');
    expect(withoutLeaves(tree, ['b'])).toEqual(leaf('a'));
  });
});

describe('drawnTabAreaCount', () => {
  const row: AreaNode = { kind: 'split', id: 's', direction: 'row', sizes: [0.5, 0.5], children: [leaf('a'), leaf('b')] };

  it('counts the areas with tabs on screen, not those folded away', () => {
    expect(drawnTabAreaCount(row, [], null)).toBe(2);
    expect(drawnTabAreaCount(row, ['b'], null)).toBe(1);
  });

  it('counts a folded area that floats', () => {
    expect(drawnTabAreaCount(row, ['b'], 'b')).toBe(2);
  });
});
