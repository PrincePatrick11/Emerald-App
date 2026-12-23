/**
 * The HTML of 0.1.x (plain TipTap HTML) in today's terms:
 * pictures by their stored name, link chips in today's form — and the chips
 * and link blocks the conversion writes itself. DOM-free, through the linear
 * `htmlTags`, so that the check runs it under Node.
 */
import { isoLocalDate } from '../../lib/formatDate';
import { htmlTags } from '../../lib/htmlTags';
import { decodeHtmlAttr, escapeHtml, internalLinkBlockHtml, internalLinkChipHtml } from '../../lib/internalLinkHtml';
import { storedImageName } from '../../lib/schema';
import type { PictureResolver } from '../types';
import { isLegacyEmoji } from '../pictures';
import type { LegacyStrings } from './strings';

/** What a chip shows of the entry it points at. */
export interface ChipTarget {
  id: string;
  label: string;
  /** An emoji only: a picture icon does not belong in the stored chip (as since v36). */
  icon: string | null;
  number: number | null;
}

/** Looks up the converted entry an old ID stands for. */
export type ChipLookup = (id: string) => ChipTarget | undefined;

function attrOf(attrs: string, name: string): string | null {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(attrs);
  if (!match) return null;
  return decodeHtmlAttr(match[2] ?? match[3] ?? match[4] ?? '');
}

/** A chip's start tag as today writes it (`internalLinkChipHtml` up to its first `>` — the attributes are escaped). */
function chipStartTag(target: ChipTarget, label: string, icon: string | null): string {
  const html = internalLinkChipHtml({ id: target.id, targetKind: 'entry', label, icon, entry_number: target.number });
  return html.slice(0, html.indexOf('>') + 1);
}

/** A chip in today's form. */
export function chipHtml(target: ChipTarget): string {
  return internalLinkChipHtml({ id: target.id, targetKind: 'entry', label: target.label, icon: target.icon, entry_number: target.number });
}

/** A link block as `appendEntryLink` writes it: rule, the category as heading, the chip. */
export function linkBlockHtml(target: ChipTarget, heading: string, options: { separator: boolean; suffix?: string }): string {
  return internalLinkBlockHtml(
    { id: target.id, targetKind: 'entry', label: target.label, icon: target.icon, entry_number: target.number },
    heading,
    options,
  );
}

/** Plain text as paragraphs, one per line, escaped; `''` for blank text. */
export function textParagraphs(text: string): string {
  if (!text.trim()) return '';
  return text.split(/\r?\n/).map((line) => `<p>${escapeHtml(line)}</p>`).join('');
}

/** The due date of an old task as the first line of its description — tasks have none today; a value that is no day as it stood. */
export function dueLine(due: string, strings: LegacyStrings): string {
  if (!due.trim()) return '';
  const day = isoLocalDate(due);
  const date = day ? new Intl.DateTimeFormat(strings.dateLocale, { dateStyle: 'long' }).format(day) : due.trim();
  return textParagraphs(strings.due.replace('{date}', () => date));
}

/**
 * The old HTML with
 * - every `<img src>` of the installation as the picture's stored name (a
 *   data URL stored as a picture); a picture whose bytes are gone keeps its
 *   file name (it shows as missing), a foreign URL stays as it is;
 * - every link chip as today writes it: target kind `entry`, the old
 *   `data-entry-type` gone, a picture icon gone, the new number. A chip whose
 *   target is not among the converted entries keeps its text and label and
 *   points where it pointed (it shows as a link to a deleted entry).
 */
export async function rewriteContent(html: string, pictures: PictureResolver, lookup: ChipLookup): Promise<string> {
  if (!html) return '';
  const tags = [...htmlTags(html)].filter((t) => !t.close && /^(img|span)$/i.test(t.name));
  const sources = tags.filter((t) => /^img$/i.test(t.name)).map((t) => attrOf(t.attrs, 'src') ?? '');
  const resolved = new Map<string, string | null>();
  await Promise.all(sources.map(async (src) => {
    if (src && !resolved.has(src)) resolved.set(src, await pictures.picture(src));
  }));

  let out = '';
  let from = 0;
  for (const tag of tags) {
    const original = html.slice(tag.index, tag.index + tag.length);
    let next = original;
    if (/^img$/i.test(tag.name)) {
      const src = attrOf(tag.attrs, 'src');
      if (src) {
        const name = resolved.get(src) ?? (src.startsWith('data:') ? null : storedImageName(src));
        if (name && name !== src) next = replaceSrc(original, name);
      }
    } else if (attrOf(tag.attrs, 'data-type') === 'internalLink') {
      const id = attrOf(tag.attrs, 'data-id') ?? '';
      const label = attrOf(tag.attrs, 'data-label') ?? '';
      const oldIcon = attrOf(tag.attrs, 'data-icon');
      const icon = oldIcon && isLegacyEmoji(oldIcon) ? oldIcon : null;
      if (id) {
        const target = lookup(id) ?? { id, label, icon: null, number: null };
        next = chipStartTag(target, label || target.label, icon ?? target.icon);
      }
    }
    out += html.slice(from, tag.index) + next;
    from = tag.index + tag.length;
  }
  return out + html.slice(from);
}

const SRC_RE = /(\ssrc\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/i;

function replaceSrc(tag: string, name: string): string {
  return tag.replace(SRC_RE, (_m, lead: string) => `${lead}"${escapeHtml(name)}"`);
}
