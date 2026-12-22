import { Clock } from '../emeraldIconSet';
import { readBlockData, withBlockData } from './blockJson';
import type { BlockContext, BlockSettingDef } from './blockType';
import { readBlockSettings } from './toolkit';
import type { BlockInstance } from './types';

/**
 * The moment a block works something out for (the moon phase, the stand of
 * the planets) — a setting any type can offer (`MOMENT_SETTING`), with no
 * knowledge of any: the entry's creation (the start value), or a date and
 * time of the block's own, kept under `moment` in its data JSON as a local
 * `yyyy-MM-ddTHH:mm` (the value of a date-and-time input), read in the
 * system's time zone. The block's data travels with the entry — saved, copied
 * from a template, in backups — so the moment does too.
 */

export type MomentSource = 'created' | 'custom';

export const MOMENT_SETTING: BlockSettingDef = {
  key: 'moment',
  labelKey: 'blocks.moment.label',
  kind: 'select',
  icon: Clock,
  menu: true,
  options: [
    { value: 'created', labelKey: 'blocks.moment.created' },
    { value: 'custom', labelKey: 'blocks.moment.custom' },
  ],
  initial: 'created',
};

const LOCAL_MOMENT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Which moment the block's settings name. */
export function momentSource(block: BlockInstance): MomentSource {
  return readBlockSettings(block, [MOMENT_SETTING]).moment === 'custom' ? 'custom' : 'created';
}

/** The block's own moment as stored (`yyyy-MM-ddTHH:mm`), `null` if none or malformed. */
export function storedMoment(block: BlockInstance): string | null {
  const value = readBlockData(block).data.moment;
  return typeof value === 'string' && localMomentDate(value) ? value : null;
}

/** The block with its own moment set, or (`null`) cleared; the rest of its data stays. */
export function withStoredMoment(block: BlockInstance, value: string | null): BlockInstance {
  const { broken, data } = readBlockData(block);
  if (broken) return block;
  const next = { ...data };
  if (value && localMomentDate(value)) next.moment = value;
  else delete next.moment;
  return withBlockData(block, next, block.html);
}

/** A local `yyyy-MM-ddTHH:mm` as a date — `null` for anything else or an impossible date. */
export function localMomentDate(value: string): Date | null {
  const m = LOCAL_MOMENT_RE.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  // Years 0–99 set apart: the constructor would read them as 19xx — and a
  // year typed digit by digit passes through them.
  const date = new Date(2000, mo - 1, d, h, mi);
  date.setFullYear(y, mo - 1, d);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d && h < 24 && mi < 60 ? date : null;
}

/**
 * The moment the block stands for: its own, or its entry's creation —
 * `null` without one (the entry's moment in a template, an own moment not
 * yet filled in).
 */
export function blockMoment(block: BlockInstance, ctx: Pick<BlockContext, 'entryCreatedAt'>): Date | null {
  if (momentSource(block) === 'custom') {
    const own = storedMoment(block);
    return own ? localMomentDate(own) : null;
  }
  if (!ctx.entryCreatedAt) return null;
  const created = new Date(ctx.entryCreatedAt);
  return Number.isNaN(created.getTime()) ? null : created;
}
