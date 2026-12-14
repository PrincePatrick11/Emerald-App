/**
 * Where an entry opens, and the entries by view. An entry has no type:
 * it opens on the one entry page (`{ type: 'entry' }`) inside the view
 * it was clicked in — and in the start view when it comes from elsewhere
 * (link chip, search, tags, images, tasks).
 *
 * Import rule: imports no store; pure functions over what callers pass.
 */
import { mainSection, viewEntries } from '../lib/views';
import type { ActiveView, Category, View, Entry, LinkTargetKind, Tag } from '../types';

/**
 * The page of entry `id`, shown in view `view` (the start view by default).
 * Without `mode` it opens as the vault's settings say ("Open entries",
 * applied where it is shown — `withEntryOpenMode` in `tabStore`); `'view'`
 * where it has to be read — after Done or Cancel, or a locked entry.
 */
export function entryView(id: string, savedView?: string, mode?: 'view' | 'edit'): ActiveView {
  const view: ActiveView = savedView ? { type: 'entry', id, savedView } : { type: 'entry', id };
  return mode ? { ...view, mode } : view;
}

/** The view a link target opens in — the tasks, or the entry page in the start view. */
export function viewOfLinkTarget(kind: LinkTargetKind | string, id: string): ActiveView {
  return kind === 'task' ? { type: 'tasks', id, mode: 'view' } : entryView(id);
}

/**
 * One result per list of entries and view: every view that shows a
 * view filters and sorts once per change, and gets the same array back as
 * long as neither the entries, the view nor the category or tag list changed — zustand needs stable snapshots, and a list should
 * not re-render for nothing.
 */
const viewCache = new WeakMap<readonly Entry[], WeakMap<View, { categories: readonly Category[]; tags: readonly Tag[]; result: Entry[] }>>();

const EMPTY: Entry[] = [];

/**
 * The entries a view shows, in its order — the same array until entries,
 * view or the live categories or tags change (one in the trash no longer
 * lets its entries pass a filter on it).
 */
export function entriesOfView(
  entries: readonly Entry[],
  savedView: View | undefined,
  categories: readonly Category[],
  tags: readonly Tag[],
): Entry[] {
  if (!savedView) return EMPTY;
  let inner = viewCache.get(entries);
  if (!inner) {
    inner = new WeakMap();
    viewCache.set(entries, inner);
  }
  const cached = inner.get(savedView);
  if (cached && cached.categories === categories && cached.tags === tags) return cached.result;
  // The first section is the one a view shows for now.
  const result = viewEntries(entries, mainSection(savedView), {
    categories: new Set(categories.map((c) => c.id)),
    tags: new Set(tags.map((tag) => tag.id)),
  });
  inner.set(savedView, { categories, tags, result });
  return result;
}
