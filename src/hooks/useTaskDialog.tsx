import { useCallback, useState, type ReactNode } from 'react';
import type TaskDialogType from '../components/views/TaskDialog';

type TaskDialogComponent = typeof TaskDialogType;

/**
 * The task dialog brings the text editor, so it is loaded when it is first
 * opened, not with what opens it — and shown only once it is there: under a
 * `Suspense` that waited for it, the editor would mount into effects React
 * reconnects, and TipTap's view is gone by then.
 */
const loadTaskDialog = (): Promise<TaskDialogComponent> => import('../components/views/TaskDialog').then((m) => m.default);

/**
 * An existing task in the task dialog, for places outside the Tasks list (an
 * entry's sidebar, the tag window): `open(id)` shows it, `dialog` goes into the
 * caller's tree. A subtask or the parent opened inside the dialog replaces it.
 */
export function useTaskDialog(): { open: (id: string) => void; dialog: ReactNode } {
  const [shown, setShown] = useState<{ id: string; Dialog: TaskDialogComponent } | null>(null);
  const open = useCallback((id: string) => {
    void loadTaskDialog()
      .then((Dialog) => setShown({ id, Dialog }))
      .catch((e: unknown) => console.error('[useTaskDialog] loading the task dialog failed:', e));
  }, []);
  const close = useCallback(() => setShown(null), []);
  const dialog = shown && <shown.Dialog target={{ mode: 'edit', id: shown.id }} onClose={close} onOpenTask={open} />;
  return { open, dialog };
}
