import { useEffect, useRef } from 'react';
import { useUIStore, type EditActions } from '../store/uiStore';
import { useLeaveGuardStore, withoutLeaveGuard } from '../store/leaveGuardStore';
import { useAreaId } from '../components/layout/areas/AreaContext';

/** What a view registers: its handlers, plus the guard for leaving with changes. */
interface EditHandlers extends EditActions {
  /**
   * What the page is asked with before it is left with changes
   * (`leaveGuardStore`): "Save" calls `onSave`, "Discard" calls `onCancel`.
   */
  guard?: { key: string; title: () => string; isDirty: () => boolean };
}

/**
 * Registers Save/Cancel/Delete of the view for the editing buttons in its head,
 * as long as `active` is true — once for every view that edits, per area it is shown in.
 *
 * The handlers run through a ref: the buttons therefore never call a
 * stale closure, and the effect does not have to re-register on every
 * render.
 *
 * With `guard` the view also registers its guard: whoever leaves the page
 * with changes is asked (`leaveGuardStore`). The buttons themselves do not
 * ask — they are what ends the editing.
 */
export function useEditActions(active: boolean, handlers: EditHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const setEditActions = useUIStore((s) => s.setEditActions);
  const areaId = useAreaId();

  const key = handlers.guard?.key;

  useEffect(() => {
    if (!active) return;
    // Without a guard there is nothing to bypass.
    const unguarded = <T,>(run: () => T | Promise<T>) => (key ? withoutLeaveGuard(key, run) : run());
    setEditActions(areaId, {
      onSave: () => unguarded(() => handlersRef.current.onSave()),
      onCancel: () => unguarded(() => handlersRef.current.onCancel()),
      onDelete: handlersRef.current.onDelete ? () => unguarded(() => handlersRef.current.onDelete?.()) : undefined,
    });
    if (key) {
      useLeaveGuardStore.getState().setGuard(areaId, {
        key,
        title: () => handlersRef.current.guard?.title() ?? '',
        isDirty: () => handlersRef.current.guard?.isDirty() ?? false,
        save: () => handlersRef.current.onSave(),
        discard: () => handlersRef.current.onCancel(),
      });
    }
    return () => {
      setEditActions(areaId, null);
      if (key) useLeaveGuardStore.getState().clearGuard(areaId, key);
    };
  }, [active, key, areaId, setEditActions]);
}
