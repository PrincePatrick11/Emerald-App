import { create } from 'zustand';
import { replaceIdsInSections } from '../lib/views';
import type { View } from '../types';

/**
 * The state of the view pages' baselines (`viewEdit.ts`), on its own so the
 * stores that rewrite views' filters (categories, tags) can keep the
 * baselines in step without loading the tabs.
 */
export interface ViewBaseline {
  view: View;
  /** Which view was the start view when the page opened. */
  startId: string | undefined;
}

interface ViewEditState {
  baselines: Readonly<Record<string, ViewBaseline>>;
}

export const useViewEditStore = create<ViewEditState>(() => ({ baselines: {} }));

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
