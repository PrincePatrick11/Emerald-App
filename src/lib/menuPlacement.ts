import { useLayoutEffect, useRef, useState, type CSSProperties, type DependencyList, type RefObject } from 'react';

/**
 * Where a menu appears — the one place for it. A menu hung under a control
 * (`anchoredStyle`, kept current by `useMenuPosition`) or opened at a point
 * (`pointPlacement`, the right-click menu). The keys inside a menu are in
 * `menuKeys.ts`.
 *
 * Each menu passes its own measures — how much room it wants below, how much
 * it keeps from the window's edge, how wide it is —; the rules are the same
 * for all: below the control, above it where there is too little room below
 * and more above, never past the window's edge sideways where the menu says
 * how.
 *
 * `useMenuPosition` also owns the focus on opening: a field marked
 * `data-autofocus` takes it once the menu is placed (`autoFocus` does nothing
 * in these menus), and it goes back to the control when the menu closes.
 */

/** Gap between a control and the menu hung under (or above) it. */
export const MENU_GAP = 4;

/** The style of a menu before it is placed: in the page to be measured, not yet seen. */
export const UNPLACED_MENU_STYLE: CSSProperties = { position: 'fixed', visibility: 'hidden' };

export interface VerticalPlacement {
  /** `top` (below the anchor) or `bottom` (above it), in viewport coordinates. */
  style: Pick<CSSProperties, 'top' | 'bottom'>;
  /** Opened above the anchor. */
  upwards: boolean;
  /** The room on the side it opened to, less `reserve` — a menu's `maxHeight` where it scrolls. */
  room: number;
}

/**
 * Below `anchor`, or above it when the room below is less than `needed` and
 * there is more above. `reserve` is kept free on either side when the room is
 * measured (gap and distance to the window's edge, where a menu counts them).
 */
export function verticalPlacement(anchor: DOMRect, needed: number, reserve = 0): VerticalPlacement {
  const below = window.innerHeight - anchor.bottom - reserve;
  const above = anchor.top - reserve;
  const upwards = needed > below && above > below;
  return {
    style: upwards ? { bottom: window.innerHeight - anchor.top + MENU_GAP } : { top: anchor.bottom + MENU_GAP },
    upwards,
    room: upwards ? above : below,
  };
}

export interface HorizontalOptions {
  /** Which edge of the anchor the menu lines up with; default `left`. Ignored by `overflow: 'flip'`. */
  align?: 'left' | 'right';
  /**
   * The menu's width, where it is known. With it (and an `edge`) the menu
   * keeps the edge on both sides; without it, or while it is 0 (not measured
   * yet), only on the near side.
   */
  width?: number;
  /** The least distance to the window's edge. 0 or unset: no keeping inside at all (except with `flip`), the menu lines up with the anchor. */
  edge?: number;
  /**
   * What happens where the menu would run out of the window: `shift` pushes
   * it back in, as far as needed; `flip` lines it up with the anchor's right
   * edge instead (a left-aligned menu of known `width` only).
   */
  overflow?: 'shift' | 'flip';
}

/** `left` or `right` of a menu hung under `anchor`, in viewport coordinates. */
export function horizontalPlacement(
  anchor: DOMRect,
  { align = 'left', width, edge = 0, overflow = 'shift' }: HorizontalOptions = {},
): Pick<CSSProperties, 'left' | 'right'> {
  if (overflow === 'flip' && width !== undefined) {
    const fits = anchor.left + width <= window.innerWidth - edge;
    return { left: Math.max(edge, fits ? anchor.left : anchor.right - width) };
  }
  if (!edge) return align === 'right' ? { right: window.innerWidth - anchor.right } : { left: anchor.left };
  const clamp = (value: number) =>
    width
      ? Math.min(Math.max(edge, value), Math.max(edge, window.innerWidth - width - edge))
      : Math.max(edge, value);
  return align === 'right' ? { right: clamp(window.innerWidth - anchor.right) } : { left: clamp(anchor.left) };
}

export interface AnchoredOptions extends HorizontalOptions {
  /** The room the menu wants below before it opens above (its height, or its largest one). */
  needed: number;
  /** Kept free above and below when the room is measured; default 0. */
  reserve?: number;
}

/** A menu hung under `anchor`: `fixed`, on the overlay level, placed by `verticalPlacement` and `horizontalPlacement`. */
export function anchoredStyle(anchor: DOMRect, { needed, reserve, ...horizontal }: AnchoredOptions): { style: CSSProperties; room: number } {
  const vertical = verticalPlacement(anchor, needed, reserve);
  return {
    style: { position: 'fixed', zIndex: 9999, ...vertical.style, ...horizontalPlacement(anchor, horizontal) },
    room: vertical.room,
  };
}

/** Distance a menu opened at a point keeps from every window edge. */
const POINT_MARGIN = 8;

/**
 * One axis of a menu opened at a point (`at`, the cursor): it starts there,
 * flips back to end there where it would hit the far edge, and is then
 * shifted into the window in every case — a menu taller than the click's
 * offset would otherwise get a negative `top` and be cut off.
 */
export function pointPlacement(at: number, size: number, viewport: number): number {
  const flipped = at + size > viewport - POINT_MARGIN ? at - size : at;
  const max = Math.max(POINT_MARGIN, viewport - size - POINT_MARGIN);
  return Math.min(Math.max(flipped, POINT_MARGIN), max);
}

export interface MenuPositionOptions {
  /**
   * What happens while it is open and the page moves under it: `track`
   * places it again on a resize and on a scroll of anything but the menu
   * itself; `track-all` on a scroll inside the menu too (as the menus placed
   * that way before did; a size change without a scroll is not followed);
   * `{ close }` closes it on a
   * resize; `none` leaves it where it was placed on opening.
   */
  follow?: 'track' | 'track-all' | 'none' | { close: () => void };
  /** Further values on whose change it is placed again (what is in the menu). */
  deps?: DependencyList;
  /** Where the focus goes back when the menu closes, if it had taken it: this element, or the first focusable one in it. The anchor by default. */
  focusBackRef?: RefObject<HTMLElement | null>;
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * The style of a portalled menu hung under `anchorRef` while `open`: `place`
 * computes it from the anchor's box and the menu (rendered, to be measured),
 * before the first paint — so it is never seen in the wrong spot. `null` while
 * closed or not yet placed (`UNPLACED_MENU_STYLE` then). A field in the menu
 * with `data-autofocus` (not `autoFocus`) takes the focus once it is placed.
 */
export function useMenuPosition(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  menuRef: RefObject<HTMLElement | null>,
  place: (anchor: DOMRect, menu: HTMLElement | null) => CSSProperties,
  { follow = 'none', deps = [], focusBackRef }: MenuPositionOptions = {},
): CSSProperties | null {
  const [style, setStyle] = useState<CSSProperties | null>(null);
  // Latched during render, as in `useOutsideClick`: inline callbacks stay
  // current without placing the menu again on every render.
  const latest = useRef({ place, follow, anchorRef, menuRef, focusBackRef });
  latest.current = { place, follow, anchorRef, menuRef, focusBackRef };
  const mode = typeof follow === 'string' ? follow : 'close';

  useLayoutEffect(() => {
    if (!open) {
      setStyle(null);
      return;
    }
    const update = () => {
      const { anchorRef: anchor, menuRef: menu, place: compute } = latest.current;
      const box = anchor.current?.getBoundingClientRect();
      if (box) setStyle(compute(box, menu.current));
    };
    update();
    if (mode === 'none') return;
    if (mode === 'close') {
      const onResize = () => {
        const current = latest.current.follow;
        if (typeof current === 'object') current.close();
      };
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }
    // Capture: a scroll of any ancestor arrives too. With `track` the menu's own list is left out.
    const onScroll = (event: Event) => {
      if (mode === 'track-all' || !latest.current.menuRef.current?.contains(event.target as Node)) update();
    };
    window.addEventListener('resize', update);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', onScroll, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, ...deps]);

  // A field marked `data-autofocus` takes the focus once the menu is placed,
  // once per opening: React's `autoFocus` fires while the menu is still hidden
  // to be measured, and a hidden field cannot take the focus. When the menu
  // closes with the focus gone with it (to `body`), it goes back to the control
  // — where it stayed before the menu took it.
  const placed = open && style !== null;
  const tookFocus = useRef(false);
  useLayoutEffect(() => {
    if (placed) {
      const field = latest.current.menuRef.current?.querySelector<HTMLElement>('[data-autofocus]');
      if (field) {
        field.focus();
        tookFocus.current = true;
      }
      return;
    }
    if (!tookFocus.current) return;
    tookFocus.current = false;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const target = (latest.current.focusBackRef ?? latest.current.anchorRef).current;
    (target?.matches(FOCUSABLE) ? target : target?.querySelector<HTMLElement>(FOCUSABLE))?.focus();
  }, [placed]);

  return open ? style : null;
}
