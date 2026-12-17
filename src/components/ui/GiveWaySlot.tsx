import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

/** The slot's own `-m-0.5`: its margin on each side, kept out of what it hands back. */
const FOCUS_RING_MARGIN = 2;
/** The huge shrink factor: the slot gives up all its room before a title shrinks even one layout unit. */
const SHRINK = '1000000';

/**
 * A fixed-size piece in a flex row that is there while it fits and gives way
 * when the row gets tight — before anything else with a shrink factor of its own
 * does (a title). Its content does not move or wrap: it goes invisible in place
 * (not focusable) while the slot gives up its room, and the row's gap beside it
 * goes to the neighbours with it. A task row's category chip.
 *
 * Whether it fits is judged without `comesAndGoes`, a sibling that appears and
 * disappears (hover buttons): its room is taken from the other pieces, not from the slot. While the slot fits it
 * keeps its size; the title is what yields to such a sibling.
 */
export default function GiveWaySlot({ children, className = '', comesAndGoes }: {
  children: ReactNode;
  className?: string;
  comesAndGoes?: RefObject<HTMLElement | null>;
}) {
  const slotRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const comesAndGoesRef = useRef(comesAndGoes);
  comesAndGoesRef.current = comesAndGoes;
  const [fits, setFits] = useState(true);

  useLayoutEffect(() => {
    const slot = slotRef.current;
    const inner = innerRef.current;
    if (!slot || !inner) return;
    // This effect owns flexShrink, flexBasis and marginLeft of the slot once it has run.
    const compute = () => {
      // Measured as it would shrink, with the gap in place: a slot that holds its size or sits
      // closer says nothing about the room there is, and judging by that would flip it at the edge.
      slot.style.marginLeft = '';
      slot.style.flexBasis = '';
      slot.style.flexShrink = SHRINK;
      const gap = parseFloat(getComputedStyle(slot.parentElement ?? slot).columnGap) || 0;
      // The sibling that comes and goes is taken out of the flow (and its gap with it) for the
      // measuring: the room is then the one there is without it.
      const sibling = comesAndGoesRef.current?.current;
      const siblingPosition = sibling?.style.position ?? '';
      if (sibling) sibling.style.position = 'absolute';
      const room = slot.clientWidth;
      if (sibling) sibling.style.position = siblingPosition;
      const need = inner.offsetWidth;
      // 0.5: clientWidth is rounded, offsetWidth may be — no flicker from sub-pixel rounding.
      const nextFits = room >= need - 0.5;
      if (nextFits) {
        // Stays as it is, whatever a sibling takes: the title gives way instead.
        slot.style.flexShrink = '0';
      } else {
        // Gone, it keeps no room either: the rest goes to the row's other pieces. The
        // margin is the gap less the slot's own margins (so the slot and both gaps beside it take up exactly one gap).
        slot.style.marginLeft = `${FOCUS_RING_MARGIN - gap}px`;
        slot.style.flexBasis = '0px';
      }
      setFits(nextFits);
    };
    compute();
    // A slot of no width does not resize when room appears: watch the row and its pieces,
    // which grow and shrink with it (the title above all).
    const observer = new ResizeObserver(compute);
    const watch = () => {
      observer.disconnect();
      observer.observe(inner);
      const row = slot.parentElement;
      if (!row) return;
      observer.observe(row);
      for (const child of Array.from(row.children)) observer.observe(child);
    };
    watch();
    const mutations = new MutationObserver(watch);
    if (slot.parentElement) mutations.observe(slot.parentElement, { childList: true });
    return () => { observer.disconnect(); mutations.disconnect(); };
  }, []);

  return (
    // The 2px padding / -2px margin keep a child's focus ring (a box-shadow) from being clipped.
    <div ref={slotRef} className={`min-w-0 overflow-hidden -m-0.5 ${className}`} style={{ flexShrink: SHRINK }}>
      <div ref={innerRef} className={`w-max p-0.5${fits ? '' : ' invisible'}`}>{children}</div>
    </div>
  );
}
