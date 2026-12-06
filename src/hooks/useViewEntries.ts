import { useEntryStore } from '../store/entryStore';
import { viewById, useViewStore } from '../store/viewStore';
import { useCategoryStore } from '../store/categoryStore';
import { useTagStore } from '../store/tagStore';
import { entriesOfView } from '../store/entryViews';
import type { View, Entry } from '../types';

/** A live view by ID (the built-ins' IDs are their keys) — `undefined` if it is gone. */
function useView(id: string | undefined): View | undefined {
  return useViewStore((s) => viewById(s.savedViews, id));
}

/** The entries a view shows, in its order. Empty if the view is gone. */
export function useViewEntries(id: string | undefined): Entry[] {
  const savedView = useView(id);
  const categories = useCategoryStore((s) => s.categories);
  const tags = useTagStore((s) => s.tags);
  return useEntryStore((s) => entriesOfView(s.entries, savedView, categories, tags));
}
