import { escapeHtml } from '../internalLinkHtml';
import { generateId } from '../helpers';
import { createTextBlock } from './blockHtml';
import { readBlockData, withBlockData } from './blockJson';
import { phraseText, type BlockSettingDef } from './blockType';
import { createPaintBlock } from './paint';
import { readBlockSettings } from './toolkit';
import type { BlockInstance, BlockTypeId } from './types';

/**
 * The runes block (`core.runes`): runes of one alphabet in an order of the
 * user's — added, removed and moved, a rune as often as wanted (a casting).
 * Each shows its sign, and as the block's settings say its name and a short
 * meaning (`RUNES_SETTINGS`).
 *
 * Stored as every block: the data JSON holds the alphabet and the runes by
 * ID (`{ alphabet: 'elder', runes: ['fehu', …] }`), the inner HTML a readable
 * list (sign, name, meaning in the language it was written in) for apps
 * without the type. An alphabet is a list of its own (`RUNE_ALPHABETS`); a
 * block names its alphabet, so another one is one more list — the block
 * offers no choice of alphabet today.
 *
 * Pure and DOM-free like the rest of `lib/blocks`.
 */

export const RUNES_BLOCK_TYPE = 'core.runes' satisfies BlockTypeId;

export interface Rune {
  /** Stable, stored in the block. */
  id: string;
  /** The Unicode sign (block Runic, U+16A0 ff.). */
  sign: string;
  /**
   * The usual transliterated name — what the search finds whatever language
   * the readable list was written in. The locale files carry the name again
   * (`runeNameKey`), the same today in all four, so a language may spell it its own way.
   */
  name: string;
}

export interface RuneAlphabet {
  id: string;
  runes: readonly Rune[];
}

const rune = (id: string, sign: string, name: string): Rune => ({ id, sign, name });

/** The elder futhark, in its three ætts. */
export const ELDER_FUTHARK: RuneAlphabet = {
  id: 'elder',
  runes: [
    rune('fehu', 'ᚠ', 'Fehu'), rune('uruz', 'ᚢ', 'Uruz'), rune('thurisaz', 'ᚦ', 'Thurisaz'),
    rune('ansuz', 'ᚨ', 'Ansuz'), rune('raidho', 'ᚱ', 'Raidho'), rune('kenaz', 'ᚲ', 'Kenaz'),
    rune('gebo', 'ᚷ', 'Gebo'), rune('wunjo', 'ᚹ', 'Wunjo'),
    rune('hagalaz', 'ᚺ', 'Hagalaz'), rune('naudiz', 'ᚾ', 'Naudiz'), rune('isa', 'ᛁ', 'Isa'),
    rune('jera', 'ᛃ', 'Jera'), rune('eihwaz', 'ᛇ', 'Eihwaz'), rune('perthro', 'ᛈ', 'Perthro'),
    rune('algiz', 'ᛉ', 'Algiz'), rune('sowilo', 'ᛊ', 'Sowilo'),
    rune('tiwaz', 'ᛏ', 'Tiwaz'), rune('berkano', 'ᛒ', 'Berkano'), rune('ehwaz', 'ᛖ', 'Ehwaz'),
    rune('mannaz', 'ᛗ', 'Mannaz'), rune('laguz', 'ᛚ', 'Laguz'), rune('ingwaz', 'ᛜ', 'Ingwaz'),
    rune('dagaz', 'ᛞ', 'Dagaz'), rune('othala', 'ᛟ', 'Othala'),
  ],
};

/** Every alphabet the app knows. A later one is added here, with its texts in the locale files. */
export const RUNE_ALPHABETS: readonly RuneAlphabet[] = [ELDER_FUTHARK];

/** What a block without an alphabet of its own uses. */
const DEFAULT_RUNE_ALPHABET = ELDER_FUTHARK;

/** More is no casting — and keeps a crafted block from growing without end. */
export const MAX_RUNES = 200;

export const runeNameKey = (alphabet: RuneAlphabet, r: Rune) => `blocks.runes.${alphabet.id}.${r.id}.name`;
export const runeMeaningKey = (alphabet: RuneAlphabet, r: Rune) => `blocks.runes.${alphabet.id}.${r.id}.meaning`;

/** "Show names", "Show meanings" — both on to start with. */
export const RUNES_SETTINGS: readonly BlockSettingDef[] = [
  { key: 'names', labelKey: 'blocks.types.runes.showNames', kind: 'toggle', initial: true },
  { key: 'meanings', labelKey: 'blocks.types.runes.showMeanings', kind: 'toggle', initial: true },
];

/** What the block shows of each rune besides its sign. */
export interface ShownRuneParts { names: boolean; meanings: boolean }

export function shownRuneParts(block: BlockInstance): ShownRuneParts {
  const settings = readBlockSettings(block, RUNES_SETTINGS);
  return { names: settings.names === true, meanings: settings.meanings === true };
}

export interface RunesModel {
  /** The data JSON is unreadable, or names an alphabet or a rune this app does not know. */
  broken: boolean;
  alphabet: RuneAlphabet;
  runes: Rune[];
}

const modelCache = new WeakMap<BlockInstance, RunesModel>();

export function parseRunes(block: BlockInstance): RunesModel {
  const cached = modelCache.get(block);
  if (cached) return cached;
  const read = readBlockData(block);
  let broken = read.broken;
  const { data } = read;
  const alphabet = data.alphabet === undefined
    ? DEFAULT_RUNE_ALPHABET
    : RUNE_ALPHABETS.find((a) => a.id === data.alphabet);
  const runes: Rune[] = [];
  if (!alphabet) broken = true;
  else if (data.runes !== undefined) {
    if (!Array.isArray(data.runes) || data.runes.length > MAX_RUNES) broken = true;
    else {
      for (const id of data.runes) {
        const hit = typeof id === 'string' ? alphabet.runes.find((r) => r.id === id) : undefined;
        if (!hit) { broken = true; break; }
        runes.push(hit);
      }
    }
  }
  const model: RunesModel = { broken, alphabet: alphabet ?? DEFAULT_RUNE_ALPHABET, runes: broken ? [] : runes };
  modelCache.set(block, model);
  return model;
}

/** Can the app read the block (`BlockTypeDef.isBroken`)? */
export function isRunesBroken(block: BlockInstance): boolean {
  return parseRunes(block).broken;
}

/** One rune worded in full: "ᚠ Fehu – Wealth, abundance" — the wording of a `phrase` with a detail, as the export words it. */
export function runeLine(alphabet: RuneAlphabet, r: Rune, t: (key: string) => string): string {
  return phraseText({ kind: 'phrase', symbol: r.sign, key: runeNameKey(alphabet, r), detailKey: runeMeaningKey(alphabet, r) }, t);
}

/** The readable list in the inner HTML: every rune with sign, name and meaning, whatever the settings show. */
export function runesFallbackHtml(alphabet: RuneAlphabet, runes: readonly Rune[], t: (key: string) => string): string {
  if (!runes.length) return '';
  return `<ol>${runes.map((r) => `<li>${escapeHtml(runeLine(alphabet, r, t))}</li>`).join('')}</ol>`;
}

/** Can another rune be added? Beyond `MAX_RUNES` the block would no longer be readable. */
export function canAddRune(runes: readonly Rune[]): boolean {
  return runes.length < MAX_RUNES;
}

/** The block with these runes, in this order (at most `MAX_RUNES`); `t` words the readable list. */
export function withRunes(block: BlockInstance, runes: readonly Rune[], t: (key: string) => string): BlockInstance {
  const { alphabet } = parseRunes(block);
  const kept = runes.slice(0, MAX_RUNES);
  return withBlockData(block, { alphabet: alphabet.id, runes: kept.map((r) => r.id) }, runesFallbackHtml(alphabet, kept, t));
}

/** The signs in one line, in order — the info line's value. */
export function runeSigns(block: BlockInstance): string {
  return parseRunes(block).runes.map((r) => r.sign).join('');
}

export function createRunesBlock(): BlockInstance {
  return { id: generateId(), type: RUNES_BLOCK_TYPE, html: '', attrs: {} };
}

/** What the starter template of Bindrunes starts with: runes, a painting to bind them, a text for notes. */
export function bindruneBlockSet(): BlockInstance[] {
  return [createRunesBlock(), createPaintBlock(), createTextBlock()];
}
