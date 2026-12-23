import { useCallback, useEffect, useRef, useState } from 'react';
import { registerOpenDialog } from '../lib/openDialogs';
import { closeModalsAbove, topModal } from '../components/ui/Modal';

/**
 * The question before a dialog with unsaved changes lets go of them: closing,
 * Escape, Cancel — and whatever else leaves the dialog (opening another task
 * in it, following a link) — go through `guard(action)`. Without changes the
 * action runs at once; with changes it waits until `discard` (then it runs)
 * or `keep` (then it is dropped). `EditDialogFooter`'s `discard` shows the
 * question; `close` is what the `Modal`'s `onClose` takes: a second Escape or
 * X while the question stands keeps editing instead of closing.
 *
 * Closing the app or switching the vault with the dialog open asks the same
 * question (`openDialogs`) and waits for its answer; a window opened
 * over the dialog (the link picker's) closes first, or it would hide the question.
 */
export function useDiscardGuard(dirty: boolean, onClose: () => void) {
  const [pending, setPending] = useState<(() => void) | null>(null);

  const guard = useCallback((action: () => void) => {
    if (dirty) setPending(() => action);
    else action();
  }, [dirty]);

  // Who waits for the answer besides the dialog (`openDialogs`).
  const waiting = useRef<((leave: boolean) => void) | null>(null);
  const answer = useCallback((leave: boolean) => {
    waiting.current?.(leave);
    waiting.current = null;
  }, []);
  const live = useRef({ dirty, onClose });
  live.current = { dirty, onClose };
  useEffect(() => {
    // The dialog's own `Modal`: a child, so its effect has just run.
    const own = topModal();
    const unregister = registerOpenDialog({
      isDirty: () => live.current.dirty,
      ask: () => new Promise((resolve) => {
        // Asked again: whoever asked before stays.
        answer(false);
        waiting.current = resolve;
        closeModalsAbove(own);
        setPending(() => () => live.current.onClose());
      }),
      keep: () => answer(false),
    });
    // Gone while asked — saved after all: nothing is left to lose.
    return () => { unregister(); answer(true); };
  }, [answer]);

  const keep = useCallback(() => {
    setPending(null);
    answer(false);
  }, [answer]);
  const discard = useCallback(() => {
    const action = pending;
    setPending(null);
    action?.();
    answer(true);
  }, [pending, answer]);

  const asking = pending !== null;
  const close = useCallback(() => {
    if (asking) keep();
    else guard(onClose);
  }, [asking, keep, guard, onClose]);

  return { guard, close, question: asking ? { onKeep: keep, onDiscard: discard } : undefined };
}
