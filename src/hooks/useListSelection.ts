import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import { useSessionState } from '../store/sessionStore';
import { gestureOf, isSelectClick, pruneSelection, selectAfterClick } from '../lib/listSelection';

/**
 * A list's selection mode: hidden until asked for — by the head's "Select" or
 * a Ctrl/⌘ or Shift click on an item —, then a click selects instead of
 * opening, Shift + click a range, and "Done" or Escape leaves it and drops the
 * selection. Kept for the session under `key`, like a list's search.
 *
 * `existing` are the keys still there: what went (deleted, another vault)
 * drops out of the selection. `order` is the list as shown, for ranges — the
 * list writes it while it draws (`CollectionList`'s `orderRef`).
 */
export function useListSelection(key: string, existing: readonly string[]) {
  const [active, setActive] = useSessionState(`${key}.selecting`, false);
  const [stored, setSelected] = useSessionState<ReadonlySet<string>>(`${key}.selection`, new Set());
  const anchor = useRef<string | null>(null);
  const orderRef = useRef<string[]>([]);

  const existingSet = useMemo(() => new Set(existing), [existing]);
  const selected = useMemo(() => pruneSelection(stored, existingSet), [stored, existingSet]);

  const finish = () => {
    setActive(false);
    setSelected(new Set());
    anchor.current = null;
  };

  // Escape leaves the mode — unless a field, a menu or a dialog takes it first.
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      if (document.querySelector('.modal-backdrop')) return;
      finish();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active]);

  return {
    active,
    selected,
    /** The head's "Select". */
    start: () => setActive(true),
    finish,
    /**
     * A click on an item: `true` if it went to the selection — in the mode, or
     * a Ctrl/⌘ or Shift click that starts it —, `false` if the item should open.
     */
    click: (itemKey: string, event: MouseEvent): boolean => {
      if (!active && !isSelectClick(event)) return false;
      event.preventDefault();
      setActive(true);
      setSelected((prev) => selectAfterClick(pruneSelection(prev, existingSet), itemKey, gestureOf(event), anchor.current, orderRef.current));
      anchor.current = itemKey;
      return true;
    },
    /** Selects exactly these (the visible hits). */
    selectAll: (keys: readonly string[]) => setSelected(new Set(keys)),
    clear: () => setSelected(new Set()),
    orderRef,
  };
}

export type ListSelection = ReturnType<typeof useListSelection>;
