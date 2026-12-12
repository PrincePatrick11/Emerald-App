import { differenceInCalendarDays, parseISO } from 'date-fns';
import { decodeHtmlAttr } from '../internalLinkHtml';
import { generateId } from '../helpers';
import { neutralizeSectionTags, taggedSlots } from './blockHtml';
import { readBlockData, withBlockData } from './blockJson';
import type { BlockEntryEffect, BlockSettingDef } from './blockType';
import { parseSigilCalc } from './sigilCalc';
import { chargeConceals, parseSigilCharge, type SigilCharge } from './sigilCharge';
import { blockTypeTextKey, readBlockSettings } from './toolkit';
import { BLOCK_ATTR, type BlockInstance, type BlockTypeId } from './types';

/**
 * The sigil block (`core.sigil`): calculator, drawing and charge as the
 * parts of one block, each switched on or off in the block's settings
 * (`SIGIL_SETTINGS`, interface 14).
 *
 * - Calculator: intention, letter bank, implemented letters (`sigilCalc.ts`).
 * - Drawing: the paint document of `lib/blocks/paint.ts`, on the block's
 *   background (`blockBackground` in the toolkit).
 * - Charge: loaded, target date, charging technique and what "loaded" locks
 *   (`sigilCharge.ts`).
 *
 * Where things are: each part keeps its data JSON under its name in the
 * block's data JSON, and its markup (the calculator's readable version, the
 * drawing's pictures, the technique's chip) in a slot of the inner HTML,
 * `<div data-sigil-part="…">`. Each part is read and written as a block of its
 * own (`sigilPartBlock`, `withSigilPart`) under the ID `<block ID>:<part>` —
 * the ID the effect locks and conceals. A part switched off keeps what it
 * holds.
 *
 * A loaded charge acts on the entry through the block's effect (interface 6,
 * `sigilEffect`): it locks calculator and drawing of its own block, and
 * conceals them until the target date (or, without one, until unloaded); with
 * the lock "whole entry" the entry cannot be edited.
 *
 * Pure and DOM-free like the rest of `lib/blocks`.
 */

export const SIGIL_BLOCK_TYPE = 'core.sigil' satisfies BlockTypeId;

export const SIGIL_PARTS = ['calc', 'drawing', 'charge'] as const;
export type SigilPartName = (typeof SIGIL_PARTS)[number];

/** Whole days from `today` to the target date `until` (both `yyyy-MM-dd`) — the cover's "N days left", in the app and the export. */
export function sigilDaysLeft(until: string, today: string): number {
  return differenceInCalendarDays(parseISO(until), parseISO(today));
}

/** The order read mode shows the parts in — the picture first — and the export follows (`SigilBlock`, `sigilExport`). */
export const SIGIL_READ_ORDER: readonly SigilPartName[] = ['drawing', 'calc', 'charge'];

/** The parts a loaded charge locks and conceals. */
const TOOL_PARTS = ['calc', 'drawing'] as const satisfies readonly SigilPartName[];

/** The type's own texts (`blocks.types.sigil.*`). */
export const sigilTextKey = (key: string) => blockTypeTextKey(SIGIL_BLOCK_TYPE, key);

/** A part's name — its switch in the settings, the drawing's alt text in the export. */
export const sigilPartLabelKey = (part: SigilPartName) => sigilTextKey(`parts.${part}`);

/** The parts as the block's settings: one switch each, all on to start with. */
export const SIGIL_SETTINGS: readonly BlockSettingDef[] = SIGIL_PARTS.map((part) => ({
  key: part,
  labelKey: sigilPartLabelKey(part),
  kind: 'toggle',
  initial: true,
}));

/** The ID under which a part is locked and concealed. */
export function sigilPartId(blockId: string, part: SigilPartName): string {
  return `${blockId}:${part}`;
}

export function createSigilBlock(): BlockInstance {
  return { id: generateId(), type: SIGIL_BLOCK_TYPE, html: '', attrs: {} };
}

/* ---------------- The block's model ---------------- */

interface SigilModel {
  /** The data JSON is unreadable. */
  broken: boolean;
  data: Record<string, unknown>;
  slots: Partial<Record<SigilPartName, string>>;
  /** Read on first use: lists ask for it for every entry. */
  charge?: SigilCharge;
}

// Read with `taggedSlots`: the opening tag with bounded attribute sections, its
// end by `indexOf`. A slot never holds a `</div>` — escaped text, `<img>` tags
// and a link chip.
const SLOT_OPEN_RE = /<div\b[^<>]{0,256}?\bdata-sigil-part="([^"]{1,32})"[^<>]{0,256}>/i;

function isPartName(name: string): name is SigilPartName {
  return (SIGIL_PARTS as readonly string[]).includes(name);
}

/** Each part's slot. */
function readSlots(html: string): SigilModel['slots'] {
  const slots: SigilModel['slots'] = {};
  for (const [name, inner] of taggedSlots(html, SLOT_OPEN_RE, '</div>')) {
    const part = decodeHtmlAttr(name);
    if (isPartName(part) && inner.trim()) slots[part] = inner;
  }
  return slots;
}

const modelCache = new WeakMap<BlockInstance, SigilModel>();

function parseSigil(block: BlockInstance): SigilModel {
  let model = modelCache.get(block);
  if (!model) {
    const { broken, data } = readBlockData(block);
    model = { broken, data, slots: readSlots(block.html) };
    modelCache.set(block, model);
  }
  return model;
}

/** One part as a block of its own: its data JSON and its slot's markup. */
export function sigilPartBlock(block: BlockInstance, part: SigilPartName): BlockInstance {
  const { data, slots } = parseSigil(block);
  const value = data[part];
  return {
    id: sigilPartId(block.id, part),
    type: `sigil.${part}`,
    html: slots[part] ?? '',
    attrs: value !== undefined ? { [BLOCK_ATTR.data]: JSON.stringify(value) } : {},
  };
}

/** The block with one part written back; without data JSON the part's value goes (an emptied drawing). */
export function withSigilPart(block: BlockInstance, part: SigilPartName, next: BlockInstance): BlockInstance {
  const { data, slots } = parseSigil(block);
  const raw = next.attrs[BLOCK_ATTR.data];
  const nextData = { ...data };
  if (raw !== undefined) nextData[part] = JSON.parse(raw) as unknown;
  else delete nextData[part];
  const nextSlots = { ...slots, [part]: next.html };
  const html = SIGIL_PARTS
    .filter((p) => nextSlots[p])
    // Defused like editor HTML: a `<section` in a slot must not nest the block format.
    .map((p) => `<div data-sigil-part="${p}">${neutralizeSectionTags(nextSlots[p]!)}</div>`)
    .join('');
  return withBlockData(block, nextData, html);
}

/** The block's charge, read once per block — shared, so never changed in place. */
export function sigilCharge(block: BlockInstance): Readonly<SigilCharge> {
  const model = parseSigil(block);
  model.charge ??= parseSigilCharge(sigilPartBlock(block, 'charge'));
  return model.charge;
}

/**
 * Is the block's stored data unreadable — its own, or that of its calculator
 * or charge? Then the app cannot read it (`BlockTypeDef.isBroken`): no
 * interface is asked, it is shown as a notice and saved as it is.
 */
export function isSigilBroken(block: BlockInstance): boolean {
  return parseSigil(block).broken
    || parseSigilCalc(sigilPartBlock(block, 'calc')).broken
    || sigilCharge(block).broken;
}

/* ---------------- Which parts show ---------------- */

/**
 * Which parts the block shows: those switched on — and the charge while it is
 * loaded, whatever its switch says, so a loaded sigil can always be unloaded
 * and its effect never hangs on a part one cannot see.
 */
export function shownSigilParts(block: BlockInstance): Record<SigilPartName, boolean> {
  const settings = readBlockSettings(block, SIGIL_SETTINGS);
  return {
    calc: settings.calc === true,
    drawing: settings.drawing === true,
    charge: settings.charge === true || sigilCharge(block).loaded,
  };
}

/** The shown parts, in stored order (`SIGIL_PARTS`). */
export function shownSigilPartList(block: BlockInstance): SigilPartName[] {
  const shown = shownSigilParts(block);
  return SIGIL_PARTS.filter((part) => shown[part]);
}

/**
 * The target date for the info line, the panel and sorting — `null` while the
 * charge does not show; `iso: null` for a charge without a date.
 */
export function sigilTargetDate(block: BlockInstance): { iso: string | null; loaded: boolean } | null {
  if (!shownSigilParts(block).charge) return null;
  const { revealDate, loaded } = sigilCharge(block);
  return { iso: revealDate, loaded };
}

/* ---------------- Effect on the entry (6) ---------------- */

/**
 * What the block's charge does to the entry: while loaded it locks the
 * block's calculator and drawing (and, with the lock "whole entry", the
 * entry), and until the target date it conceals them. Asked only of a
 * readable block (`isSigilBroken`).
 */
export function sigilEffect(block: BlockInstance, today: string): BlockEntryEffect {
  const charge = sigilCharge(block);
  if (!charge.loaded) return {};
  const tools = TOOL_PARTS.map((part) => sigilPartId(block.id, part));
  return {
    lockEntry: charge.lock === 'entry',
    lockReasonKey: sigilTextKey('locksEntry'),
    locked: tools,
    concealed: chargeConceals(charge, today) ? new Map(tools.map((id) => [id, charge.revealDate])) : undefined,
  };
}
