import { escapeHtml } from '../internalLinkHtml';
import { generateId } from '../helpers';
import { createTextBlock } from './blockHtml';
import { readBlockData, withBlockData } from './blockJson';
import { BLOCK_ATTR, type BlockInstance, type BlockTypeId } from './types';

/**
 * The bindrune block (`core.bindrune`): runes of the elder futhark chosen
 * from a bank, laid over one another on a shared stave, with a drawing over
 * them painted with the sigil's tools.
 *
 * Opacity and stroke weight are one for all runes, and the runes can be
 * hidden all at once (to see the drawing alone). They are drawn from the
 * symbol library's rune shapes wherever the block is shown — while editing as
 * a layer under the drawing, and into the drawing's stored picture, which
 * read mode, the card and the exports show.
 *
 * Stored as every block: the data JSON holds the runes by ID in the order
 * chosen, `hidden`, `opacity` and `weight` where they differ from the start,
 * the background and the drawing's paint document (`drawing`); the inner HTML
 * the drawing's pictures (the rendered one first, as `lib/blocks/paint.ts`
 * writes them) and a readable line of the shown runes' signs and names, in
 * the language it was written in, for apps without the type.
 *
 * Pure and DOM-free like the rest of `lib/blocks`.
 */

export const BINDRUNE_BLOCK_TYPE = 'core.bindrune' satisfies BlockTypeId;

export interface Rune {
  /** Stable, stored in the block; also the name of its shape in the symbol library's rune pack. */
  id: string;
  /** The Unicode sign (block Runic, U+16A0 ff.). */
  sign: string;
  /**
   * The usual transliterated name — what the search finds whatever language
   * the readable line was written in. The locale files carry the name again
   * (`runeNameKey`), so a language may spell it its own way.
   */
  name: string;
}

const rune = (id: string, sign: string, name: string): Rune => ({ id, sign, name });

/** The elder futhark, in its three ætts. */
export const ELDER_FUTHARK: readonly Rune[] = [
  rune('fehu', 'ᚠ', 'Fehu'), rune('uruz', 'ᚢ', 'Uruz'), rune('thurisaz', 'ᚦ', 'Thurisaz'),
  rune('ansuz', 'ᚨ', 'Ansuz'), rune('raidho', 'ᚱ', 'Raidho'), rune('kenaz', 'ᚲ', 'Kenaz'),
  rune('gebo', 'ᚷ', 'Gebo'), rune('wunjo', 'ᚹ', 'Wunjo'),
  rune('hagalaz', 'ᚺ', 'Hagalaz'), rune('naudiz', 'ᚾ', 'Naudiz'), rune('isa', 'ᛁ', 'Isa'),
  rune('jera', 'ᛃ', 'Jera'), rune('eihwaz', 'ᛇ', 'Eihwaz'), rune('perthro', 'ᛈ', 'Perthro'),
  rune('algiz', 'ᛉ', 'Algiz'), rune('sowilo', 'ᛊ', 'Sowilo'),
  rune('tiwaz', 'ᛏ', 'Tiwaz'), rune('berkano', 'ᛒ', 'Berkano'), rune('ehwaz', 'ᛖ', 'Ehwaz'),
  rune('mannaz', 'ᛗ', 'Mannaz'), rune('laguz', 'ᛚ', 'Laguz'), rune('ingwaz', 'ᛜ', 'Ingwaz'),
  rune('dagaz', 'ᛞ', 'Dagaz'), rune('othala', 'ᛟ', 'Othala'),
];

export const runeNameKey = (r: Rune) => `blocks.runes.elder.${r.id}.name`;

/** The stroke weight of the runes, in the 100 × 100 box of their shapes. */
export const BINDRUNE_MIN_WEIGHT = 1;
export const BINDRUNE_MAX_WEIGHT = 16;
export const BINDRUNE_DEFAULT_WEIGHT = 6;
/** The runes' opacity in percent; below the minimum they would be gone — that is what hiding is for. */
export const BINDRUNE_MIN_OPACITY = 10;
export const BINDRUNE_MAX_OPACITY = 100;

/** What the block holds of its runes. */
export interface BindruneRunes {
  /** In the order chosen, each rune once. */
  runes: Rune[];
  /** Shown in the picture; hidden, the drawing stands alone. */
  visible: boolean;
  /** In percent, `BINDRUNE_MIN_OPACITY` to 100. */
  opacity: number;
  weight: number;
}

export interface BindruneModel extends BindruneRunes {
  /** The data JSON is unreadable, or holds a rune, an opacity or a weight this app does not know. */
  broken: boolean;
}

const isIntIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

const clampInt = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(value)));

const modelCache = new WeakMap<BlockInstance, BindruneModel>();

export function parseBindrune(block: BlockInstance): BindruneModel {
  const cached = modelCache.get(block);
  if (cached) return cached;
  const read = readBlockData(block);
  const { data } = read;
  let broken = read.broken;
  const runes: Rune[] = [];
  if (data.runes !== undefined) {
    if (!Array.isArray(data.runes) || data.runes.length > ELDER_FUTHARK.length) broken = true;
    else {
      for (const id of data.runes) {
        const hit = typeof id === 'string' ? ELDER_FUTHARK.find((r) => r.id === id) : undefined;
        if (!hit || runes.includes(hit)) { broken = true; break; }
        runes.push(hit);
      }
    }
  }
  if (data.hidden !== undefined && data.hidden !== true) broken = true;
  if (data.opacity !== undefined && !isIntIn(data.opacity, BINDRUNE_MIN_OPACITY, BINDRUNE_MAX_OPACITY)) broken = true;
  if (data.weight !== undefined && !isIntIn(data.weight, BINDRUNE_MIN_WEIGHT, BINDRUNE_MAX_WEIGHT)) broken = true;
  const model: BindruneModel = broken
    ? { broken, runes: [], visible: true, opacity: BINDRUNE_MAX_OPACITY, weight: BINDRUNE_DEFAULT_WEIGHT }
    : {
      broken,
      runes,
      visible: data.hidden !== true,
      opacity: (data.opacity as number | undefined) ?? BINDRUNE_MAX_OPACITY,
      weight: (data.weight as number | undefined) ?? BINDRUNE_DEFAULT_WEIGHT,
    };
  modelCache.set(block, model);
  return model;
}

/** Can the app read the block (`BlockTypeDef.isBroken`)? */
export function isBindruneBroken(block: BlockInstance): boolean {
  return parseBindrune(block).broken;
}

/** The runes the picture shows, in the order chosen: none while they are hidden. */
export function shownRunes(block: BlockInstance): Rune[] {
  const { runes, visible } = parseBindrune(block);
  return visible ? runes : [];
}

/** The shown runes' signs in one line — the info line's value. */
export function bindruneSigns(block: BlockInstance): string {
  return shownRunes(block).map((r) => r.sign).join('');
}

/** The shown runes worded: "ᚨ Ansuz · ᛏ Tiwaz" — read mode's line and the readable fallback. */
export function bindruneNamesLine(runes: readonly Rune[], t: (key: string) => string): string {
  return runes.map((r) => `${r.sign} ${t(runeNameKey(r))}`).join(' · ');
}

/* ---------------- Markup ---------------- */

// Bounded: they run over foreign markup.
const IMG_RE = /<img\b[^<>]{0,2048}>/gi;
const NAMES_RE = /<p data-bindrune="names">[^<]{0,4000}<\/p>/i;

/** The drawing's pictures in the inner HTML, as `withDrawing` wrote them. */
function drawingMarkup(html: string): string {
  return (html.match(IMG_RE) ?? []).join('');
}

/** The readable line in the inner HTML (`bindruneNamesLine`). */
function bindruneNamesHtml(runes: readonly Rune[], t: (key: string) => string): string {
  if (!runes.length) return '';
  return `<p data-bindrune="names">${escapeHtml(bindruneNamesLine(runes, t))}</p>`;
}

/* ---------------- Writing ---------------- */

/** The block with these runes and their look; `t` words the readable line. Background and drawing stay. */
export function withBindrune(block: BlockInstance, next: BindruneRunes, t: (key: string) => string): BlockInstance {
  const { data } = readBlockData(block);
  const runes = next.runes.filter((r, i) => next.runes.indexOf(r) === i);
  const opacity = clampInt(next.opacity, BINDRUNE_MIN_OPACITY, BINDRUNE_MAX_OPACITY);
  const weight = clampInt(next.weight, BINDRUNE_MIN_WEIGHT, BINDRUNE_MAX_WEIGHT);
  const nextData: Record<string, unknown> = { ...data, runes: runes.map((r) => r.id) };
  // What is back at its start is not stored.
  const store = (key: string, value: unknown, start: unknown) => {
    if (value === start) delete nextData[key];
    else nextData[key] = value;
  };
  store('hidden', next.visible ? undefined : true, undefined);
  store('opacity', opacity, BINDRUNE_MAX_OPACITY);
  store('weight', weight, BINDRUNE_DEFAULT_WEIGHT);
  const names = bindruneNamesHtml(next.visible ? runes : [], t);
  return withBlockData(block, nextData, drawingMarkup(block.html) + names);
}

/** The drawing as a block of its own (`lib/blocks/paint.ts` reads it): its paint document and its pictures. */
export function bindruneDrawing(block: BlockInstance): BlockInstance {
  const { data } = readBlockData(block);
  return {
    id: `${block.id}:drawing`,
    type: 'bindrune.drawing',
    html: drawingMarkup(block.html),
    attrs: data.drawing !== undefined ? { [BLOCK_ATTR.data]: JSON.stringify(data.drawing) } : {},
  };
}

/** The block with its drawing written back; without data JSON the drawing goes (an emptied one). */
export function withBindruneDrawing(block: BlockInstance, drawing: BlockInstance): BlockInstance {
  const { data } = readBlockData(block);
  const raw = drawing.attrs[BLOCK_ATTR.data];
  const nextData = { ...data };
  if (raw !== undefined) nextData.drawing = JSON.parse(raw) as unknown;
  else delete nextData.drawing;
  const names = NAMES_RE.exec(block.html)?.[0] ?? '';
  return withBlockData(block, nextData, drawingMarkup(drawing.html) + names);
}

/** The background the drawing lies on, as stored (the canvas editor's `CanvasBackground`), or `null`. */
export function bindruneBackground(block: BlockInstance): unknown {
  return readBlockData(block).data.background ?? null;
}

/** The block with a new background; `null` takes it away. */
export function withBindruneBackground(block: BlockInstance, background: unknown): BlockInstance {
  const { data } = readBlockData(block);
  const next = { ...data };
  if (background) next.background = background;
  else delete next.background;
  return withBlockData(block, next, block.html);
}

/** The ID of "Background …" in the block's menu — the view carries it out (`BindruneBlock`). */
export const BINDRUNE_BACKGROUND_ACTION = 'background';

export function createBindruneBlock(): BlockInstance {
  return { id: generateId(), type: BINDRUNE_BLOCK_TYPE, html: '', attrs: {} };
}

/** What the starter template of Bindrunes starts with: the bindrune, and a text for notes. */
export function bindruneBlockSet(): BlockInstance[] {
  return [createBindruneBlock(), createTextBlock()];
}
