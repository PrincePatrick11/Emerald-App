import type { SortMode } from '../store/uiStore';
import type { Entry } from '../types';
import { entryDateOf, entryTagIds } from './dashboards';
import { sortItems } from './sortItems';

/** The date the entries under a tag show and sort by. */
export const TAG_ENTRY_DATE = 'updated' as const;

/**
 * Tag ID → the entries carrying it, with the tags their blocks give
 * (`entryTagIds`), each list in `sort` by the date the rows show. A tag no
 * entry carries has no key.
 */
export function entriesByTag(entries: readonly Entry[], sort: SortMode): Map<string, Entry[]> {
  const map = new Map<string, Entry[]>();
  for (const e of entries) {
    for (const tagId of entryTagIds(e)) {
      const list = map.get(tagId);
      if (list) list.push(e);
      else map.set(tagId, [e]);
    }
  }
  for (const [tagId, list] of map) map.set(tagId, sortItems(list, sort, { date: (e) => entryDateOf(e, TAG_ENTRY_DATE) }));
  return map;
}
