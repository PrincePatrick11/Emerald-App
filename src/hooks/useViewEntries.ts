import { useEntryStore } from '../store/entryStore';
import { viewById, useViewStore } from '../store/viewStore';
import { useCategoryStore } from '../store/categoryStore';
import { useTagStore } from '../store/tagStore';
import { useBlockDefinitionStore } from '../store/blockDefinitionStore';
import { entriesOfSection, entriesOfView } from '../store/entryViews';
import type { EntrySection, View, Entry } from '../types';

/** A live view by ID — `undefined` if it is gone. */
function useView(id: string | undefined): View | undefined {
  return useViewStore((s) => viewById(s.savedViews, id));
}

/** The entries a view shows, in its order. Empty if the view is gone. */
export function useViewEntries(id: string | undefined): Entry[] {
  const savedView = useView(id);
  const categories = useCategoryStore((s) => s.categories);
  const tags = useTagStore((s) => s.tags);
  const definitions = useBlockDefinitionStore((s) => s.definitions);
  return useEntryStore((s) => entriesOfView(s.entries, savedView, categories, tags, definitions));
}

/** The entries one section of a page shows, in its order. */
export function useSectionEntries(section: EntrySection): Entry[] {
  const categories = useCategoryStore((s) => s.categories);
  const tags = useTagStore((s) => s.tags);
  const definitions = useBlockDefinitionStore((s) => s.definitions);
  return useEntryStore((s) => entriesOfSection(s.entries, section, categories, tags, definitions));
}
