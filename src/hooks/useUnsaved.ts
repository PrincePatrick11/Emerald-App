import { findEntry, useEntryStore } from '../store/entryStore';
import { useTaskStore } from '../store/taskStore';
import { baselineKey, baselines, editIsDirty } from '../store/entryEdit';
import type { DraftStore } from '../store/draftStore';
import type { ActiveView } from '../types';

/**
 * Whether a page carries unsaved changes — what the dot beside "Done" and on
 * its tab shows (`UnsavedDot`). The same rules the question before leaving asks
 * (`leaveGuardStore`), as hooks. A view's page, which asks nothing, compares
 * with its baseline: `useViewUnsaved` (`store/viewEdit.ts`).
 */

/**
 * An entry or a task in edit mode: new and never confirmed, or its saved state
 * differs from how it was when "Edit" was pressed (`editIsDirty`). Read on every
 * save of the record, so the dot comes with the autosave a moment after typing.
 */
export function useEditUnsaved(view: ActiveView): boolean {
  const { type, id, isNew } = view;
  const unsaved = (exists: boolean) => {
    // A deleted record has nothing left to save.
    if (!exists) return false;
    if (isNew) return true;
    const baseline = baselines.get(baselineKey(type, id!));
    return !!baseline && editIsDirty(baseline.stored(), baseline, false);
  };
  const editing = view.mode === 'edit' && !!id;
  const entryUnsaved = useEntryStore((s) => editing && type === 'entry' && unsaved(!!findEntry(s.entries, id!)));
  const taskUnsaved = useTaskStore((s) => editing && type === 'tasks' && unsaved(s.tasks.some((task) => task.id === id)));
  return entryUnsaved || taskUnsaved;
}

/** A page that saves only with "Done" (block, template, language): a draft is kept only while it differs. */
export function useDraftUnsaved<T>(store: DraftStore<T>, id: string | undefined, edits = true): boolean {
  return store((s) => edits && !!id && id in s.drafts);
}
