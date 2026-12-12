import { escapeHtml } from '../internalLinkHtml';
import { neutralizeSectionTags, taggedSlots } from './blockHtml';
import { readBlockData, withBlockData } from './blockJson';
import type { BlockInstance } from './types';

/**
 * The sigil's charge as a building block of its own, like the calculator
 * (`sigilCalc.ts`): loaded or not, the target date, what "loaded" locks and
 * the charging technique. It reads and writes a block-shaped value — the data
 * JSON (`loaded`, `revealDate`, `lock`) and the readable inner HTML (the date,
 * the technique's link chip in `<p data-block-slot="technique">`, so link
 * requests and import remapping see it) — and knows nothing of the block
 * that carries it.
 *
 * Pure and DOM-free like the rest of `lib/blocks`.
 */

/** What a loaded sigil locks: the whole entry, or only its own calculator and drawing. */
export type SigilLockScope = 'entry' | 'sigil';

export interface SigilCharge {
  /** The data JSON is unreadable. */
  broken: boolean;
  loaded: boolean;
  /** `YYYY-MM-DD`; until then a loaded sigil stays concealed. Without a date: until unloaded. */
  revealDate: string | null;
  lock: SigilLockScope;
  /** Inner HTML of the charging technique's slot (a link chip) — or `null`. */
  technique: string | null;
}

/** A charge without the `broken` flag — what the views hand back. */
export type SigilChargeData = Omit<SigilCharge, 'broken'>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Read with `taggedSlots` (bounded opening tag, its end by `indexOf`): this runs
// for every card, on markup that may come from an import.
const TECHNIQUE_OPEN_RE = /<p\b[^<>]{0,256}?\bdata-block-slot="technique"[^<>]{0,256}>/i;

function techniqueOf(html: string): string | null {
  const inner = taggedSlots(html, TECHNIQUE_OPEN_RE, '</p>').next().value?.[1];
  return inner?.trim() ? inner : null;
}

export function parseSigilCharge(part: BlockInstance): SigilCharge {
  const { broken, data } = readBlockData(part);
  return {
    broken,
    loaded: data.loaded === true,
    revealDate: typeof data.revealDate === 'string' && ISO_DATE.test(data.revealDate) ? data.revealDate : null,
    lock: data.lock === 'sigil' ? 'sigil' : 'entry',
    technique: techniqueOf(part.html),
  };
}

export function serializeSigilCharge(part: BlockInstance, charge: SigilChargeData): BlockInstance {
  const date = charge.revealDate ? `<p>${escapeHtml(charge.revealDate)}</p>` : '';
  const technique = charge.technique ? `<p data-block-slot="technique">${neutralizeSectionTags(charge.technique)}</p>` : '';
  return withBlockData(part, { loaded: charge.loaded, revealDate: charge.revealDate, lock: charge.lock }, date + technique);
}

/** Does the charge conceal today: loaded, and the target date not reached (or there is none)? */
export function chargeConceals(charge: Pick<SigilCharge, 'loaded' | 'revealDate'>, today: string): boolean {
  return charge.loaded && (!charge.revealDate || charge.revealDate > today);
}
