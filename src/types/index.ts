import type { TrashKind, ViewId } from '../lib/modules';
import type { ConditionTree } from '../lib/blocks/valueConditions';

/**
 * What a link points at (`task_links.target_type`, the chip's
 * `data-target-kind`, drag payloads, link items, search hits): an entry or a task.
 */
export type LinkTargetKind = 'entry' | 'task';

/**
 * An entry from `entries`. It has no type: what it is follows from its
 * category, which views show it and with which template it started.
 */
export interface Entry {
  id: string;
  title: string;
  content: string; // HTML, as TipTap's getHTML() returns it
  /** At most one category; `null` = none. */
  category_id: string | null;
  created_at: string;
  updated_at: string;
  /** Tag IDs (`lib/tagRefs.ts`) — those of tags in the trash stay in place, invisible. */
  tags: string[];
  /**
   * Tag IDs the entry's blocks give it while they are there (`block_refs`,
   * kind `tag`, `BlockProperties.tags`) — never in `entry_tags`. Count with
   * `tags` in view filters and the tags view (`entryTagIds`).
   */
  block_tags?: string[];
  deleted_at: string | null;
  /** Running number over all entries, unique. */
  entry_number?: number;
  /** Custom icon (emoji or image). */
  icon?: string;
  /** Cover image. */
  cover_image?: string;
}

/**
 * A row of the global `categories` table — one list for entries and tasks.
 * `is_builtin` holds for `journal`, `sigils` and `altars`; the display name
 * goes through `lib/categories.categoryLabel`.
 */
export interface Category {
  id: string;
  name: string;
  emoji: string;
  sort_order: number;
  is_builtin: boolean;
  /** The template a new entry of this category starts with — `null`: the vault's default. */
  template_id: string | null;
  deleted_at: string | null;
}

/** Which entries a view shows. A missing key does not narrow. */
export interface ViewFilter {
  /** The entry's category is one of these. */
  categories?: string[];
  /** The entry carries at least one of these tags. */
  tags?: string[];
  /**
   * Conditions on the values of the entry's blocks, combined with "and" or
   * "or", with groups one level deep (`ConditionTree` in
   * `lib/blocks/valueConditions.ts`). An incomplete condition and an empty
   * group are kept, but do not narrow.
   */
  blocks?: ConditionTree;
}

/**
 * The order of a section: by a date or the title of the entry, or by the
 * value of its blocks under `key` (`by: 'block'`; entries without the value
 * last, in either direction).
 */
export type ViewSort =
  | { by: 'created' | 'title' | 'updated'; dir: 'asc' | 'desc' }
  | { by: 'block'; key: string; dir: 'asc' | 'desc' };

/**
 * How a view draws its entries: the layout (list, cards, large cards,
 * timeline), whether they are grouped (by category; the journal groups by
 * moon phase) and in which form its rows and cards show the info line of
 * the blocks (`InfoForm`: short — icon and short value — or long, "Label:
 * value"). A fresh vault writes the starting views' values into the row;
 * what a row lacks is `DEFAULT_DISPLAY`'s.
 */
export interface ViewDisplay {
  view: 'list' | 'cards' | 'cards_wide' | 'timeline';
  grouping: 'grouped' | 'flat';
  info: 'short' | 'long';
}

/**
 * One part of a view that shows entries: which ones, in which order, how
 * they are drawn. A view consists of sections, below each other on its page.
 */
export interface EntrySection {
  id: string;
  kind: 'entries';
  /** Its heading on a page of several sections; empty = none. */
  title: string;
  filter: ViewFilter;
  sort: ViewSort;
  /** How the section draws its entries: layout, grouping, info line. */
  display: ViewDisplay;
}

/** The collections a section can show, each in its own collection's look. */
export type SectionCollection = 'tasks' | 'tags' | 'images';

/**
 * One part of a view that shows a collection — the tasks, the tags, the
 * pictures — in that collection's own order and rows or cards.
 */
export interface CollectionSection {
  id: string;
  kind: 'collection';
  title: string;
  collection: SectionCollection;
  /** Rows or cards; the tasks only have rows. */
  view: 'list' | 'cards';
  /** Tasks: only those not done yet. */
  openOnly: boolean;
  /**
   * The chips chosen from the collection's own filter lists, by their values
   * (`tag:<id>`, `cat:<id>`, `prio:high` …): what the collection's filter menu
   * would select. A value whose chip is gone filters nothing.
   */
  filter: string[];
}

/** One part of a view: entries by a selection, or a collection. */
export type ViewSection = EntrySection | CollectionSection;

/**
 * A row of `views`: a page of one or more sections, with name, icon and
 * colour. Every view is the user's — the ones a fresh vault brings are
 * ordinary rows. Exactly one is the start view (`is_start`): new tabs, an
 * empty area and the left list without a choice show it.
 */
export interface View {
  id: string;
  name: string;
  icon: string;
  /** A tab colour id (`lib/tabColors.ts`) the icon is drawn in; `null` = none. */
  color: string | null;
  description: string;
  /** Has a button in the rail. */
  in_rail: boolean;
  is_start: boolean;
  position: number;
  /** Never empty: a row without a valid section gets a default one. */
  sections: ViewSection[];
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface TrashedItem {
  id: string;
  title: string;
  type: TrashKind;
  deleted_at: string;
  category?: string;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export type MoonPhase =
  | 'new'
  | 'waxing_crescent'
  | 'first_quarter'
  | 'waxing_gibbous'
  | 'full'
  | 'waning_gibbous'
  | 'last_quarter'
  | 'waning_crescent';

/**
 * A picture of "Images" with details (`images`): a stored file of
 * the vault with a name, tags and a note. Every other file of the vault is
 * listed too, unnamed, as `StoredImage` from the folder.
 */
export interface VaultImage {
  id: string;
  /** The stored file name (`storedImageName`). */
  file: string;
  name: string;
  /** Tag IDs, as with entries. */
  tags: string[];
  note: string;
  created_at: string;
  updated_at: string;
}

/** The priorities of a task, lowest first — the one list the store, the rows and the import check against. */
export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** Is `value` a priority the app knows? */
export function isTaskPriority(value: unknown): value is TaskPriority {
  return (TASK_PRIORITIES as readonly unknown[]).includes(value);
}

export interface TaskLink {
  id: string;
  task_id: string;
  target_id: string;
  target_type: LinkTargetKind;
}

export interface Task {
  id: string;
  title: string;
  /** `null` = no category, the normal case for a new entry. */
  category_id: string | null;
  priority: TaskPriority;
  completed: boolean;
  parent_task_id: string | null;
  /** HTML like a text block's; `''` for none. Pictures in it by stored name. */
  description: string;
  /** The day it is due, `YYYY-MM-DD` in local time, or `null`. */
  due_date: string | null;
  /** Tag IDs, in the order given (`task_tags`) — those of tags in the trash stay, invisible. */
  tags: string[];
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/**
 * A character pair of a language's alphabet: `from` is the character (or
 * character sequence) of the own script, `to` that of the language. Multi-letter
 * pairs are explicitly allowed — "th" → "ᚦ" is exactly the case for which the
 * transliteration tries the longest match first (see `lib/lexicon.ts`).
 */
export interface AlphabetPair {
  from: string;
  to: string;
}

/** A language of the lexicon. Its vocabulary sits alongside as `LexiconEntry`. */
export interface Language {
  id: string;
  name: string;
  /** Emoji or an icon file in `icons/` (`lib/icons.ts`), as with custom blocks and templates. */
  icon: string;
  alphabet: AlphabetPair[];
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/**
 * A vocabulary item. `term` is in the language, `translation` in the user's
 * own — the translate field reads the pair in both directions.
 */
export interface LexiconEntry {
  id: string;
  language_id: string;
  term: string;
  translation: string;
  pronunciation: string;
  note: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ActiveView {
  type: ViewId;
  /** The entry, view, task, library item … the view shows. */
  id?: string;
  /**
   * Only for `type: 'entry'`: the view the entry was opened from — it
   * stays highlighted in the rail and is where "back" leads. Unset, or a
   * view that is gone, means the start view.
   */
  savedView?: string;
  mode?: 'view' | 'edit';
  /** Freshly created and never confirmed with "Done" — Cancel discards
   *  the entry again instead of just returning to the last saved state.
   *  Set by every "New" handler and dropped on save. */
  isNew?: boolean;
}
