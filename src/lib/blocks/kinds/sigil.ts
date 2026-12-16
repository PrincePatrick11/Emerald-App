import { CalendarClock, Sparkles, Wallpaper } from 'lucide-react';
import type { BlockActionDef, BlockExportPart, BlockFieldValue, BlockTypeDef, BlockValueOffer, ExportContext, ReadContext } from '../blockType';
import { figureDisplay } from '../figureDisplay';
import type { ListInfoPart } from '../listInfo';
import { drawingImage } from '../paint';
import { htmlPlainText } from '../plainText';
import {
  createSigilBlock, isSigilBroken, shownSigilPartList, shownSigilParts, sigilCharge, sigilEffect, sigilPartBlock, sigilPartId, sigilPartLabelKey,
  sigilTargetDate, sigilTextKey, withSigilPart, SIGIL_BLOCK_TYPE, SIGIL_SETTINGS, type SigilPartName,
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

const LOADED = { key: 'sigil.loaded', labelKey: sigilTextKey('loaded') } as const;

/** What views filter and sort by: the target date, and whether the sigil is loaded. */
const SIGIL_OFFERS: readonly BlockValueOffer[] = [
  { ...LOADED, kind: 'bool', sortable: true },
  { key: TARGET_DATE.key, labelKey: TARGET_DATE.labelKey, kind: 'date', sortable: true },
];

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

const headingPart = (part: SigilPartName): BlockExportPart => ({ kind: 'heading', labelKey: sigilPartLabelKey(part) });

/**
 * The parts the block shows, as read mode shows them: each under its
 * heading, in the stored order. What the charge conceals today goes out as a
 * `concealed` part: missing in PDF and Markdown; in HTML there, covered under
 * its heading as read mode covers it, and the reader may uncover it —
 * concealing a sigil is the user's own discipline, not a lock. A loaded
 * charge itself is never concealed (it must stay reachable to unload).
 */
function sigilExport(block: BlockInstance, ctx: ExportContext): BlockExportPart[] {
  const parts: BlockExportPart[] = [];
  for (const part of shownSigilPartList(block)) {
    const body = partExport(block, part);
    if (!body.length) continue;
    const id = sigilPartId(block.id, part);
    if (ctx.concealed.has(id)) {
      parts.push({ kind: 'concealed', labelKey: sigilPartLabelKey(part), until: ctx.concealed.get(id) ?? null, parts: body });
    } else {
      parts.push(headingPart(part), ...body);
    }
  }
  return parts;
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
    offers: SIGIL_OFFERS,
    mayContribute: mayHold,
    // A switched-off charge gives neither: the sigil then has no charge to speak of.
    read: (block): BlockFieldValue[] => {
      const target = sigilTargetDate(block);
      if (!target) return [];
      // Of two sigils the loaded one speaks, as in the info line (`rankedTargetDate`).
      const rank = target.loaded ? 0 : 1;
      return [
        { key: LOADED.key, rank, value: { kind: 'bool', value: target.loaded } },
        { key: TARGET_DATE.key, rank, value: target.iso ? { kind: 'date', iso: target.iso } : null },
      ];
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
  // "The picture alone": the drawing without calculator and charge.
  display: figureDisplay({ align: 'left', size: 'large', pictureView: true }),
};
