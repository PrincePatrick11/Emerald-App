import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useOutsideClick } from '../../hooks/useOutsideClick';
import { anchoredStyle, MENU_GAP, UNPLACED_MENU_STYLE, useMenuPosition } from '../../lib/menuPlacement';

/** Minimum distance to the window edge so the popover does not stick to it. */
const VIEWPORT_MARGIN = 12;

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
  /**
   * A selector for what counts as inside wherever it is (`useOutsideClick`):
   * a popover a control in this one opens into `body` of its own, such as a
   * date field's calendar.
   */
  inside?: string;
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
  inside,
}: AnchoredPopoverProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  // popoverRef as well: the popover hangs in the portal and is no longer a descendant
  // of the trigger. `escape: 'capture'` so that Escape closes only the popover
  // and not the surrounding modal (whose bubble handler would otherwise win).
  useOutsideClick(open, close, { refs: anchorRef ? [ref, popoverRef, anchorRef] : [ref, popoverRef], escape: 'capture', inside });

  // Under the anchor (`anchorRef`, else the trigger), flipped above where its
  // measured height does not fit below and there is more room above, shifted
  // back at the window edge; following the page while it scrolls, its own
  // grid included, as it always did (`track-all`). The room on the side it
  // opened to goes along as `--anchored-room`: a popover that may be taller
  // than the window caps its `max-height` with it and scrolls. Above or below
  // is judged by its full height (`scrollHeight` and border), not the capped
  // one: else a capped popover placed again while the page scrolls would stay
  // on its side and shrink with the room there. The gap comes off the room
  // only: in `reserve` it would also move the point where it flips.
  const placement = useMenuPosition(open, anchorRef ?? ref, popoverRef, (anchor, box) => {
    const { style, room } = anchoredStyle(anchor, {
      needed: box ? box.scrollHeight + box.offsetHeight - box.clientHeight : 0,
      reserve: VIEWPORT_MARGIN,
      align,
      width: box?.offsetWidth ?? 0,
      edge: VIEWPORT_MARGIN,
    });
    return { ...style, '--anchored-room': `${Math.max(0, room - MENU_GAP)}px` } as CSSProperties;
  }, { follow: 'track-all', deps: [align], focusBackRef: ref });

  return (
    <div ref={ref} className={wrapperClassName}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {/* In a portal instead of in the trigger: otherwise the first ancestor with
          `overflow` clips the popover, in the vault picker for example its scrolling list,
          in which there is not even anything to scroll. Positioning is done
          by itself, in viewport coordinates (`useMenuPosition`), and `z-[9999]`
          is the level that ContextMenu and MenuDropdown use for overlays above
          a modal (z-50). */}
      {/* `emoji-picker-popover` is the menu surface every anchored popover
          wears; the name is the emoji picker's, which had it first. */}
      {open && createPortal(
        <div
          ref={popoverRef}
          className={`emoji-picker-popover fixed z-[9999] border rounded-lg shadow-menu ${className}`}
          style={placement ?? UNPLACED_MENU_STYLE}
        >
          {children(close)}
        </div>,
        document.body,
      )}
    </div>
  );
}
