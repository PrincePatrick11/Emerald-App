/**
 * Where an entry opens, and the entries by view. An entry has no type:
 * it opens on the one entry page (`{ type: 'entry' }`) inside the view
 * it was clicked in — and in the start view when it comes from elsewhere
 * (link chip, search, tags, images, tasks).
 *
 * Import rule: imports no store; pure functions over what callers pass.
 */
import { entrySections, viewEntries, viewEntriesOfSections, type LiveIds, type ValueScope } from '../lib/views';
import { blockValueCatalog, isSeenGroup, offersByKey, withheldValueKeys } from '../lib/blocks/blockTypes';
import type { BlockValueGroup, BlockValueOffer, SeenOffer, ValueOfferContext } from '../lib/blocks/blockType';
import { entryBlockValues } from '../lib/blocks/entrySummary';
import { localIsoDay } from '../lib/helpers';
import type { ActiveView, Category, EntrySection, View, Entry, LinkTargetKind, Tag } from '../types';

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

/** The page of task `id`: to read, unless `mode` says otherwise. */
export function taskView(id: string, mode: 'view' | 'edit' = 'view'): ActiveView {
  return { type: 'tasks', id, mode };
}

/** The view a link target opens in — the task's page, or the entry page in the start view. */
export function viewOfLinkTarget(kind: LinkTargetKind | string, id: string): ActiveView {
  return kind === 'task' ? taskView(id) : entryView(id);
}

/** What views can filter and sort by: by block, by key, and by key with its block (to name it "Sigil › Loaded"). */
export interface ValueCatalog {
  groups: BlockValueGroup[];
  offers: Map<string, BlockValueOffer>;
  refs: Map<string, { group: BlockValueGroup; offer: BlockValueOffer }>;
}

/** What the entries' blocks bring along (`BlockFieldValue.offer`), merged into groups — once per list of entries. */
const seenCache = new WeakMap<readonly Entry[], { groups: BlockValueGroup[]; sig: string }>();

function seenGroupsOf(entries: readonly Entry[]): { groups: BlockValueGroup[]; sig: string } {
  let hit = seenCache.get(entries);
  if (!hit) {
    // Offers do not depend on the day; `today` only feeds the summary's cache.
    const today = localIsoDay();
    const seen: SeenOffer[] = entries.flatMap((entry) => entryBlockValues(entry, today)
      .flatMap(({ blockType, offer }) => (offer ? [{ type: blockType, offer }] : [])));
    const groups = blockValueCatalog({ definitions: [], seen }).filter((g) => seen.length > 0 && isSeenGroup(g));
    // Merged, it is a few lines per distinct value, however many entries hold it.
    hit = { groups, sig: JSON.stringify(groups) };
    seenCache.set(entries, hit);
  }
  return hit;
}

/**
 * The last catalog per list of custom blocks, with what the entries brought
 * along: a list of entries that brings the same keeps the same catalog, so an
 * edit elsewhere does not re-draw every menu.
 */
const catalogCache = new WeakMap<ValueOfferContext['definitions'], { sig: string; catalog: ValueCatalog }>();

/**
 * What views can filter and sort by (`blockValueCatalog`): what the types and
 * the custom blocks offer, and what the entries' blocks bring along — fields
 * of no custom block, and the fields of copies whose custom block is not
 * here, offered by the entries holding them (not where the vault's own
 * catalog names or holds back the key). The same object while neither changes.
 */
export function valueCatalogOf(definitions: ValueOfferContext['definitions'], entries: readonly Entry[]): ValueCatalog {
  const seen = seenGroupsOf(entries);
  const hit = catalogCache.get(definitions);
  if (hit && hit.sig === seen.sig) return hit.catalog;
  const own = blockValueCatalog({ definitions });
  // What the entries bring along of a key the vault's own catalog names or holds back stays out (a custom block's copies).
  const named = new Set([...own.flatMap((g) => g.offers.map((o) => o.key)), ...withheldValueKeys({ definitions })]);
  const brought = seen.groups
    .map((g) => ({ ...g, offers: g.offers.filter((o) => !named.has(o.key)) }))
    .filter((g) => g.offers.length > 0);
  const groups = [...own, ...brought];
  const refs = offersByKey(groups);
  const offers = new Map([...refs].map(([key, { offer }]) => [key, offer]));
  const catalog = { groups, offers, refs };
  catalogCache.set(definitions, { sig: seen.sig, catalog });
  return catalog;
}

/**
 * One result per list of entries and view: every view that shows a
 * view filters and sorts once per change, and gets the same array back as
 * long as neither the entries, the view, the category or tag list, the custom
 * blocks nor the day changed — zustand needs stable snapshots, and a list should
 * not re-render for nothing.
 */
interface CachedView {
  categories: readonly Category[];
  tags: readonly Tag[];
  definitions: ValueOfferContext['definitions'];
  today: string;
  result: Entry[];
}
const viewCache = new WeakMap<readonly Entry[], WeakMap<object, CachedView>>();

const EMPTY: Entry[] = [];

/** One result per list of entries and key (a view, a section) while categories, tags, custom blocks and the day stay. */
function cached(
  entries: readonly Entry[],
  key: object,
  categories: readonly Category[],
  tags: readonly Tag[],
  definitions: ValueOfferContext['definitions'],
  compute: (live: LiveIds) => Entry[],
): Entry[] {
  let inner = viewCache.get(entries);
  if (!inner) {
    inner = new WeakMap();
    viewCache.set(entries, inner);
  }
  const today = localIsoDay();
  const hit = inner.get(key);
  if (hit && hit.categories === categories && hit.tags === tags && hit.definitions === definitions && hit.today === today) {
    return hit.result;
  }
  const result = compute({
    categories: new Set(categories.map((c) => c.id)),
    tags: new Set(tags.map((tag) => tag.id)),
    values: valueScope(entries, definitions, today),
  });
  inner.set(key, { categories, tags, definitions, today, result });
  return result;
}

/**
 * The entries a view shows, in its order — the same array until entries,
 * view, the live categories or tags (one in the trash no longer lets its
 * entries pass a filter on it), the custom blocks (what is offered to filter
 * by) or the day change. While the contents still load after the start, an
 * entry without its content has no block values yet; the list follows as
 * they come, since each load gives a new list of entries. A page of several
 * sections: the entries of all its entry sections, each once
 * (`viewEntriesOfSections`).
 */
export function entriesOfView(
  entries: readonly Entry[],
  savedView: View | undefined,
  categories: readonly Category[],
  tags: readonly Tag[],
  definitions: ValueOfferContext['definitions'],
): Entry[] {
  if (!savedView) return EMPTY;
  return cached(entries, savedView, categories, tags, definitions, (live) => viewEntriesOfSections(entries, entrySections(savedView), live));
}

/** The entries one section of a page shows, in its order — cached like `entriesOfView`. */
export function entriesOfSection(
  entries: readonly Entry[],
  section: EntrySection,
  categories: readonly Category[],
  tags: readonly Tag[],
  definitions: ValueOfferContext['definitions'],
): Entry[] {
  return cached(entries, section, categories, tags, definitions, (live) => viewEntries(entries, section, live));
}

/** What the conditions and sorts on block values need: the catalog, today, and the entries' titles to sort links by. */
export function valueScope(entries: readonly Entry[], definitions: ValueOfferContext['definitions'], today = localIsoDay()): ValueScope {
  let titles: Map<string, string> | null = null;
  return {
    offers: valueCatalogOf(definitions, entries).offers,
    today,
    // Made only when a sort asks: a link to a task keeps the name stored with it.
    titleOf: (link) => {
      if (link.targetKind !== 'entry') return undefined;
      titles ??= new Map(entries.map((e) => [e.id, e.title]));
      return titles.get(link.id);
    },
  };
}
