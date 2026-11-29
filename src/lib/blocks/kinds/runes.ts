import type { BlockExportPart, BlockExportValue, BlockTypeDef } from '../blockType';
import { htmlPlainText } from '../plainText';
import { RuneIcon } from '../../runeIcon';
import {
  createRunesBlock, isRunesBroken, parseRunes, runeMeaningKey, runeNameKey, runeSigns, RUNES_BLOCK_TYPE, RUNES_SETTINGS,
  shownRuneParts, type Rune, type RuneAlphabet, type ShownRuneParts,
} from '../runes';
import { blockTypeTextKey } from '../toolkit';
import type { BlockInstance } from '../types';

/**
 * The runes block (`lib/blocks/runes.ts`) through its interfaces: its signs in
 * one line in the info line, the runes' names for the search, and the export
 * as a list in the order chosen — sign, name and meaning as the block's
 * settings show them. It points at nothing and conceals nothing.
 */

const LABEL_KEY = blockTypeTextKey(RUNES_BLOCK_TYPE, 'label');
const DESCRIPTION_KEY = blockTypeTextKey(RUNES_BLOCK_TYPE, 'description');

/** The type's marker in the raw content — the cheap pre-check of lists. */
const mayHold = (content: string) => content.includes(RUNES_BLOCK_TYPE);

/**
 * The runes' names for the search: the usual transliteration, and the
 * readable list — name and meaning in the language it was last written in.
 */
function runesSearchText(block: BlockInstance): string {
  const { runes } = parseRunes(block);
  const names = [...new Set(runes.map((r) => r.name))].join(' ');
  return [names, htmlPlainText(block.html)].filter(Boolean).join(' ');
}

/** One rune as the export words it: its sign, with name and meaning as the settings show them. */
function runeValue(alphabet: RuneAlphabet, r: Rune, shown: ShownRuneParts): BlockExportValue {
  const name = runeNameKey(alphabet, r);
  const meaning = runeMeaningKey(alphabet, r);
  if (shown.names && shown.meanings) return { kind: 'phrase', symbol: r.sign, key: name, detailKey: meaning };
  if (shown.names) return { kind: 'phrase', symbol: r.sign, key: name };
  if (shown.meanings) return { kind: 'phrase', symbol: r.sign, key: meaning };
  return { kind: 'text', text: r.sign };
}

/** A list in the order chosen; with neither names nor meanings, the signs in one line, as read mode shows them. */
function runesExport(block: BlockInstance): BlockExportPart[] {
  const { alphabet, runes } = parseRunes(block);
  if (!runes.length) return [];
  const shown = shownRuneParts(block);
  if (!shown.names && !shown.meanings) return [{ kind: 'text', text: runeSigns(block) }];
  return [{ kind: 'list', items: runes.map((r) => runeValue(alphabet, r, shown)) }];
}

export const runesBlockType: BlockTypeDef = {
  id: RUNES_BLOCK_TYPE,
  origin: 'core',
  icon: RuneIcon,
  labelKey: LABEL_KEY,
  descriptionKey: DESCRIPTION_KEY,
  group: 'runes',
  dataVersion: 1,
  defaultShowTitle: false,
  presets: [{
    id: 'runes', labelKey: LABEL_KEY, descriptionKey: DESCRIPTION_KEY,
    icon: RuneIcon, group: 'runes', create: createRunesBlock,
  }],
  isBroken: isRunesBroken,
  listInfo: {
    mayContribute: mayHold,
    // No icon: the signs say what they are, the short form shows them alone.
    parts: (block) => {
      const signs = runeSigns(block);
      return signs ? [{ key: 'runes.signs', labelKey: LABEL_KEY, rank: 0, value: { kind: 'text', text: signs } }] : [];
    },
  },
  export: runesExport,
  searchText: runesSearchText,
  settings: RUNES_SETTINGS,
};
