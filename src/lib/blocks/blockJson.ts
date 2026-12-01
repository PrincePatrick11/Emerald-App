import { BLOCK_ATTR, type BlockInstance } from './types';
import { isRecord } from '../helpers';

/**
 * Reading a block's JSON attributes (`data-block-data`, `data-block-config`)
 * as objects and writing its data JSON — part of the toolkit every type
 * reads its data through. A leaf module: the types' own modules import one
 * another (`sigil.ts` imports `paint.ts`), so none of them can hold it.
 */

/** A JSON attribute of a block as an object. Unreadable input sets `broken` — such a block is never overwritten. */
export function readBlockJson(raw: string | undefined): { broken: boolean; value: Record<string, unknown> } {
  if (raw === undefined) return { broken: false, value: {} };
  try {
    const value: unknown = JSON.parse(raw);
    return isRecord(value) ? { broken: false, value } : { broken: true, value: {} };
  } catch {
    return { broken: true, value: {} };
  }
}

/** The data JSON of a block (`readBlockJson`). */
export function readBlockData(block: BlockInstance): { broken: boolean; data: Record<string, unknown> } {
  const { broken, value } = readBlockJson(block.attrs[BLOCK_ATTR.data]);
  return { broken, data: value };
}

/** Is the block's data JSON unreadable? Then the block is (`BlockTypeDef.isBroken`). */
export function isBlockDataBroken(block: BlockInstance): boolean {
  return readBlockData(block).broken;
}

/**
 * A JSON value with every string `id` maps replaced — walked through arrays
 * and objects, the keys left alone; only a string that IS a known ID changes,
 * so text that merely contains one stays. `changed` false: the same value.
 */
export function remapIdsDeep(value: unknown, id: (id: string) => string | undefined): { value: unknown; changed: boolean } {
  if (typeof value === 'string') {
    const next = id(value);
    return next === undefined || next === value ? { value, changed: false } : { value: next, changed: true };
  }
  if (Array.isArray(value)) {
    let changed = false;
    const out = value.map((v) => {
      const r = remapIdsDeep(v, id);
      changed ||= r.changed;
      return r.value;
    });
    return { value: changed ? out : value, changed };
  }
  if (typeof value === 'object' && value !== null) {
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const r = remapIdsDeep(v, id);
      changed ||= r.changed;
      out[k] = r.value;
    }
    return { value: changed ? out : value, changed };
  }
  return { value, changed: false };
}

/** The block with this data JSON and inner HTML. */
export function withBlockData(block: BlockInstance, data: Record<string, unknown>, html: string): BlockInstance {
  return { ...block, html, attrs: { ...block.attrs, [BLOCK_ATTR.data]: JSON.stringify(data) } };
}
