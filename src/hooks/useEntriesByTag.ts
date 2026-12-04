import { useMemo } from 'react';
import { useEntryStore } from '../store/entryStore';
import { useUIStore } from '../store/uiStore';
import { entriesByTag } from '../lib/tagEntries';
import type { Entry } from '../types';

/**
 * `entriesByTag` over the store's entries, in the order chosen for the
 * entries under a tag (`tagEntriesPrefs`). The Tags collection and the tag
 * window read the same map, so both list the same entries the same way.
 */
export function useEntriesByTag(): ReadonlyMap<string, Entry[]> {
  const entries = useEntryStore((s) => s.entries);
  const sort = useUIStore((s) => s.tagEntriesPrefs.sort);
  return useMemo(() => entriesByTag(entries, sort), [entries, sort]);
}
