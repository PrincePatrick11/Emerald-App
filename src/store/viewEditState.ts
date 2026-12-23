import { create } from 'zustand';
import { replaceIdsInSections, withSection } from '../lib/views';
import type { EntrySection, View } from '../types';

/**
 * The state of the view pages' baselines (`viewEdit.ts`), on its own so the
 * stores that rewrite views' filters (categories, tags) can keep the
 * baselines in step without loading the tabs.
 */
export interface ViewBaseline {
  view: View;
  /** Which view was the start view when the page opened. */
  startId: string | undefined;
  /** The view was just made and not yet confirmed with "Done": Cancel throws it away. */
  isNew?: true;
}

interface ViewEditState {
  baselines: Readonly<Record<string, ViewBaseline>>;
}

export const useViewEditStore = create<ViewEditState>(() => ({ baselines: {} }));

/**
 * A list's toolbar changed the display or sort of view `id`'s section while
 * its page is open: that is no change of the page, so the baseline takes it
 * on — or the page would show one, and Cancel would undo it. `change` works on
 * the baseline's own section: what the page changed there stays the page's.
 * The returned function takes it back, for a change that could not be saved.
 */
export function carryListPrefs(id: string, sectionId: string, change: (section: EntrySection) => Partial<EntrySection>): () => void {
  const before = useViewEditStore.getState().baselines[id];
  const section = before?.view.sections.find((other) => other.id === sectionId);
  if (!section || section.kind !== 'entries') return () => {};
  const carried = { ...before, view: { ...before.view, sections: withSection<'entries'>(before.view, sectionId, change(section)) } };
  const put = (baseline: ViewBaseline) => useViewEditStore.setState((s) => ({ baselines: { ...s.baselines, [id]: baseline } }));
  put(carried);
  return () => { if (useViewEditStore.getState().baselines[id] === carried) put(before); };
}

/**
 * Categories or tags were merged or are gone for good, and the views' filters
 * followed (`replaceIdsInSections`): the baselines follow too, or the page
 * would show changes nobody made and Cancel would write the old IDs back.
 */
export function rebaseViewEdits(key: 'categories' | 'tags', gone: ReadonlySet<string>, to: string | null): void {
  useViewEditStore.setState((s) => {
    let changed = false;
    const baselines = Object.fromEntries(Object.entries(s.baselines).map(([id, baseline]) => {
      const sections = replaceIdsInSections(baseline.view.sections, key, gone, to);
      if (!sections) return [id, baseline];
      changed = true;
      return [id, { ...baseline, view: { ...baseline.view, sections } }];
    }));
    return changed ? { baselines } : s;
  });
}
