import { Wallpaper } from '../../emeraldIconSet';
import type { BlockActionDef, BlockExportPart, BlockTypeDef } from '../blockType';
import {
  BINDRUNE_BLOCK_TYPE, bindruneDrawing, bindruneSigns, createBindruneBlock,
  isBindruneBroken, parseBindrune, runeNameKey, shownRunes,
} from '../bindrune';
import { figureDisplay } from '../figureDisplay';
import { drawingImage } from '../paint';
import { htmlPlainText } from '../plainText';
import { RuneIcon } from '../../runeIcon';
import { BACKGROUND_ACTION, backgroundFile, blockBackground, blockTypeTextKey, type RefReporter } from '../toolkit';
import type { BlockInstance } from '../types';
import { reportDrawing } from './paint';

/**
 * The bindrune block (`lib/blocks/bindrune.ts`) through its interfaces: the
 * shown runes' signs in one line in the info line, the chosen runes' names
 * for the search, and the export as the picture with the shown runes' names
 * below it. Its references are the drawing's pictures and the background's.
 * It conceals nothing.
 */

const LABEL_KEY = blockTypeTextKey(BINDRUNE_BLOCK_TYPE, 'label');
const DESCRIPTION_KEY = blockTypeTextKey(BINDRUNE_BLOCK_TYPE, 'description');

/** The type's marker in the raw content — the cheap pre-check of lists. */
const mayHold = (content: string) => content.includes(BINDRUNE_BLOCK_TYPE);

/**
 * The chosen runes' usual names, hidden ones too — they are still part of
 * the block — and the readable line in the language it was last written in.
 */
function bindruneSearchText(block: BlockInstance): string {
  const line = htmlPlainText(block.html);
  // Each name once: those the line already holds are not repeated.
  const names = parseBindrune(block).runes.map((r) => r.name).filter((name) => !line.includes(name)).join(' ');
  return [line, names].filter(Boolean).join(' ');
}

function bindruneRefs(block: BlockInstance, report: RefReporter): void {
  reportDrawing(bindruneDrawing(block), report);
  report.image(backgroundFile(blockBackground(block)), 'background');
}

/** The picture, then the shown runes as a list — sign and name. */
function bindruneExport(block: BlockInstance): BlockExportPart[] {
  const parts: BlockExportPart[] = [];
  const picture = drawingImage(bindruneDrawing(block));
  // Without a background the runes are dark on transparent: the HTML file gives them a light ground to be seen on its dark view.
  if (picture) parts.push({ kind: 'image', file: picture, altKey: LABEL_KEY, paper: !blockBackground(block) });
  const runes = shownRunes(block);
  if (runes.length) parts.push({ kind: 'list', items: runes.map((r) => ({ kind: 'phrase', symbol: r.sign, key: runeNameKey(r) })) });
  return parts;
}

/** "Background …" while editing. */
const BINDRUNE_ACTIONS: readonly BlockActionDef[] = [{
  id: BACKGROUND_ACTION,
  labelKey: blockTypeTextKey(BINDRUNE_BLOCK_TYPE, 'background'),
  icon: Wallpaper,
  inRead: false,
  available: () => true,
}];

export const bindruneBlockType: BlockTypeDef = {
  id: BINDRUNE_BLOCK_TYPE,
  origin: 'core',
  icon: RuneIcon,
  labelKey: LABEL_KEY,
  descriptionKey: DESCRIPTION_KEY,
  group: 'runes',
  dataVersion: 1,
  presets: [{
    id: 'bindrune', labelKey: LABEL_KEY, descriptionKey: DESCRIPTION_KEY,
    icon: RuneIcon, group: 'runes', create: createBindruneBlock,
  }],
  isBroken: isBindruneBroken,
  listInfo: {
    mayContribute: mayHold,
    // No icon: the signs say what they are, the short form shows them alone.
    parts: (block) => {
      const signs = bindruneSigns(block);
      return signs ? [{ key: 'bindrune.signs', labelKey: LABEL_KEY, rank: 0, value: { kind: 'text', text: signs } }] : [];
    },
  },
  export: bindruneExport,
  searchText: bindruneSearchText,
  refs: bindruneRefs,
  actions: BINDRUNE_ACTIONS,
  // "The picture alone": the drawing without the runes' names.
  display: figureDisplay({ align: 'left', size: 'large', pictureView: true }),
};
