import { viewSort, sortFromMode, sortModeOf, DEFAULT_DISPLAY, mainSection, withMainSection } from '../lib/views';
import { useViewStore } from '../store/viewStore';
import type { ListPrefs } from '../store/uiStore';
import type { View } from '../types';

/**
 * A view's view, sorting and grouping as the toolbar speaks them, read
 * from and written to its (first) section — so they survive a restart and travel with
 * the backup. `dateField` is the date the date sort compares when the
 * view sorted by title until now.
 */
export function useViewPrefs(
  savedView: View | undefined,
  dateField: 'created' | 'updated',
): [ListPrefs, (patch: Partial<ListPrefs>) => void] {
  const updateView = useViewStore((s) => s.updateView);
  const section = savedView && mainSection(savedView);
  const display = section?.display ?? DEFAULT_DISPLAY;
  const sort = viewSort(section);
  const prefs: ListPrefs = { view: display.view, grouping: display.grouping, sort: sortModeOf(sort) };

  const setPrefs = (patch: Partial<ListPrefs>) => {
    if (!savedView) return;
    // A view groups by category or not at all; it never offers `due`.
    const grouping = patch.grouping === 'grouped' || patch.grouping === 'flat' ? patch.grouping : display.grouping;
    void updateView(savedView.id, {
      sections: withMainSection(savedView, {
        display: { ...display, view: patch.view ?? display.view, grouping },
        sort: patch.sort ? sortFromMode(patch.sort, sort, dateField) : sort,
      }),
    }).catch((e: unknown) => console.error('[useViewPrefs] saving failed:', e));
  };

  return [prefs, setPrefs];
}
