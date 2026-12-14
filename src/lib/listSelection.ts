/**
 * A list's multi-selection as the file managers have it: a click toggles one
 * item, Shift + click takes every item between the last one clicked (the
 * anchor) and this one, in the order the list shows them. Pure, for the hook
 * (`useListSelection`) and its tests.
 */

/** How a click on an item changes the selection. */
export type SelectGesture = 'toggle' | 'range';

/** The gesture of a click: Shift picks a range, everything else toggles. */
export function gestureOf(event: { shiftKey: boolean }): SelectGesture {
  return event.shiftKey ? 'range' : 'toggle';
}

/** Does a click ask for the selection rather than opening the item — Ctrl/⌘ or Shift held? */
export function isSelectClick(event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): boolean {
  return event.ctrlKey || event.metaKey || event.shiftKey;
}

/**
 * The selection after a click on `key`. `order` is the list as shown; a range
 * whose anchor is no longer shown (filtered away) toggles `key` alone. A range
 * adds to the selection, as in Explorer with Ctrl+Shift — nothing selected
 * before is dropped by it.
 */
export function selectAfterClick(
  selected: ReadonlySet<string>,
  key: string,
  gesture: SelectGesture,
  anchor: string | null,
  order: readonly string[],
): Set<string> {
  const next = new Set(selected);
  if (gesture === 'range' && anchor !== null && anchor !== key) {
    const from = order.indexOf(anchor);
    const to = order.indexOf(key);
    if (from !== -1 && to !== -1) {
      const [start, end] = from < to ? [from, to] : [to, from];
      for (const k of order.slice(start, end + 1)) next.add(k);
      return next;
    }
  }
  if (next.has(key)) next.delete(key); else next.add(key);
  return next;
}

/** The selection without what no longer exists — the same set while nothing went. */
export function pruneSelection(selected: ReadonlySet<string>, existing: ReadonlySet<string>): ReadonlySet<string> {
  for (const key of selected) {
    if (!existing.has(key)) return new Set([...selected].filter((k) => existing.has(k)));
  }
  return selected;
}
