import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Tag } from '../../types';
import { tagChipColors } from '../../lib/tagChipColors';

const CHIP_HEIGHT = 'h-6';
const COMPACT_CHIP_HEIGHT = 'h-[22px]';
export const CHIP_CLASS = `${CHIP_HEIGHT} inline-flex items-center px-2.5 rounded-full text-xs font-medium whitespace-nowrap border`;

/** `CHIP_CLASS`, 22px tall in a list row (`ChipLine` with `compact`): the height of the row's other chips and buttons. */
const chipClass = (compact: boolean) => (compact ? CHIP_CLASS.replace(CHIP_HEIGHT, COMPACT_CHIP_HEIGHT) : CHIP_CLASS);

/** A tag chip's colours, from the tag's own colour; `dashed` for a tag a block gives (`TagInput`). Goes with a `border` class. */
export function chipStyle(color: string, dashed = false) {
  const colors = tagChipColors(color, dashed);
  return {
    ...(colors && { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }),
    ...(dashed && { borderStyle: 'dashed' }),
  };
}

/** One chip of a `ChipLine`. */
export interface LineChip {
  key: string;
  /** Its name, for the "+N" tooltip once it is hidden. */
  name: string;
  /** The chip; `shrink` is true for the first one when not even it fits beside "+N" (never with `plusOnly`). */
  render: (shrink: boolean) => ReactNode;
}

/**
 * Chips in one line that never wraps: only as many as fit whole, the rest as
 * "+N" (its tooltip names them). Measured on an invisible copy of all chips,
 * re-measured when the line or the copy changes size (width of the card or row,
 * a font switch, a rename). If not even the first fits beside "+N", it stays,
 * shortened — or, with `plusOnly`, "+N" stands alone for all of them, and
 * where not even "+N" fits whole the line shows nothing rather than cut it
 * (the room goes to what stands beside it). The tags of a card (`CardTags`),
 * and a task row's tags and links.
 */
export default function ChipLine({ chips, className, plusOnly = false, compact = false }: {
  chips: LineChip[];
  className: string;
  /** Nothing fits whole: only "+N" rather than the first chip shortened (a task row, whose title comes first). */
  plusOnly?: boolean;
  /** 22px instead of 24px tall, as the chips and buttons of a task row (`tagLineChip(tag, true)` for the tags). */
  compact?: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(chips.length);
  /** `plusOnly`: whether "+N" fits whole at all. */
  const [plusFits, setPlusFits] = useState(true);
  const chipsKey = chips.map((chip) => `${chip.key}:${chip.name}`).join('|');

  useLayoutEffect(() => {
    const box = boxRef.current;
    const measure = measureRef.current;
    if (!box || !measure) return;
    const compute = () => {
      const avail = box.clientWidth;
      const gap = parseFloat(getComputedStyle(measure).columnGap) || 0;
      // The last child is the widest "+N" there can be.
      const kids = Array.from(measure.children) as HTMLElement[];
      const plusW = kids[kids.length - 1].offsetWidth;
      setPlusFits(plusW <= avail);
      const widths = kids.slice(0, -1).map((el) => el.offsetWidth);
      const total = widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1);
      if (total <= avail) { setFit(widths.length); return; }
      let used = plusW;
      let count = 0;
      for (const w of widths) {
        if (used + gap + w > avail) break;
        used += gap + w;
        count++;
      }
      setFit(count);
    };
    compute();
    const observer = new ResizeObserver(compute);
    observer.observe(box);
    observer.observe(measure);
    return () => observer.disconnect();
  }, [chipsKey]);

  if (chips.length === 0) return null;
  const lineHeight = compact ? COMPACT_CHIP_HEIGHT : CHIP_HEIGHT;
  const shrinkFirst = fit === 0 && !plusOnly;
  const shownCount = Math.max(plusOnly ? 0 : 1, Math.min(fit, chips.length));
  const shown = chips.slice(0, shownCount);
  const rest = chips.slice(shownCount);

  return (
    <div ref={boxRef} className={`relative ${lineHeight} overflow-hidden ${className}`}>
      <div className={`flex items-center gap-1.5 ${lineHeight}${plusOnly && !plusFits ? ' invisible' : ''}`}>
        {shown.map((chip) => (
          <span key={chip.key} className={`flex ${shrinkFirst ? 'min-w-0 shrink overflow-hidden' : 'shrink-0'}`}>
            {chip.render(shrinkFirst)}
          </span>
        ))}
        {rest.length > 0 && (
          <span title={rest.map((chip) => chip.name).join(', ')} className={`${chipClass(compact)} shrink-0 text-muted border-edge-default`}>
            +{rest.length}
          </span>
        )}
      </div>
      <div ref={measureRef} aria-hidden className="absolute left-0 top-0 flex items-center gap-1.5 invisible pointer-events-none">
        {chips.map((chip) => <span key={chip.key} className="flex shrink-0">{chip.render(false)}</span>)}
        <span className={chipClass(compact)}>+{chips.length}</span>
      </div>
    </div>
  );
}

/** A tag chip in a `ChipLine`. */
export function tagLineChip(tag: Tag, compact = false): LineChip {
  return {
    key: `tag:${tag.id}`,
    name: tag.name,
    render: (shrink) => (
      <span title={tag.name} className={`${chipClass(compact)} ${shrink ? 'min-w-0 shrink' : 'shrink-0'}`} style={chipStyle(tag.color)}>
        <span className="truncate">{tag.name}</span>
      </span>
    ),
  };
}
