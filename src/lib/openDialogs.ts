/**
 * The open dialogs that hold changes until "Save" (`useDiscardGuard`: task,
 * picture, category, symbol, New symbol). What closes everything at once — the window, a
 * vault switch (`resolveOpenEdits`) — asks through them, or their changes
 * would go without a word.
 */
interface OpenDialog {
  isDirty: () => boolean;
  /** Shows the dialog's own question; `true` once its changes may go, `false` for "Keep editing". */
  ask: () => Promise<boolean>;
  /** Answers its open question with "Keep editing", if one is waited for. */
  keep: () => void;
}

const dialogs = new Set<OpenDialog>();

/** A mounted dialog; the returned function takes it off again. */
export function registerOpenDialog(dialog: OpenDialog): () => void {
  dialogs.add(dialog);
  return () => { dialogs.delete(dialog); };
}

export const hasDirtyDialog = (): boolean => [...dialogs].some((dialog) => dialog.isDirty());

/** What asked and still waits is told "Keep editing" and drops its plan: the vault is about to lock itself. */
export const keepOpenDialogs = (): void => dialogs.forEach((dialog) => dialog.keep());

/** Asks each dialog with changes, the topmost first. `false` as soon as one is kept. */
export async function resolveOpenDialogs(): Promise<boolean> {
  for (const dialog of [...dialogs].reverse()) {
    if (dialogs.has(dialog) && dialog.isDirty() && !(await dialog.ask())) return false;
  }
  return true;
}
