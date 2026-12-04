/**
 * What a click, a drag or a key on a tab pill means — the click rule, the keys
 * that open its menu, the drag geometry and its transition, kept free of the
 * DOM so it can be tested.
 */

/**
 * How far the pointer travels sideways before a press on a pill becomes a
 * drag. 3px, one less than the app's `DRAG_THRESHOLD_PX` (`lib/pointerDrag.ts`):
 * a pill is short and only moves sideways, so the drag starts as soon as the
 * pointer clearly leaves the click.
 */
export const TAB_DRAG_THRESHOLD_PX = 3;

/**
 * How the tabs move out of the way and the dropped one settles: about as long
 * as the spring the other reorderable lists use (`REORDER_SPRING`, critically
 * damped, settled after some 230 ms), with an ease-out that ends as softly.
 */
export const SHIFT_TRANSITION = 'transform 230ms cubic-bezier(0.22, 1, 0.36, 1)';

export type PillAction = 'select' | 'close' | 'none';

/** The keys that open a tab's menu from the keyboard: the context-menu key and Shift+F10. */
export function opensMenu(key: string, shiftKey: boolean): boolean {
  return key === 'ContextMenu' || (key === 'F10' && shiftKey);
}

/**
 * A click on a pill. The whole pill selects its tab — padding and the gap
 * before the close button included, which once swallowed the click — except the
 * close button, which closes. The middle button closes anywhere on the pill —
 * except on a pinned one, which only its menu closes.
 */
export function pillClickAction(button: number, onCloseButton: boolean, pinned: boolean): PillAction {
  if (button === 1) return pinned ? 'none' : 'close';
  if (button !== 0) return 'none';
  return onCloseButton ? 'close' : 'select';
}

/** Where a pill sits in the row, relative to the row's content. */
export interface Slot {
  left: number;
  width: number;
}

/**
 * The position the dragged pill `from` takes when moved by `dx`: it passes a
 * neighbour once its leading edge crosses that neighbour's centre.
 */
export function reorderIndex(slots: readonly Slot[], from: number, dx: number): number {
  const self = slots[from];
  const left = self.left + dx;
  const right = left + self.width;
  const centre = (slot: Slot) => slot.left + slot.width / 2;
  let to = from;
  if (dx > 0) {
    while (to + 1 < slots.length && right > centre(slots[to + 1])) to++;
  } else if (dx < 0) {
    while (to > 0 && left < centre(slots[to - 1])) to--;
  }
  return to;
}

/**
 * How far pill `index` moves aside while the dragged pill `from` sits at `to`:
 * by the dragged pill's width plus the gap, towards the place it left.
 */
export function shiftOf(slots: readonly Slot[], index: number, from: number, to: number): number {
  if (index === from) return 0;
  const gap = slots.length > 1 ? slots[1].left - slots[0].left - slots[0].width : 0;
  const step = slots[from].width + gap;
  if (from < to && index > from && index <= to) return -step;
  if (to < from && index >= to && index < from) return step;
  return 0;
}

/** How far the dragged pill may go: not past either end of the row. */
export function clampDrag(slots: readonly Slot[], from: number, dx: number): number {
  const first = slots[0];
  const last = slots[slots.length - 1];
  const self = slots[from];
  const min = first.left - self.left;
  const max = last.left + last.width - (self.left + self.width);
  return Math.max(min, Math.min(max, dx));
}
