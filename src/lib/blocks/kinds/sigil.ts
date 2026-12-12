import { CalendarClock, Sparkles, Wallpaper } from 'lucide-react';
import type { BlockActionDef, BlockExportCover, BlockExportPart, BlockTypeDef, ExportContext, ReadContext } from '../blockType';
import type { ListInfoPart } from '../listInfo';
import { drawingImage } from '../paint';
import { htmlPlainText } from '../plainText';
import {
  createSigilBlock, isSigilBroken, sigilDaysLeft, shownSigilPartList, shownSigilParts, sigilCharge, sigilEffect, sigilPartBlock, sigilPartId, sigilPartLabelKey,
  sigilTargetDate, sigilTextKey, withSigilPart, SIGIL_BLOCK_TYPE, SIGIL_READ_ORDER, SIGIL_SETTINGS, type SigilPartName,
} from '../sigil';
import { serializeSigilCharge } from '../sigilCharge';
import { extractInternalLinks } from '../../internalLinkHtml';
import { BACKGROUND_ACTION, backgroundFile, blockBackground, type RefReporter } from '../toolkit';
import type { BlockInstance } from '../types';
import { reportDrawing } from './paint';

/**
 * The sigil block (`lib/blocks/sigil.ts`) through its interfaces: the
 * target date in the info line (also while hidden), as a panel row and as a
 * value to sort and filter by; the charge's effect on the entry; search
 * without what the charge conceals, export with it covered in HTML and left
 * out elsewhere; its references. A copy needs nothing of its own: what the
 * charge locks and conceals is named by the block's own ID, so a copy's
 * charge acts on the copy's parts.
 */

const TARGET_DATE = { key: 'sigil.targetDate', labelKey: sigilTextKey('targetDate'), icon: CalendarClock } as const;

/** The type's marker in the raw content — the cheap pre-check of lists. */
const mayHold = (content: string) => content.includes(SIGIL_BLOCK_TYPE);

/** Of several sigils in an entry, a loaded one's date speaks first (`rank`), as in the info line. */
function rankedTargetDate(block: BlockInstance) {
  const target = sigilTargetDate(block);
  if (!target) return null;
  return { rank: target.loaded ? 0 : 1, value: target.iso ? { kind: 'date' as const, iso: target.iso } : null };
}

/**
 * What the search finds: the calculator's and the charge's readable text, of
 * the parts shown and not concealed today. Only its own charge conceals a
 * sigil's parts, so its own effect is enough here — view and export read the
 * same answer from the entry's folded effects.
 */
/** The parts whose markup is readable text; the drawing's is its pictures. */
const TEXT_PARTS: readonly SigilPartName[] = ['calc', 'charge'];

function sigilSearchText(block: BlockInstance, ctx: ReadContext): string {
  const concealed = ctx.revealAll ? undefined : sigilEffect(block, ctx.today).concealed;
  return shownSigilPartList(block)
    .filter((part) => TEXT_PARTS.includes(part) && !concealed?.has(sigilPartId(block.id, part)))
    .map((part) => htmlPlainText(sigilPartBlock(block, part).html))
    .filter(Boolean)
    .join(' ');
}

function sigilRefs(block: BlockInstance, report: RefReporter): void {
  // Switched off or concealed, a part still holds what it points at.
  reportDrawing(sigilPartBlock(block, 'drawing'), report);
  report.image(backgroundFile(blockBackground(block)), 'background');
  report.markup(sigilPartBlock(block, 'charge').html);
}

/** The sigil without its charging technique if that links to `target`; charged state, date and lock stay as they are. */
function sigilWithoutLink(block: BlockInstance, target: string): BlockInstance {
  const part = sigilPartBlock(block, 'charge');
  if (!extractInternalLinks(part.html).some((link) => link.id === target)) return block;
  const { broken: _broken, ...charge } = sigilCharge(block);
  return withSigilPart(block, 'charge', serializeSigilCharge(part, { ...charge, technique: null }));
}

/** A part's content as the export shows it, before concealing; empty if it holds nothing. */
function partExport(block: BlockInstance, part: SigilPartName): BlockExportPart[] {
  switch (part) {
    case 'calc': {
      // The calculator's stored markup is already its read version (intention, letters).
      const { html } = sigilPartBlock(block, part);
      return html ? [{ kind: 'html', html }] : [];
    }
    case 'drawing': {
      const drawing = drawingImage(sigilPartBlock(block, part));
      return drawing ? [{ kind: 'image', file: drawing, altKey: sigilPartLabelKey(part) }] : [];
    }
    case 'charge': {
      const charge = sigilCharge(block);
      return [
        { kind: 'row', labelKey: sigilTextKey('targetDate'), value: charge.revealDate ? { kind: 'date', iso: charge.revealDate } : null },
        { kind: 'row', labelKey: sigilTextKey('technique'), value: charge.technique ? { kind: 'html', html: charge.technique } : null },
        { kind: 'note', textKey: sigilTextKey(charge.loaded ? 'loaded' : 'notLoaded') },
      ];
    }
  }
}

/**
 * The HTML cover's words, as read mode's cover (`SigilConcealed`): "Loaded and
 * hidden", then the target date and the days left. The date line is the label
 * and the date — read mode's `targetDateValue` in all four languages, since a
 * phrase cannot format a date.
 */
function sigilCover(until: string | null, today: string): BlockExportCover {
  const days = until ? sigilDaysLeft(until, today) : 0;
  const details: BlockExportCover['details'] = until
    ? [
      { labelKey: sigilTextKey('targetDate'), value: { kind: 'date', iso: until } },
      ...(days > 0 ? [{ value: { kind: 'phrase' as const, key: sigilTextKey('daysLeft'), params: { count: days } } }] : []),
    ]
    : [];
  return { titleKey: sigilTextKey('concealedTitle'), details };
}

/**
 * The parts the block shows, as read mode shows them: in its order and
 * without part headings. What the entry's effects conceal today goes out as
 * one `concealed` part, as read mode lays one cover over the block, worded as
 * read mode's cover (`sigilCover`): missing in
 * PDF and Markdown; in HTML covered, and the reader may uncover it —
 * concealing a sigil is the user's own discipline, not a lock. A loaded charge
 * itself is never concealed (it must stay reachable to unload).
 */
function sigilExport(block: BlockInstance, ctx: ExportContext): BlockExportPart[] {
  const shown = shownSigilParts(block);
  const open: BlockExportPart[] = [];
  const covered: BlockExportPart[] = [];
  let until: string | null = null;
  for (const part of SIGIL_READ_ORDER) {
    if (!shown[part]) continue;
    const body = partExport(block, part);
    const id = sigilPartId(block.id, part);
    if (!ctx.concealed.has(id)) open.push(...body);
    else if (body.length) {
      covered.push(...body);
      // One charge, one date for all the parts it conceals.
      until = ctx.concealed.get(id) ?? null;
    }
  }
  return covered.length ? [{ kind: 'concealed', until, cover: sigilCover(until, ctx.today), parts: covered }, ...open] : open;
}

/**
 * "Background …" while editing, as long as the drawing shows and can be
 * painted on: a loaded sigil keeps its picture as it was charged.
 */
const SIGIL_ACTIONS: readonly BlockActionDef[] = [{
  id: BACKGROUND_ACTION,
  labelKey: sigilTextKey('background'),
  icon: Wallpaper,
  inRead: false,
  available: (block) => shownSigilParts(block).drawing && !sigilCharge(block).loaded,
}];

export const sigilBlockType: BlockTypeDef = {
  id: SIGIL_BLOCK_TYPE,
  origin: 'core',
  icon: Sparkles,
  labelKey: sigilTextKey('label'),
  descriptionKey: sigilTextKey('description'),
  group: 'sigil',
  dataVersion: 1,
  // One piece without headings, in the app and the export alike.
  defaultShowTitle: false,
  presets: [{
    id: 'sigil', labelKey: sigilTextKey('label'), descriptionKey: sigilTextKey('description'),
    icon: Sparkles, group: 'sigil', create: createSigilBlock,
  }],
  isBroken: isSigilBroken,
  listInfo: {
    mayContribute: mayHold,
    // A hidden sigil keeps showing its target date — the date matters most then.
    evenWhenHidden: true,
    parts: (block): ListInfoPart[] => {
      const ranked = rankedTargetDate(block);
      return ranked ? [{ ...TARGET_DATE, ...ranked }] : [];
    },
  },
  properties: {
    mayContribute: mayHold,
    rows: (block) => {
      const iso = sigilTargetDate(block)?.iso;
      return iso ? [{ ...TARGET_DATE, value: { kind: 'date', iso } }] : [];
    },
    overridable: { icon: true, cover: true },
  },
  values: {
    mayContribute: mayHold,
    read: (block) => {
      const ranked = rankedTargetDate(block);
      return ranked ? [{ key: TARGET_DATE.key, labelKey: TARGET_DATE.labelKey, ...ranked, filter: true, sort: true }] : [];
    },
  },
  entryEffect: {
    mayContribute: mayHold,
    read: (block, _blocks, ctx) => sigilEffect(block, ctx.today),
  },
  export: sigilExport,
  searchText: sigilSearchText,
  refs: sigilRefs,
  withoutLink: sigilWithoutLink,
  actions: SIGIL_ACTIONS,
  settings: SIGIL_SETTINGS,
};
