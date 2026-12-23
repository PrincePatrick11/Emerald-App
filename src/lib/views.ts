/**
 * Views (table `views`): views over entries by filter rules. One
 * rule for "which entries does a view show" — `matchesFilter` — and
 * everything that follows from it: the lists, and which category a new entry
 * there starts in. An entry has no type of its own and belongs to no
 * view: it opens in whichever view it was clicked in.
 *
 * The filters are evaluated in memory: every entry is in the store anyway,
 * and the lists read only from there. That holds for the conditions on
 * block values too — against the concept's "SQLite JSON on `blocks.data`":
 * the moon phase and astrology are calculated and stored nowhere, a link
 * field lives in markup, and what a block offers is its type's to say
 * (`BlockValues.read`); read through the entry summary, which is cached per
 * content and day, every value is treated alike and stays fast.
 *
 * Pure and store-free, like the rest of `lib/` that scripts use.
 */
import type { TFunction } from 'i18next';
import type {
  CollectionSection, EntrySection, SectionCollection, View, ViewDisplay, ViewFilter, ViewSection, ViewSort, Entry,
} from '../types';
import type { SortMode } from '../store/uiStore';
import type { BlockValueOffer } from './blocks/blockType';
import type { LinkTitleOf } from './blocks/blockValue';
import { entryBlockValue } from './blocks/entrySummary';
import {
  compareFieldData, conditionComplete, evaluateTree, isValueKey, parseConditionTree, pruneTree, testCondition, treeConditions,
  type ConditionTree, type ValueCondition,
} from './blocks/valueConditions';
import { asRecord, localIsoDay } from './helpers';
import { UNCATEGORIZED_KEY } from './groupBy';

/** Newest first by the entry's date (`created_at`) — what every view starts with. */
const DEFAULT_SORT = { by: 'created', dir: 'desc' } as const satisfies ViewSort;

/**
 * Only for a `display` that is missing or broken: a fresh vault writes the
 * seeded views' own start values into their rows (`SEED_VIEWS`), and a
 * new view starts with this.
 */
export const DEFAULT_DISPLAY: ViewDisplay = { view: 'list', grouping: 'flat', info: 'long' };

const DISPLAY_VIEWS: readonly ViewDisplay['view'][] = ['list', 'cards', 'cards_wide', 'timeline'];

const MAX_FILTER_IDS = 1000;

function idList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return [...new Set(value.slice(0, MAX_FILTER_IDS).filter((v): v is string => typeof v === 'string' && v !== ''))];
}

function jsonValue(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function jsonObject(raw: unknown): Record<string, unknown> {
  return asRecord(jsonValue(raw));
}

/** A filter from JSON (row or backup): unknown keys and non-ID values drop out. */
export function parseViewFilter(raw: unknown): ViewFilter {
  const value = jsonObject(raw);
  // An empty list stays: a rule whose categories or tags are all gone matches
  // nothing — only a filter without the rule shows everything.
  const next: ViewFilter = {};
  if (Array.isArray(value.categories)) next.categories = idList(value.categories);
  if (Array.isArray(value.tags)) next.tags = idList(value.tags);
  const blocks = parseConditionTree(value.blocks);
  if (blocks) next.blocks = blocks;
  return next;
}

export function parseViewSort(raw: unknown): ViewSort {
  const value = jsonObject(raw);
  const dir = value.dir === 'asc' || value.dir === 'desc' ? value.dir : DEFAULT_SORT.dir;
  if (value.by === 'block' && isValueKey(value.key)) return { by: 'block', key: value.key, dir };
  const by = value.by === 'created' || value.by === 'title' || value.by === 'updated' ? value.by : DEFAULT_SORT.by;
  return { by, dir };
}

export function parseViewDisplay(raw: unknown): ViewDisplay {
  const value = jsonObject(raw);
  return {
    view: DISPLAY_VIEWS.includes(value.view as ViewDisplay['view']) ? value.view as ViewDisplay['view'] : DEFAULT_DISPLAY.view,
    grouping: value.grouping === 'grouped' || value.grouping === 'flat' ? value.grouping : DEFAULT_DISPLAY.grouping,
    info: value.info === 'short' || value.info === 'long' ? value.info : DEFAULT_DISPLAY.info,
  };
}

/** More sections than any page needs; a longer list from a file is cut. */
const MAX_SECTIONS = 50;

/** A fresh section: every entry, newest first by its date, as a list. */
export function newSection(id: string, init: Partial<Omit<EntrySection, 'id' | 'kind'>> = {}): EntrySection {
  return { id, kind: 'entries', title: '', filter: {}, sort: DEFAULT_SORT, display: DEFAULT_DISPLAY, ...init };
}

export const SECTION_COLLECTIONS: readonly SectionCollection[] = ['tasks', 'tags', 'images'];

/** A fresh section showing a collection: as a list, the tasks only those still open. */
export function newCollectionSection(id: string, collection: SectionCollection): CollectionSection {
  return { id, kind: 'collection', title: '', collection, view: 'list', openOnly: true, filter: [] };
}

/** The chip prefixes that carry an ID: a tag's (tasks, pictures) and a category's (tasks). */
export const TAG_CHIP = 'tag:';
export const CATEGORY_CHIP = 'cat:';
/** The chip of tasks without a category: names no category's ID. */
export const NO_CATEGORY_CHIP = CATEGORY_CHIP + UNCATEGORIZED_KEY;

/** A collection section's chosen chips from JSON: strings only, each once. */
function chipValues(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.slice(0, MAX_FILTER_IDS).filter((v): v is string => typeof v === 'string' && v !== '' && v.length <= 200))];
}

/**
 * A collection section's chips with the tag and category IDs in them
 * (`tag:<id>`, `cat:<id>`) carried over to another vault's — `null` drops the
 * chip. "No category" (`cat:__uncategorized__`) names no category and stays.
 * The import's rewrite of a view's filters. Chips by priority and due date,
 * from an earlier 0.2.0 build, go: tasks have neither.
 */
export function mapCollectionChips(
  section: CollectionSection,
  map: { tag: (id: string) => string | null; category: (id: string) => string | null },
): CollectionSection {
  const filter = section.filter.flatMap((value) => {
    if (/^(prio|due):/.test(value)) return [];
    const prefix = [TAG_CHIP, CATEGORY_CHIP].find((p) => value.startsWith(p));
    if (!prefix || value === NO_CATEGORY_CHIP) return [value];
    const id = value.slice(prefix.length);
    const local = prefix === TAG_CHIP ? map.tag(id) : map.category(id);
    return local === null ? [] : [prefix + local];
  });
  return { ...section, filter: [...new Set(filter)] };
}

/**
 * Sections with every category or tag in `gone` replaced by `to` (or dropped)
 * — the in-memory twin of what the database does when one is merged or gone
 * for good (`replaceTagsInViews`, `replaceCategoryInViews`); `null` if none
 * named one. An emptied list stays: the section then shows nothing. For the
 * loaded views and for what a view's page would write back with Cancel.
 */
export function replaceIdsInSections(
  sections: readonly ViewSection[],
  key: 'categories' | 'tags',
  gone: ReadonlySet<string>,
  to: string | null,
): ViewSection[] | null {
  const moved = (id: string) => (gone.has(id) ? to : id);
  let changed = false;
  const next = sections.map((section): ViewSection => {
    if (section.kind === 'collection') {
      const prefix = key === 'tags' ? TAG_CHIP : CATEGORY_CHIP;
      if (!section.filter.some((chip) => chip.startsWith(prefix) && chip !== NO_CATEGORY_CHIP && gone.has(chip.slice(prefix.length)))) return section;
      changed = true;
      return mapCollectionChips(section, key === 'tags' ? { tag: moved, category: (id) => id } : { tag: (id) => id, category: moved });
    }
    const ids = section.filter[key];
    if (!ids?.some((id) => gone.has(id))) return section;
    changed = true;
    return { ...section, filter: { ...section.filter, [key]: [...new Set(ids.map(moved).filter((id): id is string => id !== null))] } };
  });
  return changed ? next : null;
}

/** How many items a section shows on a page of several, before "Show all". */
export const SECTION_LIMIT = 10;

/**
 * The sections from JSON (row or backup). A section of a kind this version
 * does not know drops out; a view left without any gets one that shows every
 * entry, so that a view is never an empty page. A missing or doubled ID is
 * made from the position.
 */
export function parseViewSections(raw: unknown): ViewSection[] {
  const value = jsonValue(raw);
  const list = Array.isArray(value) ? value.slice(0, MAX_SECTIONS) : [];
  const seen = new Set<string>();
  const sections: ViewSection[] = [];
  list.forEach((item, i) => {
    const row = asRecord(item);
    const isCollection = row.kind === 'collection' && SECTION_COLLECTIONS.includes(row.collection as SectionCollection);
    if (row.kind !== 'entries' && !isCollection) return;
    let id = typeof row.id === 'string' && /^[\w-]{1,100}$/.test(row.id) ? row.id : `s${i}`;
    if (seen.has(id)) id = `${id}-${i}`;
    seen.add(id);
    const title = typeof row.title === 'string' ? row.title.slice(0, 200) : '';
    if (isCollection) {
      const collection = row.collection as SectionCollection;
      sections.push({
        id,
        kind: 'collection',
        title,
        collection,
        // The tasks have no cards.
        view: row.view === 'cards' && collection !== 'tasks' ? 'cards' : 'list',
        openOnly: row.openOnly !== false,
        filter: chipValues(row.filter),
      });
      return;
    }
    sections.push({
      id,
      kind: 'entries',
      title,
      filter: parseViewFilter(row.filter),
      sort: parseViewSort(row.sort),
      display: parseViewDisplay(row.display),
    });
  });
  return sections.length ? sections : [newSection('s0')];
}

/** A view's sections that show entries, in their order. */
export function entrySections(savedView: Pick<View, 'sections'>): EntrySection[] {
  return savedView.sections.filter((section): section is EntrySection => section.kind === 'entries');
}

/**
 * The section that speaks for the view's entries where only one can: the
 * first that shows entries. Its sort orders the left list, its first category
 * and tag go to a new entry. `undefined` on a page of collections only.
 */
export function mainSection(savedView: Pick<View, 'sections'>): EntrySection | undefined {
  return entrySections(savedView)[0];
}

/** Is the view a page of several sections — or of a collection alone — rather than the plain list of one selection? */
export function isCompositePage(savedView: Pick<View, 'sections'>): boolean {
  return savedView.sections.length > 1 || savedView.sections[0]?.kind !== 'entries';
}

/** The view's sections with the one of ID `id` changed. */
export function withSection<K extends ViewSection['kind']>(
  savedView: Pick<View, 'sections'>,
  id: string,
  patch: Partial<Omit<Extract<ViewSection, { kind: K }>, 'id' | 'kind'>>,
): ViewSection[] {
  return savedView.sections.map((section) => (section.id === id ? { ...section, ...patch } as ViewSection : section));
}

/** The view with its first entries section changed — nothing when it has none. */
export function withMainSection(savedView: Pick<View, 'sections'>, patch: Partial<Omit<EntrySection, 'id' | 'kind'>>): ViewSection[] {
  const main = mainSection(savedView);
  return main ? withSection<'entries'>(savedView, main.id, patch) : savedView.sections;
}

/** A section's sort; newest first by its date while there is none (a view that is gone). */
export function viewSort(section: Pick<EntrySection, 'sort'> | undefined): ViewSort {
  return section?.sort ?? { by: viewDateField(section), dir: 'desc' };
}

/**
 * The toolbar's sort mode for a view's sort: the date modes compare the date
 * the sort names. A sort by a block value is none of the toolbar's: `manual`
 * keeps the order the section's list already has (`viewEntries`).
 */
export function sortModeOf(sort: ViewSort): Exclude<SortMode, 'count_desc'> {
  if (sort.by === 'block') return 'manual';
  if (sort.by === 'title') return sort.dir === 'asc' ? 'alpha_asc' : 'alpha_desc';
  return sort.dir === 'asc' ? 'date_asc' : 'date_desc';
}

/**
 * The view's sort for a toolbar sort mode. A date mode keeps the date the
 * view sorts by — `dateField` when it sorted by title until now.
 */
export function sortFromMode(mode: SortMode, current: ViewSort, dateField: 'created' | 'updated'): ViewSort {
  if (mode === 'alpha_asc' || mode === 'alpha_desc') return { by: 'title', dir: mode === 'alpha_asc' ? 'asc' : 'desc' };
  return { by: current.by === 'title' || current.by === 'block' ? dateField : current.by, dir: mode === 'date_asc' ? 'asc' : 'desc' };
}

/** The name a view shows: its own, else "Unnamed view". */
export function viewLabel(t: TFunction, savedView: Pick<View, 'name'>): string {
  return savedView.name.trim() || t('views.unnamed');
}

/** The start view among the live views — the first by order should a vault somehow have none marked. */
export function startViewOf(savedViews: readonly View[]): View | undefined {
  return savedViews.find((d) => d.is_start) ?? savedViews[0];
}

/**
 * The category IDs a view's entries sections filter by, each once — the views
 * "showing" a category. A tasks section's chips: `viewChipIds(v, CATEGORY_CHIP)`.
 */
export function viewCategoryIds(savedView: Pick<View, 'sections'>): string[] {
  return [...new Set(entrySections(savedView).flatMap((section) => section.filter.categories ?? []))];
}

/** The IDs a view's collection sections name by chips of `prefix` (`tag:`, `cat:`), each once; "No category" is none. */
export function viewChipIds(savedView: Pick<View, 'sections'>, prefix: typeof TAG_CHIP | typeof CATEGORY_CHIP): string[] {
  const ids = savedView.sections.flatMap((section) => (section.kind === 'collection' ? section.filter : []))
    .filter((value) => value.startsWith(prefix) && value !== NO_CATEGORY_CHIP)
    .map((value) => value.slice(prefix.length));
  return [...new Set(ids)];
}

/** The tag IDs a view's sections filter by — entry rules and collection chips — each once. */
export function viewTagIds(savedView: Pick<View, 'sections'>): string[] {
  return [...new Set([...entrySections(savedView).flatMap((section) => section.filter.tags ?? []), ...viewChipIds(savedView, TAG_CHIP)])];
}

/** Does one of the view's sections show every category (no category rule)? */
export function viewShowsAllCategories(savedView: Pick<View, 'sections'>): boolean {
  return entrySections(savedView).some((section) => !section.filter.categories);
}

/**
 * Does the section show every entry — no rule narrows it? An incomplete
 * condition narrows nothing; with the catalog (`offers`) judged as the filter
 * judges it — one on a value no longer offered narrows to nothing.
 */
export function showsEverything(section: Pick<EntrySection, 'filter'> | undefined, offers?: ReadonlyMap<string, BlockValueOffer>): boolean {
  if (!section) return false;
  return !section.filter.categories && !section.filter.tags && activeConditions(section.filter, offers).length === 0;
}

/**
 * The IDs of the categories and tags that exist (not gone, not in the
 * trash) — and, for conditions on block values, what is offered today.
 */
export interface LiveIds {
  categories: ReadonlySet<string>;
  tags: ReadonlySet<string>;
  values?: ValueScope;
}

/** What conditions and sorts on block values need beyond the entry. */
export interface ValueScope {
  /** The catalog by key (`offersByKey`): a condition on a value no longer offered matches nothing. */
  offers: ReadonlyMap<string, BlockValueOffer>;
  /** Today, local `yyyy-MM-dd`: "in the last N days" counts from it. */
  today: string;
  /** Live titles of link targets, to sort links by. */
  titleOf?: LinkTitleOf;
}

/**
 * The conditions of a filter as they filter: the complete ones
 * (`conditionComplete`), in the groups that keep one — `undefined` when none
 * is left. Without the catalog (`offers`) a condition is judged by its form alone.
 */
export function activeTree(filter: Pick<ViewFilter, 'blocks'>, offers?: ReadonlyMap<string, BlockValueOffer>): ConditionTree | undefined {
  return pruneTree(filter.blocks, (c) => conditionComplete(c, offers?.get(c.key)));
}

/** The conditions of a filter that filter, groups' included — what "N conditions" counts. */
export function activeConditions(filter: Pick<ViewFilter, 'blocks'>, offers?: ReadonlyMap<string, BlockValueOffer>): ValueCondition[] {
  return treeConditions(activeTree(filter, offers));
}

/**
 * Does a filter rule have something left to match? A missing rule does not
 * narrow; a rule that names none that still exist (gone, or in the trash)
 * matches nothing.
 */
export function ruleAlive(rule: readonly string[] | undefined, live: ReadonlySet<string>): boolean {
  return !rule || rule.some((id) => live.has(id));
}

/**
 * Can the filter show any entry at all — or are the categories or tags it
 * names all gone, or do its conditions hold for no entry because they ask for
 * values no block offers any more?
 */
export function filterCanMatch(filter: ViewFilter, live: LiveIds): boolean {
  const offers = live.values?.offers;
  if (!ruleAlive(filter.categories, live.categories) || !ruleAlive(filter.tags, live.tags)) return false;
  // A condition on a value no longer offered is false; the others might hold.
  const tree = offers && activeTree(filter, offers);
  return !tree || evaluateTree(tree, (c) => offers.has(c.key));
}

/** The tags an entry carries: its own and those its blocks give it while they are there. */
export function entryTagIds(entry: Pick<Entry, 'tags' | 'block_tags'>): string[] {
  return entry.block_tags?.length ? [...new Set([...entry.tags, ...entry.block_tags])] : entry.tags;
}

/**
 * Does the entry pass the filter? Categories, tags and the conditions on
 * block values all hold together; the conditions among themselves combine
 * as their tree says (`evaluateTree`). Tags count with those the blocks give
 * (`entryTagIds`). A missing rule does not narrow; a rule that names nothing
 * that still exists (gone, or in the trash — `live` lacks them) matches
 * nothing. Also the export menu's collection (`bulkEntries`).
 */
export function matchesFilter(
  entry: Pick<Entry, 'id' | 'content' | 'created_at' | 'category_id' | 'tags' | 'block_tags'>,
  filter: ViewFilter,
  live: LiveIds,
): boolean {
  if (filter.categories) {
    const id = entry.category_id;
    if (id === null || !filter.categories.includes(id) || !live.categories.has(id)) return false;
  }
  if (filter.tags && !entryTagIds(entry).some((tag) => filter.tags!.includes(tag) && live.tags.has(tag))) return false;
  const scope = live.values;
  const tree = activeTree(filter, scope?.offers);
  if (!tree) return true;
  const today = scope?.today ?? localIsoDay();
  // A value no block offers any more: the condition matches nothing — under
  // "and" the whole tree, under "or" only that branch.
  return evaluateTree(tree, (condition) => (!scope || scope.offers.has(condition.key))
    && testCondition(entryBlockValue(entry, condition.key, today), condition, today));
}

/** The comparison of a sort by the entry — ties fall back to the number, so the order is stable. */
function compareEntries(sort: Extract<ViewSort, { by: 'created' | 'title' | 'updated' }>): (a: Entry, b: Entry) => number {
  const sign = sort.dir === 'asc' ? 1 : -1;
  const key = sort.by === 'created' ? 'created_at' : sort.by === 'updated' ? 'updated_at' : 'title';
  return (a, b) => sign * a[key].localeCompare(b[key]) || (a.entry_number ?? 0) - (b.entry_number ?? 0);
}

/**
 * Entries by a block value: each read once, entries without the value last
 * in either direction, ties newest first by the entry's date.
 */
function sortByBlockValue(entries: Entry[], sort: Extract<ViewSort, { by: 'block' }>, scope: ValueScope | undefined): Entry[] {
  const today = scope?.today ?? localIsoDay();
  const offer = scope?.offers.get(sort.key);
  const sign = sort.dir === 'asc' ? 1 : -1;
  const tie = compareEntries(DEFAULT_SORT);
  return entries
    .map((entry) => ({ entry, value: entryBlockValue(entry, sort.key, today) }))
    .sort((a, b) => {
      if (!a.value || !b.value) return (a.value ? -1 : b.value ? 1 : 0) || tie(a.entry, b.entry);
      return sign * compareFieldData(a.value, b.value, offer, scope?.titleOf) || tie(a.entry, b.entry);
    })
    .map(({ entry }) => entry);
}

/**
 * The entries a view's sections show together, each once, in the order of the
 * first: what the left list and everything else that asks for "the view's
 * entries" sees. One section: exactly its entries.
 */
export function viewEntriesOfSections(
  entries: readonly Entry[],
  sections: readonly EntrySection[],
  live: LiveIds,
): Entry[] {
  const [first, ...rest] = sections;
  if (!first) return [];
  if (!rest.length) return viewEntries(entries, first, live);
  return viewEntries(entries.filter((e) => sections.some((section) => matchesFilter(e, section.filter, live))), { filter: {}, sort: first.sort }, live);
}

/** The entries a section shows, in its order. */
export function viewEntries(
  entries: readonly Entry[],
  section: Pick<EntrySection, 'filter' | 'sort'>,
  live: LiveIds,
): Entry[] {
  const shown = entries.filter((e) => matchesFilter(e, section.filter, live));
  return section.sort.by === 'block' ? sortByBlockValue(shown, section.sort, live.values) : shown.sort(compareEntries(section.sort));
}

/**
 * The category a new entry created in the view starts in: the first of
 * its filter that still exists — `null` if it filters by none.
 */
export function firstCategoryOf(
  section: Pick<EntrySection, 'filter'> | undefined,
  existing: ReadonlySet<string>,
): string | null {
  return section?.filter.categories?.find((id) => existing.has(id)) ?? null;
}

/**
 * The tag a new entry created in the view starts with: the first of its
 * filter that still exists — `null` if it filters by none. Without it the entry
 * would not pass the tag filter and vanish from the view it was made in.
 */
export function firstTagOf(
  section: Pick<EntrySection, 'filter'> | undefined,
  existing: ReadonlySet<string>,
): string | null {
  return section?.filter.tags?.find((id) => existing.has(id)) ?? null;
}

/**
 * The date a view sorts its entries by — and therefore the one its list,
 * the left list and the entry page's header show: "last changed" for a view
 * sorted by it, else the entry's date (`created_at`), also for a sort by
 * title or a block value and outside any view.
 */
export function viewDateField(section: Pick<EntrySection, 'sort'> | undefined): 'created' | 'updated' {
  return section?.sort.by === 'updated' ? 'updated' : 'created';
}

/** An entry's date under `viewDateField`. */
export function entryDateOf(entry: Pick<Entry, 'created_at' | 'updated_at'>, field: 'created' | 'updated'): string {
  return field === 'created' ? entry.created_at : entry.updated_at;
}
