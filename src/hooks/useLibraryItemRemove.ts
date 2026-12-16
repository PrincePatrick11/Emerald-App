import { useTranslation } from 'react-i18next';
import { generateId } from '../lib/helpers';
import { areasShowing, setAreaView } from '../store/tabStore';
import { useUndoStore } from '../store/undoStore';
import { reportSaveError } from '../store/saveNoticeStore';

interface Options {
  /** The library view the page belongs to. */
  viewType: 'blocks' | 'templates' | 'lexicon';
  remove: (id: string) => Promise<unknown>;
  /** Deletes for good what `remove` put in the trash: what "Cancel" does to a page that was just created. */
  discard: (id: string) => Promise<unknown>;
  restore: (id: string) => Promise<unknown>;
  /** Only once the delete worked: nothing is lost if it fails. */
  clearDraft?: (id: string) => void;
  undoKey: string;
  logTag: string;
}

/**
 * Moving an item of a library view to the trash, without a question and with
 * undo — or, called with `discard`, deleted for good without a notice: for a
 * page just created with "New" that "Cancel" throws away, which was never
 * really there. Back to the list only if its page is still open: whoever
 * discarded via the question on leaving has meanwhile gone elsewhere and
 * stays there.
 */
export function useLibraryItemRemove({ viewType, remove, discard, restore, clearDraft, undoKey, logTag }: Options) {
  const { t } = useTranslation();
  return async (id: string, discarding = false): Promise<void> => {
    try {
      // Through the trash first: that is what takes it out of the store's active list.
      await remove(id);
    } catch (err) {
      console.error(`[${logTag}] deleting failed:`, err);
      return;
    }
    if (discarding) {
      try {
        await discard(id);
      } catch (err) {
        // It is in the trash already: the draft goes with it, and the failure is said.
        clearDraft?.(id);
        reportSaveError(err, `[${logTag}] deleting for good`);
        return;
      }
    }
    clearDraft?.(id);
    // Every area showing it goes back to the list.
    for (const areaId of areasShowing((view) => view.type === viewType && view.id === id)) setAreaView(areaId, { type: viewType });
    if (discarding) return;
    useUndoStore.getState().push({ id: generateId(), description: t(undoKey), undo: async () => { await restore(id); } });
  };
}
