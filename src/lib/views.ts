/**
 * Views (table `views`): views over entries by filter rules. One
 * rule for "which entries does a view show" — `matchesFilter` — and
 * everything that follows from it: the lists, and which category a new entry
 * there starts in. An entry has no type of its own and belongs to no
 * view: it opens in whichever view it was clicked in.
 *
 * The filters are evaluated in memory: every entry is in the store anyway,
 * and the lists read only from there. Filters on field values of blocks
 * (`blocks.data`) will need SQL; that translation starts from here.
 *
 * Pure and store-free, like the rest of `lib/` that scripts use.
 */
import type { TFunction } from 'i18next';
import type {
  View, ViewDisplay, ViewFilter, ViewSection, ViewSort, Entry,
} from '../types';
import type { SortMode } from '../store/uiStore';
import { asRecord } from './helpers';

const DEFAULT_SORT: ViewSort = { by: 'updated', dir: 'desc' };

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
  return next;
}

export function parseViewSort(raw: unknown): ViewSort {
  const value = jsonObject(raw);
  const by = value.by === 'created' || value.by === 'title' || value.by === 'updated' ? value.by : DEFAULT_SORT.by;
  const dir = value.dir === 'asc' || value.dir === 'desc' ? value.dir : DEFAULT_SORT.dir;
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

/** A fresh section: every entry, newest change first, as a list. */
export function newSection(id: string, init: Partial<Omit<ViewSection, 'id' | 'kind'>> = {}): ViewSection {
  return { id, kind: 'entries', title: '', filter: {}, sort: DEFAULT_SORT, display: DEFAULT_DISPLAY, ...init };
}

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
    if (row.kind !== 'entries') return;
    let id = typeof row.id === 'string' && /^[\w-]{1,100}$/.test(row.id) ? row.id : `s${i}`;
    if (seen.has(id)) id = `${id}-${i}`;
    seen.add(id);
    sections.push({
      id,
      kind: 'entries',
      title: typeof row.title === 'string' ? row.title.slice(0, 200) : '',
      filter: parseViewFilter(row.filter),
      sort: parseViewSort(row.sort),
      display: parseViewDisplay(row.display),
    });
  });
  return sections.length ? sections : [newSection('s0')];
}

/** The section the interface shows and edits for now: the first. */
export function mainSection(savedView: Pick<View, 'sections'>): ViewSection {
  return savedView.sections[0];
}

/** The view with its first section changed. */
export function withMainSection(savedView: Pick<View, 'sections'>, patch: Partial<Omit<ViewSection, 'id' | 'kind'>>): ViewSection[] {
  const [first, ...rest] = savedView.sections;
  return [{ ...first, ...patch }, ...rest];
}

/** A section's sort; newest first by its date while there is none (a view that is gone). */
export function viewSort(section: Pick<ViewSection, 'sort'> | undefined): ViewSort {
  return section?.sort ?? { by: viewDateField(section), dir: 'desc' };
}

/** The toolbar's sort mode for a view's sort: the date modes compare the date the sort names. */
export function sortModeOf(sort: ViewSort): Exclude<SortMode, 'count_desc' | 'manual'> {
  if (sort.by === 'title') return sort.dir === 'asc' ? 'alpha_asc' : 'alpha_desc';
  return sort.dir === 'asc' ? 'date_asc' : 'date_desc';
}

/**
 * The view's sort for a toolbar sort mode. A date mode keeps the date the
 * view sorts by — `dateField` when it sorted by title until now.
 */
export function sortFromMode(mode: SortMode, current: ViewSort, dateField: 'created' | 'updated'): ViewSort {
  if (mode === 'alpha_asc' || mode === 'alpha_desc') return { by: 'title', dir: mode === 'alpha_asc' ? 'asc' : 'desc' };
  return { by: current.by === 'title' ? dateField : current.by, dir: mode === 'date_asc' ? 'asc' : 'desc' };
}

/** The name a view shows: its own, else "Unnamed view". */
export function viewLabel(t: TFunction, savedView: Pick<View, 'name'>): string {
  return savedView.name.trim() || t('views.unnamed');
}

/** The start view among the live views — the first by order should a vault somehow have none marked. */
export function startViewOf(savedViews: readonly View[]): View | undefined {
  return savedViews.find((d) => d.is_start) ?? savedViews[0];
}

/** The category IDs a view's sections filter by, each once. */
export function viewCategoryIds(savedView: Pick<View, 'sections'>): string[] {
  return [...new Set(savedView.sections.flatMap((section) => section.filter.categories ?? []))];
}

/** The tag IDs a view's sections filter by, each once. */
export function viewTagIds(savedView: Pick<View, 'sections'>): string[] {
  return [...new Set(savedView.sections.flatMap((section) => section.filter.tags ?? []))];
}

/** Does one of the view's sections show every category (no category rule)? */
export function viewShowsAllCategories(savedView: Pick<View, 'sections'>): boolean {
  return savedView.sections.some((section) => !section.filter.categories);
}

/** Does the section show every entry — no rule narrows it? */
export function showsEverything(section: Pick<ViewSection, 'filter'>): boolean {
  return !section.filter.categories && !section.filter.tags;
}

/** The IDs of the categories and tags that exist (not gone, not in the trash). */
export interface LiveIds {
  categories: ReadonlySet<string>;
  tags: ReadonlySet<string>;
}

/**
 * Does a filter rule have something left to match? A missing rule does not
 * narrow; a rule that names none that still exist (gone, or in the trash)
 * matches nothing.
 */
export function ruleAlive(rule: readonly string[] | undefined, live: ReadonlySet<string>): boolean {
  return !rule || rule.some((id) => live.has(id));
}

/** Can the filter show any entry at all — or are the categories or tags it names all gone? */
export function filterCanMatch(filter: ViewFilter, live: LiveIds): boolean {
  return ruleAlive(filter.categories, live.categories) && ruleAlive(filter.tags, live.tags);
}

/** The tags an entry carries: its own and those its blocks give it while they are there. */
export function entryTagIds(entry: Pick<Entry, 'tags' | 'block_tags'>): string[] {
  return entry.block_tags?.length ? [...new Set([...entry.tags, ...entry.block_tags])] : entry.tags;
}

/**
 * Does the entry pass the filter? Tags count with those the blocks give
 * (`entryTagIds`). A missing rule does not narrow; a rule that names nothing
 * that still exists (gone, or in the trash — `live` lacks them) matches
 * nothing. Also the export menu's collection (`bulkEntries`).
 */
export function matchesFilter(
  entry: Pick<Entry, 'category_id' | 'tags' | 'block_tags'>,
  filter: ViewFilter,
  live: LiveIds,
): boolean {
  if (filter.categories) {
    const id = entry.category_id;
    if (id === null || !filter.categories.includes(id) || !live.categories.has(id)) return false;
  }
  if (filter.tags && !entryTagIds(entry).some((tag) => filter.tags!.includes(tag) && live.tags.has(tag))) return false;
  return true;
}

/** The comparison of a sort — ties fall back to the number, so the order is stable. */
function compareEntries(sort: ViewSort): (a: Entry, b: Entry) => number {
  const sign = sort.dir === 'asc' ? 1 : -1;
  const key = sort.by === 'created' ? 'created_at' : sort.by === 'updated' ? 'updated_at' : 'title';
  return (a, b) => sign * a[key].localeCompare(b[key]) || (a.entry_number ?? 0) - (b.entry_number ?? 0);
}

/** The entries a section shows, in its order. */
export function viewEntries(
  entries: readonly Entry[],
  section: Pick<ViewSection, 'filter' | 'sort'>,
  live: LiveIds,
): Entry[] {
  return entries.filter((e) => matchesFilter(e, section.filter, live)).sort(compareEntries(section.sort));
}

/**
 * The category a new entry created in the view starts in: the first of
 * its filter that still exists — `null` if it filters by none.
 */
export function firstCategoryOf(
  section: Pick<ViewSection, 'filter'> | undefined,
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
  section: Pick<ViewSection, 'filter'> | undefined,
  existing: ReadonlySet<string>,
): string | null {
  return section?.filter.tags?.find((id) => existing.has(id)) ?? null;
}

/**
 * The date a view sorts its entries by — and therefore the one its list,
 * the left list and the entry page's header show: the creation date for a
 * view sorted by it, else "last changed".
 */
export function viewDateField(section: Pick<ViewSection, 'sort'> | undefined): 'created' | 'updated' {
  return section?.sort.by === 'created' ? 'created' : 'updated';
}

/** An entry's date under `viewDateField`. */
export function entryDateOf(entry: Pick<Entry, 'created_at' | 'updated_at'>, field: 'created' | 'updated'): string {
  return field === 'created' ? entry.created_at : entry.updated_at;
}
