import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * A fixed-size piece in a flex row that is there while it fits and gives way
 * when the row gets tight — before anything else with a shrink factor of its own
 * does (a title). Its content does not move or wrap: it goes invisible in place
 * (not focusable) while the slot gives up its room. A task row's category chip.
 */
export default function GiveWaySlot({ children, className = '' }: { children: ReactNode; className?: string }) {
  const slotRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(true);

  useLayoutEffect(() => {
    const slot = slotRef.current;
    const inner = innerRef.current;
    if (!slot || !inner) return;
    // 0.5: clientWidth is rounded, offsetWidth may be — no flicker from sub-pixel rounding.
    const compute = () => setFits(slot.clientWidth >= inner.offsetWidth - 0.5);
    compute();
    const observer = new ResizeObserver(compute);
    observer.observe(slot);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  return (
    // The huge shrink factor: the slot gives up all its room before a title shrinks even one layout unit.
    // The 2px padding / -2px margin keep a child's focus ring (a box-shadow) from being clipped.
    <div ref={slotRef} className={`min-w-0 overflow-hidden -m-0.5 ${className}`} style={{ flexShrink: 1000000 }}>
      <div ref={innerRef} className={`w-max p-0.5${fits ? '' : ' invisible'}`}>{children}</div>
    </div>
  );
}
