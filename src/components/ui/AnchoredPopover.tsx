import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useOutsideClick } from '../../hooks/useOutsideClick';

/** Gap between trigger and popover. */
const ANCHOR_GAP = 4;
/** Minimum distance to the window edge so the popover does not stick to it. */
const VIEWPORT_MARGIN = 12;

/** Fixed-position coordinates for the portalled popover. */
type Placement = { left?: number; right?: number; top?: number; bottom?: number };

export interface AnchoredPopoverProps {
  /** Renders the trigger button; receives the current open state and a toggle handler. */
  trigger: (args: { open: boolean; toggle: () => void }) => ReactNode;
  /** The popover's content, mounted only while it is open; `close` shuts it. */
  children: (close: () => void) => ReactNode;
  /** Told whenever the popover opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Popover horizontal anchor edge, relative to the trigger. */
  align?: 'left' | 'right';
  /** Classes for the wrapper div. Layout only — the popover is portalled out. */
  wrapperClassName?: string;
  /** Classes for the popover box, beside its menu chrome. */
  className?: string;
  /**
   * Hang the popover under this element instead of under the trigger — the
   * whole row the trigger stands in, so the popover leaves it free. A click
   * inside it does not close the popover.
   */
  anchorRef?: RefObject<HTMLElement | null>;
}

/**
 * A popover hung under its trigger, on the menu tokens: open state, a portal,
 * placement in viewport coordinates (flipped above the trigger where there is
 * more room, shifted back at the window edge), outside click and Escape in the
 * capture phase. `GlyphPicker`, `VaultSymbolPicker` and `HelpTip` bring their content.
 */
export default function AnchoredPopover({
  trigger,
  children,
  onOpenChange,
  align = 'left',
  wrapperClassName = 'relative flex-shrink-0',
  className = '',
  anchorRef,
}: AnchoredPopoverProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  // popoverRef as well: the popover hangs in the portal and is no longer a descendant
  // of the trigger. `escape: 'capture'` so that Escape closes only the popover
  // and not the surrounding modal (whose bubble handler would otherwise win).
  useOutsideClick(open, close, { refs: anchorRef ? [ref, popoverRef, anchorRef] : [ref, popoverRef], escape: 'capture' });

  /**
   * Anchors the portalled popover to the anchor (`anchorRef`, else the trigger), in viewport coordinates.
   *
   * Flips above the trigger when there is more room there — the only direction
   * left once the popover no longer has a scroll container to grow into.
   */
  const place = useCallback(() => {
    const anchor = (anchorRef?.current ?? ref.current)?.getBoundingClientRect();
    if (!anchor) return;
    const box = popoverRef.current;
    const height = box?.offsetHeight ?? 0;
    const width = box?.offsetWidth ?? 0;

    const spaceBelow = window.innerHeight - anchor.bottom - VIEWPORT_MARGIN;
    const spaceAbove = anchor.top - VIEWPORT_MARGIN;
    const flip = height > spaceBelow && spaceAbove > spaceBelow;

    const vertical: Placement = flip
      ? { bottom: window.innerHeight - anchor.top + ANCHOR_GAP }
      : { top: anchor.bottom + ANCHOR_GAP };

    // Shift back at the window edge instead of sticking half out.
    const clamp = (value: number) =>
      width > 0
        ? Math.min(Math.max(VIEWPORT_MARGIN, value), Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN))
        : Math.max(VIEWPORT_MARGIN, value);

    setPlacement(
      align === 'right'
        ? { ...vertical, right: clamp(window.innerWidth - anchor.right) }
        : { ...vertical, left: clamp(anchor.left) }
    );
  }, [align, anchorRef]);

  useLayoutEffect(() => {
    if (!open) {
      setPlacement(null);
      return;
    }
    // Runs before paint, so the popover is already measurable in the DOM and
    // is never visible in the wrong place.
    place();
    window.addEventListener('resize', place);
    // capture, so that scrolling of any ancestor arrives too.
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  return (
    <div ref={ref} className={wrapperClassName}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {/* In a portal instead of in the trigger: otherwise the first ancestor with
          `overflow` clips the popover, in the vault picker for example its scrolling list,
          in which there is not even anything to scroll. Positioning is done
          by itself, in viewport coordinates (see `place`), and `z-[9999]`
          is the level that ContextMenu and MenuDropdown use for overlays above
          a modal (z-50). */}
      {/* `emoji-picker-popover` is the menu surface every anchored popover
          wears; the name is the emoji picker's, which had it first. */}
      {open && createPortal(
        <div
          ref={popoverRef}
          className={`emoji-picker-popover fixed z-[9999] border rounded-lg shadow-menu ${className}`}
          style={{ ...placement, visibility: placement ? 'visible' : 'hidden' }}
        >
          {children(close)}
        </div>,
        document.body,
      )}
    </div>
  );
}
