import { useCallback, useState } from 'react';

/**
 * The question before a dialog with unsaved changes lets go of them: closing,
 * Escape, Cancel — and whatever else leaves the dialog (opening another task
 * in it, following a link) — go through `guard(action)`. Without changes the
 * action runs at once; with changes it waits until `discard` (then it runs)
 * or `keep` (then it is dropped). `EditDialogFooter`'s `discard` shows the
 * question; `close` is what the `Modal`'s `onClose` takes: a second Escape or
 * X while the question stands keeps editing instead of closing.
 */
export function useDiscardGuard(dirty: boolean, onClose: () => void) {
  const [pending, setPending] = useState<(() => void) | null>(null);

  const guard = useCallback((action: () => void) => {
    if (dirty) setPending(() => action);
    else action();
  }, [dirty]);

  const keep = useCallback(() => setPending(null), []);
  const discard = useCallback(() => {
    const action = pending;
    setPending(null);
    action?.();
  }, [pending]);

  const asking = pending !== null;
  const close = useCallback(() => {
    if (asking) keep();
    else guard(onClose);
  }, [asking, keep, guard, onClose]);

  return { guard, close, question: asking ? { onKeep: keep, onDiscard: discard } : undefined };
}
