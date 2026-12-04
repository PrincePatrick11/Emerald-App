import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { isMacOS } from '../../../lib/platform';
import { moveTab } from '../../../store/tabStore';
import { SHIFT_TRANSITION, TAB_DRAG_THRESHOLD_PX, clampDrag, reorderIndex, shiftOf, type Slot } from './tabPointer';
import { endDock, moveDock, startDock } from './tabDock';

/** How far beyond its strip, up or down, a pill has to be pulled to leave it and dock elsewhere. */
const UNDOCK_PX = 16;

interface Drag {
  id: string;
  pointerId: number;
  startX: number;
  /** Pulled out of the strip: it docks (`tabDock`), the row no longer reorders. */
  docking: boolean;
  startScroll: number;
  /** The pills of the dragged one's group — pinned or not; a tab moves only among them. */
  items: HTMLElement[];
  slots: Slot[];
  /** Where the group starts in the row. */
  offset: number;
  from: number;
  to: number;
  /** Past the threshold: a drag, not a click. */
  active: boolean;
}

/** The dragged pill, dropped, waiting for the row's new order to render. */
interface PendingDrop {
  el: HTMLElement;
  items: HTMLElement[];
  /** Where it was drawn when released, in window coordinates. */
  left: number;
}

/** How long the dropped pill keeps its raised look at most — `transitionend` may never come. */
const GLIDE_MS = 300;

function clearStyles(el: HTMLElement): void {
  el.style.transform = '';
  el.style.transition = '';
  el.style.zIndex = '';
}

/**
 * The click that ends a drag selects nothing — as the click ending a rail dashboard drag opens nothing.
 * Whether the browser sends it at all depends on whether the dropped pill's
 * node moved, so it is caught once in the capture phase, right after release.
 */
function swallowNextClick(): void {
  const swallow = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}

/**
 * Reordering the tab pills by dragging, without a library, each within its
 * group (pinned or not, `data-pinned`): the pressed pill follows the pointer
 * once it has moved `TAB_DRAG_THRESHOLD_PX`, the others move
 * aside by CSS transform, and on release the new order is committed
 * (`moveTab`) and the pill settles into its place. Below the threshold the
 * press stays a click. Nothing renders while dragging — the pills are moved in
 * the DOM directly. The window listeners live from press to release only.
 *
 * The click that ends a drag selects nothing (`swallowNextClick`).
 *
 * Pulled up or down out of the strip, the pill leaves it: the row settles
 * back, and the drag goes on as a dock (`tabDock`) — into another strip, into
 * an area, or onto an area's edge to split it. Escape cancels it.
 *
 * `order` is the rendered order: a change while dragging (a tab opened or
 * closed by keyboard) cancels the drag; the change the drop itself made
 * settles the dropped pill.
 */
export function useTabReorder(listRef: RefObject<HTMLUListElement | null>, order: readonly string[]) {
  const drag = useRef<Drag | null>(null);
  const pendingDrop = useRef<PendingDrop | null>(null);
  const glideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The pill still gliding into place after a drop. */
  const gliding = useRef<HTMLElement | null>(null);

  const listeners = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void } | null>(null);
  /** Escape cancels a drag: the row settles back, a dock lands nowhere. */
  const cancel = useRef<() => void>(() => {});
  const onKey = useRef((e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !drag.current?.active) return;
    e.preventDefault();
    e.stopPropagation();
    cancel.current();
  }).current;

  const detach = useCallback(() => {
    if (!listeners.current) return;
    window.removeEventListener('pointermove', listeners.current.move);
    window.removeEventListener('pointerup', listeners.current.up);
    window.removeEventListener('pointercancel', listeners.current.up);
    window.removeEventListener('keydown', onKey, true);
    listeners.current = null;
  }, [onKey]);

  /** Lets the dropped pill glide from where it was released into its new place. */
  const startGlide = useCallback(({ el, items, left }: PendingDrop) => {
    for (const item of items) if (item !== el) clearStyles(item);
    el.style.transition = 'none';
    el.style.transform = '';
    const natural = el.getBoundingClientRect().left;
    el.style.transform = `translateX(${left - natural}px)`;
    void el.offsetWidth; // the start position takes effect before the transition
    el.style.transition = SHIFT_TRANSITION;
    el.style.transform = '';
    clearTimeout(glideTimer.current);
    gliding.current = el;
    glideTimer.current = setTimeout(() => {
      clearStyles(el);
      gliding.current = null;
    }, GLIDE_MS);
  }, []);

  /** A new press ends the previous drop's glide at once, or its timer would undo the new drag's styles. */
  const endGlide = useCallback(() => {
    clearTimeout(glideTimer.current);
    if (gliding.current) clearStyles(gliding.current);
    gliding.current = null;
  }, []);

  /** The row changed under the drag: drop it at once, without a glide. */
  const abortDrag = useCallback(() => {
    detach();
    const current = drag.current;
    drag.current = null;
    if (current) for (const item of current.items) clearStyles(item);
    if (current?.docking) endDock(false);
  }, [detach]);
  cancel.current = abortDrag;

  /** Release (or `pointercancel`): commit the new place and let the pill settle into it. */
  const end = useCallback((cancelled: boolean) => {
    const d = drag.current;
    if (!d) return;
    detach();
    drag.current = null;
    if (!d.active) return;
    swallowNextClick();
    if (d.docking) {
      endDock(!cancelled);
      return;
    }
    const el = d.items[d.from];
    const pending: PendingDrop = { el, items: d.items, left: el.getBoundingClientRect().left };
    if (cancelled || d.to === d.from) {
      startGlide(pending);
      return;
    }
    pendingDrop.current = pending;
    moveTab(d.id, d.offset + d.to);
  }, [detach, startGlide]);

  const onUp = useCallback((e: PointerEvent) => {
    if (drag.current && e.pointerId === drag.current.pointerId) end(e.type === 'pointercancel');
  }, [end]);

  const onMove = useCallback((e: PointerEvent) => {
    const d = drag.current;
    const list = listRef.current;
    if (!d || !list || e.pointerId !== d.pointerId) return;
    // The release went missing (focus taken away mid-press): end here instead
    // of letting the pill follow a pointer whose button is up.
    if ((e.buttons & 1) === 0) {
      end(false);
      return;
    }
    if (d.docking) {
      moveDock(e.clientX, e.clientY);
      return;
    }
    let dx = e.clientX - d.startX + (list.scrollLeft - d.startScroll);
    const row = list.getBoundingClientRect();
    if (e.clientY < row.top - UNDOCK_PX || e.clientY > row.bottom + UNDOCK_PX) {
      // Out of the strip: the row settles back, the pill docks.
      d.active = true;
      d.docking = true;
      for (const item of d.items) clearStyles(item);
      const el = d.items[d.from];
      startDock(d.id, el.getAttribute('aria-label') || el.textContent?.trim() || '', e.clientX, e.clientY);
      return;
    }
    if (!d.active) {
      if (Math.abs(dx) < TAB_DRAG_THRESHOLD_PX) return;
      d.active = true;
      for (const item of d.items) item.style.transition = SHIFT_TRANSITION;
      const el = d.items[d.from];
      el.style.transition = 'none';
      el.style.zIndex = '1';
    }
    dx = clampDrag(d.slots, d.from, dx);
    d.items[d.from].style.transform = `translateX(${dx}px) scale(1.005)`;
    const to = reorderIndex(d.slots, d.from, dx);
    if (to === d.to) return;
    d.to = to;
    d.items.forEach((item, index) => {
      if (index === d.from) return;
      const shift = shiftOf(d.slots, index, d.from, to);
      item.style.transform = shift ? `translateX(${shift}px)` : '';
    });
  }, [listRef, end]);

  const onPointerDown = useCallback((id: string, e: ReactPointerEvent<HTMLElement>) => {
    const list = listRef.current;
    // Ctrl+click on macOS opens the tab's menu; it is no drag.
    if (!list || e.button !== 0 || !e.isPrimary || (isMacOS && e.ctrlKey)) return;
    if ((e.target as Element).closest('.tab-close')) return;
    const row = Array.from(list.children).filter((el): el is HTMLElement => el instanceof HTMLElement && !!el.dataset.tabId);
    const pressed = row.find((el) => el.dataset.tabId === id);
    if (!pressed) return;
    // Pinned tabs move among the pinned ones, the others among the others.
    const items = row.filter((el) => (el.dataset.pinned === 'true') === (pressed.dataset.pinned === 'true'));
    const from = items.indexOf(pressed);
    const offset = row.indexOf(items[0]);
    abortDrag();
    endGlide();
    drag.current = {
      id, pointerId: e.pointerId, startX: e.clientX, docking: false, startScroll: list.scrollLeft, items,
      slots: items.map((el) => ({ left: el.offsetLeft, width: el.offsetWidth })), offset, from, to: from, active: false,
    };
    listeners.current = { move: onMove, up: onUp };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey, true);
  }, [listRef, abortDrag, endGlide, onMove, onUp, onKey]);

  useLayoutEffect(() => {
    // Someone else changed the row mid-drag: the measured places no longer
    // hold. A dock measures nothing in the row — it goes on.
    if (drag.current && !drag.current.docking) abortDrag();
    const pending = pendingDrop.current;
    pendingDrop.current = null;
    if (pending) startGlide(pending);
  }, [order, abortDrag, startGlide]);

  useEffect(() => () => {
    abortDrag();
    clearTimeout(glideTimer.current);
  }, [abortDrag]);

  return onPointerDown;
}
