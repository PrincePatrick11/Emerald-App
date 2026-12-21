import { findEntry, useEntryStore } from '../store/entryStore';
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
 * An entry in edit mode: new and never confirmed, or its saved state differs
 * from how it was when "Edit" was pressed (`editIsDirty`). Read on every save
 * of the entry, so the dot comes with the autosave a moment after typing.
 */
export function useEntryUnsaved(view: ActiveView): boolean {
  const editing = view.type === 'entry' && view.mode === 'edit' && !!view.id;
  const isNew = !!view.isNew;
  return useEntryStore((s) => {
    // A deleted entry has nothing left to save.
    if (!editing || !findEntry(s.entries, view.id!)) return false;
    if (isNew) return true;
    const baseline = baselines.get(baselineKey('entry', view.id!));
    return !!baseline && editIsDirty(baseline.stored(), baseline, false);
  });
}

/** A page that saves only with "Done" (block, template, language): a draft is kept only while it differs. */
export function useDraftUnsaved<T>(store: DraftStore<T>, id: string | undefined, edits = true): boolean {
  return store((s) => edits && !!id && id in s.drafts);
}
