/**
 * A vault's content as a `.vault.emerald` — export and import.
 *
 * Export: queries the active vault and puts the selected tables into the
 * manifest of a `.emerald` file of the kind `vault`; its pictures and icons
 * travel as members of the archive, read from the vault by Rust
 * (`lib/emerald/file.ts`, `emerald_file.rs`).
 *
 * Import modes:
 *   replace  — wipe the current vault and restore from the file
 *   merge    — insert all entries and tasks under fresh IDs (no overwrites)
 *   add-vault — create a new vault from the file and switch to it
 *
 * A raw backup (the automatic backup's `.vault.emerald`, `raw_backup.rs`)
 * imports the same way: its database is unpacked beside the active vault,
 * opened under the backup's own key, brought to this version's schema and
 * read like a vault (`collectVaultContent`) — from there on it is the same
 * content as any `.vault.emerald`.
 */

import { copyBlockStatements, OWNER, placeholders, type BlockOwnerKind, type CopiedBlock, type Statement } from './blockStore';
import { blockRefs } from './blocks/blockRefs';
import { fromBlockRow, type StoredBlockRow } from './blocks/blockRows';
import { remapBlock, renameAll, type BlockRemap } from './blocks/blockRemap';
import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { getDb, runMigrations, sweepDanglingTaskLinks, VAULT_OUTDATED, VAULT_TOO_NEW, vaultVersionErrorOf } from './db';
import { rebuildLinks } from './linkDirectory';
import Database from './sqlite';
import {
  addVault,
  exportDefaultPath,
  getActiveDbFile,
  getActiveVaultId,
  invalidateVaultCache,
  loadVaultsFile,
  newVaultRecord,
  discardNewVaultDirs,
} from './vaultManager';
import { clearSearchTextCache } from './searchText';
import { clearEntrySummaryCache } from './blocks/entrySummary';
import { mapTreeConditions } from './blocks/valueConditions';
import {
  DEFAULT_DEFINITION_ICON, definitionCategoryRefs, definitionImageRefs, isDefinitionId, parseDefinitionElements,
  remapDefinitionCategories, remapDefinitionDefaults, type LinkDefaultResolver,
} from './blocks/definitions';
import { nextTemplateSortOrder, seedBuiltinTemplates } from './templateRows';
import { readTemplateTasks, templateTasksFrom, templateTaskStatements } from './templateTasks';
import { foldOldTasks, type OldTaskLink } from './oldTaskFields';
import { nextEntrySortOrder, nextLanguageSortOrder } from './lexiconRows';
import { alphabetToJson, DEFAULT_LANGUAGE_ICON } from './lexicon';
import { readUserSymbol, type UserSymbol } from './userSymbols';
import type { Language } from '../types';
import {
  BUILTIN_TEMPLATE_IDS, isTemplateId, templateToRow,
} from './blocks/templates';
import { CATEGORY_CHIP, mapCollectionChips, parseViewSections, viewCategoryIds, viewChipIds } from './views';
import { fromRow } from './row';
import { ICON_FIELDS, IMAGE_FIELDS, STARTER_CATEGORY_IDS, TABLES, imageColumns, purgeCategory, seedBuiltins, storedImageName, storedImageNamesIn } from './schema';
import { iconFileNames, plausibleEmoji } from './icons';
import { viewSymbol, isSymbolIconValue } from './viewSymbols';
import { readTagLinks, tagIdList, tagInsertStatements, tagNameKey, unlinkTags, type TagOwner } from './tagRefs';
import { randomTagColor } from '../store/tagStore';
import { categoryKey } from './categories';
import i18n from '../i18n';
import { endOfDay, isValid, parseISO, startOfDay } from 'date-fns';
import { asString, generateId, isRecord, isTagId, isValidHexColor, nowIso } from './helpers';
import { rewriteInternalLinkIds } from './internalLinkHtml';
import { hasActiveVault, useVaultStore } from '../store/vaultStore';
import { AUTO_BACKUP_ERROR_KEYS, type AutoBackupError } from '../store/autoBackupStore';
import { VAULT_KEY_CANCELLED } from '../store/vaultKeyStore';
import { keyErrorOf } from './vaultKeys';
import {
  EmeraldNotice, noticeFor, storeArchiveFiles, withEmeraldEnding, writeArchive,
  type EmeraldProtection, type OpenedArchive, type StoredArchiveFiles,
} from './emerald/file';
import { EMERALD_FORMAT_VERSION, parseVaultManifest, type EmeraldVaultManifest, type ManifestBlockDefinition } from './emerald/manifest';
import { reloadAllStores } from '../store/moduleWiring';
import { resetTabs } from '../store/tabStore';
import { closePreview } from '../store/previewStore';
import { flushVaultWorkspace } from '../store/vaultWorkspace';
import { clearSessionState } from '../store/sessionStore';
import { clearAllDrafts, flushDrafts } from '../store/draftStore';
import { resumeEditorSaves, suspendEditorSaves } from './editorLock';
import { drainSerialized } from './serialize';
import { importViaStaging } from './importStaging';
import { importableSettings, withSettingsGroups, writeVaultSettings, type SettingsGroup, type VaultSettings } from './vaultSettings';
import { railIconFiles, renameRailIconFiles } from './railLayout';
import { useSettingsStore } from '../store/settingsStore';

// ─────────────────────────────────────────────────────────────────────────────
// Public types
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Which entries come along, by category — the packing list. `categoryIds` null: every category; otherwise only
 * these. `includeUncategorized`: entries without a category, and those whose
 * category is not among the categories at hand (in the trash, or not in the file).
 */
export interface EntrySelection {
  categoryIds: string[] | null;
  includeUncategorized: boolean;
}

/**
 * The kinds besides the entries, one switch each — the cards of the packing
 * list, for export and import alike. Each one travels on its own: the
 * entries do not pull templates, views or custom blocks along any more.
 */
export interface KindSelection {
  includeTasks: boolean;
  /** Every category, also those no entry is in. Without it a file's entries keep only categories the vault has. */
  includeCategories: boolean;
  /** The templates with their blocks. */
  includeTemplates: boolean;
  includeViews: boolean;
  /** The custom block types (`block_definitions`). A copy in an entry carries its definition along anyway. */
  includeBlocks: boolean;
  includeTags: boolean;
  /** Every picture file and the "Images" collection. Without it, what the rows show of them stays out. */
  includeImages: boolean;
  /** The lexicon's languages with their vocabulary — all of it, no date question. */
  includeLexicon: boolean;
}

/** The kinds in the order of the cards. */
export const KINDS: readonly (keyof KindSelection)[] = [
  'includeTasks', 'includeCategories', 'includeTemplates', 'includeViews',
  'includeBlocks', 'includeTags', 'includeImages', 'includeLexicon',
];

/** Every kind chosen. */
export function allKinds(): KindSelection {
  return Object.fromEntries(KINDS.map((key) => [key, true])) as unknown as KindSelection;
}

export interface BackupOptions extends EntrySelection, KindSelection {
  dateFrom: string;       // ISO date string, '' = no lower bound
  dateTo: string;         // ISO date string, '' = no upper bound
  includeDeleted: boolean;
  /** The vault's `settings.json`. */
  includeSettings?: boolean;
}

export type ImportMode = 'replace' | 'merge' | 'add-vault';

export interface BackupCategoryEntry {
  id: string;
  name: string;
  emoji: string;
  is_builtin: number;
}

/**
 * What a chosen entry needs of the other kinds — for the hint on the entries
 * card ("needs categories · tags · images").
 */
export interface EntryFact {
  /** Its category, `null` for none. */
  category: string | null;
  /** Its tags' IDs. */
  tags: string[];
  /** Whether one of its blocks shows a picture. */
  images: boolean;
  created: string;
  deleted: boolean;
}

/** How much of each kind there is — the cards' numbers. */
export type KindCounts = Record<keyof KindSelection, number> & {
  /** The size of every picture file, in bytes — only known on export. */
  imageBytes?: number;
};

export interface BackupPreview {
  exportedAt: string;
  entriesCount: number;
  /** How many entries of the file have no category it carries — the "Uncategorized" choice. */
  uncategorizedCount: number;
  /** Entries per category ID of the file. */
  entryCounts: Record<string, number>;
  templatesCount: number;
  taskCount: number;
  /** The lexicon's languages; their vocabulary travels with them. */
  languagesCount: number;
  /** Only categories that some content of the backup points to. */
  categories: BackupCategoryEntry[];
  /** Whether the file brings vault settings along. */
  hasSettings: boolean;
  /** How much of each kind the file holds; `has[kind]` is `false` for a kind it does not carry at all. */
  counts: KindCounts;
  /** Which kinds the file carries at all. */
  has: Record<keyof KindSelection, boolean>;
  /** The file's entries, as their needs. */
  entryFacts: EntryFact[];
}

/** Which content to import — the entries by category, the rest by kind, and the settings. */
export interface ImportTypeFilters extends EntrySelection, KindSelection {
  /**
   * The file's settings. Replace and new vault take them whole; when merging
   * the window asks which groups. Not chosen: the vault keeps its own.
   */
  includeSettings: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Internal types
// ─────────────────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

/**
 * The content of a `.vault.emerald` (the manifest of the kind `vault`, format
 * version `EMERALD_FORMAT_VERSION`): all entries in one `data.entries` array;
 * categories with their start template (`template_id`); the views as
 * `data.views`; the blocks of entries and templates as the rows of
 * `blocks` (`data.blocks`); the pictures taken into "Images" as
 * `data.vaultImages`. The rows of entries, templates, tasks and pictures carry
 * their tags as an array of IDs in `tags` (the vault keeps them in link tables),
 * a template its tasks as `tasks: [{ title }]` (table `template_tasks`);
 * pictures and icons are stored names, their files members of the archive.
 *
 * Only this version is read (`parseVaultManifest`, and Rust before it): a
 * newer one is refused, since `insertRows` filters every row against
 * `PRAGMA table_info` and a file this build does not fully understand would
 * be imported *wrongly* rather than fail. Raise `EMERALD_FORMAT_VERSION`
 * whenever an older build would otherwise import a file wrongly.
 */
export interface VaultContent {
  exportedAt: string;
  filters: BackupOptions;
  data: VaultData;
  /**
   * The vault's settings (`settings.json`), unchecked like everything from
   * the file — normalised only at import.
   */
  settings?: unknown;
  /**
   * A file of the converter (`EmeraldVaultManifest.converted`): replacing or
   * into a new vault its categories bring their emoji; merged, the seeded rows
   * of its new vault come only where its content is (`importCategories`).
   */
  converted?: true;
  /**
   * Subtasks of an earlier build that are now rows in a task's description
   * (`withoutOldTaskFields`): their ID → that task's, where links to them go.
   */
  foldedTasks?: ReadonlyMap<string, string>;
}

/**
 * The tasks of a file from an earlier 0.2.0 build, whose due dates, priorities
 * and subtasks have no column any more, with all of it in the descriptions
 * (`foldOldTasks`, as the 0.1.x converter does). Rows without an ID and
 * repeated ones go here already, as `taskRowsOf` would have it.
 */
function withoutOldTaskFields(data: VaultData): ReadonlyMap<string, string> | undefined {
  const rows = Array.isArray(data.tasks) ? data.tasks.filter(isRecord) : [];
  if (!rows.some((row) => row.parent_task_id || row.priority || row.due_date)) return undefined;
  const seen = new Set<string>();
  const tasks = rows.flatMap((row) => {
    if (typeof row.id !== 'string' || !row.id || seen.has(row.id)) return [];
    seen.add(row.id);
    return [{ ...row, id: row.id, description: typeof row.description === 'string' ? row.description : '', tags: tagIdList(row.tags) }];
  });
  const links = (Array.isArray(data.taskLinks) ? data.taskLinks : []).filter((row): row is Row & OldTaskLink => isRecord(row)
    && typeof row.task_id === 'string' && typeof row.target_id === 'string' && typeof row.target_type === 'string');
  const folded = foldOldTasks(tasks, links, i18n.language, (task_id, target_id) => ({ id: generateId(), task_id, target_id, target_type: 'task' }));
  data.tasks = folded.tasks;
  data.taskLinks = folded.links;
  return folded.foldedInto;
}

/**
 * The content of a vault's manifest, the `category_id` of an entry whose
 * category the file does not carry cleared, old task fields moved into the
 * descriptions (`withoutOldTaskFields`). Throws {@link EmeraldNotice} for
 * a manifest of another version or none at all.
 */
export function vaultContentOf(manifest: string): VaultContent {
  const parsed = parseVaultManifest(manifest);
  if (typeof parsed === 'string') throw new EmeraldNotice(i18n.t(`emeraldImport.${parsed}`));
  const data = parsed.data as VaultData;
  if (!Array.isArray(data.entries)) data.entries = [];
  // An entry is in a category only if the file carries that category. Without
  // this, a crafted file could count an entry as "uncategorized" in the
  // dialog and still name a category of this vault — whose entries a replace
  // would then delete without being asked.
  const known = new Set((Array.isArray(data.categories) ? data.categories : []).map((c) => String(c?.id)));
  data.entries = data.entries.map((row) => (
    row?.category_id != null && !known.has(String(row.category_id)) ? { ...row, category_id: null } : row
  ));
  const foldedTasks = withoutOldTaskFields(data);
  return {
    exportedAt: parsed.exportedAt, filters: parsed.filters as BackupOptions, data, settings: parsed.settings,
    ...(parsed.converted && { converted: true as const }),
    ...(foldedTasks?.size && { foldedTasks }),
  };
}

/** The manifest of a vault's content, as the file carries it. */
export function vaultManifestOf(content: VaultContent): EmeraldVaultManifest {
  return { format: 'emerald', version: EMERALD_FORMAT_VERSION, kind: 'vault', ...content, data: { ...content.data } };
}

/** Maximum length of a tag name from a foreign source. */
const TAG_NAME_MAX = 100;

/**
 * Writes a backup's tags into the vault and re-points the file's rows
 * to local IDs — for replace as for merge. A tag with the
 * same ID is the same; otherwise a name belongs to one tag (`tagNameKey`):
 * a local one of the same name is used — if it is in the trash and the one from
 * the file is not, it comes back, as when typing it in, without the entries that
 * still carried it (`tagStore`). What remains is added with its ID. An ID
 * without a tag in the file (tags deselected) stays if the tag exists here —
 * otherwise it drops out of the row.
 * Runs in the working copy (`importViaStaging`): if the import fails afterwards,
 * nothing of the tags remains either.
 *
 * `blockTag` does the same for the tags the blocks give (`block_refs` kind
 * `tag`, rebuilt from the blocks): their type names them by ID in their data,
 * which the import points at the tag here (`remapBlock`); one it cannot place
 * stays and gives no tag (the write takes only tags that exist).
 */
async function importTagsAndRemap(
  db: Awaited<ReturnType<typeof getDb>>, d: VaultData,
): Promise<{ data: VaultData; blockTag: (id: string) => string | undefined }> {
  const local = await db.select<{ id: string; name: string; deleted_at: string | null }[]>('SELECT id, name, deleted_at FROM tags');
  const byId = new Map(local.map((t) => [t.id, t]));
  const byName = new Map(local.map((t) => [tagNameKey(t.name), t]));
  const idMap = new Map<string, string>();
  for (const row of d.tags ?? []) {
    const id = row.id;
    const name = typeof row.name === 'string' ? row.name.trim().slice(0, TAG_NAME_MAX) : '';
    if (!isTagId(id) || !name) continue;
    const hit = byId.get(id) ?? byName.get(tagNameKey(name));
    if (hit) {
      if (hit.deleted_at && !row.deleted_at) {
        await unlinkTags(db, [hit.id]);
        await db.execute('UPDATE tags SET deleted_at=NULL WHERE id=$1', [hit.id]);
        hit.deleted_at = null;
      }
      idMap.set(id, hit.id);
      continue;
    }
    const tag = { id, name, deleted_at: row.deleted_at == null ? null : String(row.deleted_at) };
    await db.execute(
      'INSERT INTO tags (id, name, color, deleted_at) VALUES ($1, $2, $3, $4)',
      [id, name, typeof row.color === 'string' && isValidHexColor(row.color) ? row.color : randomTagColor(), tag.deleted_at],
    );
    byId.set(id, tag);
    byName.set(tagNameKey(name), tag);
    idMap.set(id, id);
  }
  const localIds = (ids: string[]) => [...new Set(ids.flatMap((id) => idMap.get(id) ?? (byId.has(id) ? [id] : [])))];
  const remap = (rows: Row[] | undefined) => rows?.map((row) => ({ ...row, tags: localIds(tagIdList(row.tags)) }));
  // The views' tag filters name the same tags.
  const views = d.views?.map((row) => {
    if (typeof row !== 'object' || row === null) return row;
    const sections = parseViewSections(row.sections).map((section) => {
      // A collection's chips name tags as `tag:<id>`; its categories are the category step's.
      if (section.kind === 'collection') return mapCollectionChips(section, { tag: (id) => localIds([id])[0] ?? null, category: (id) => id });
      return section.filter.tags ? { ...section, filter: { ...section.filter, tags: localIds(section.filter.tags) } } : section;
    });
    return { ...row, sections };
  });
  return {
    data: {
      ...d,
      tags: [],
      entries: remap(d.entries),
      templates: remap(d.templates),
      tasks: remap(d.tasks),
      vaultImages: remap(d.vaultImages),
      views,
    },
    blockTag: (id) => idMap.get(id),
  };
}

/**
 * Writes the tag links of imported rows — `tags` as `importTagsAndRemap` left
 * it, under the owner's ID in this vault (`idOf`). Only for owners the import
 * actually inserted: an existing one keeps its own tags.
 */
async function insertTagLinks(
  db: Awaited<ReturnType<typeof getDb>>,
  owner: TagOwner,
  rows: readonly Row[] | undefined,
  idOf: (id: string) => string | undefined,
): Promise<void> {
  let batch: [string, unknown[]][] = [];
  for (const row of rows ?? []) {
    if (typeof row !== 'object' || row === null || typeof row.id !== 'string') continue;
    const id = idOf(row.id);
    const tags = tagIdList(row.tags);
    if (!id || !tags.length) continue;
    batch.push(...tagInsertStatements(owner, id, tags));
    if (batch.length >= INSERT_CHUNK) {
      await db.batch(batch);
      batch = [];
    }
  }
  if (batch.length) await db.batch(batch);
}

/** Puts the tags of the owners into their rows, as an array of IDs — what the file carries. */
async function withTagLists(db: Awaited<ReturnType<typeof getDb>>, owner: TagOwner, rows: Row[]): Promise<Row[]> {
  const tags = await readTagLinks(db, owner, rows.map((r) => String(r.id)));
  for (const row of rows) row.tags = tags.get(String(row.id)) ?? [];
  return rows;
}

/**
 * The columns of `entries`. Every row gets all of them: `insertRows` takes
 * the column list from the first row, and a row without an icon at the front
 * would otherwise strip the icons from the rows behind it.
 */
const ENTRY_COLUMNS = [
  'id', 'title', 'category_id', 'entry_number', 'icon',
  'created_at', 'updated_at', 'deleted_at',
] as const;

function asEntryRow(row: Row): Row {
  const out: Row = {};
  for (const column of ENTRY_COLUMNS) out[column] = row[column] ?? null;
  out.title ??= '';
  return out;
}

/** The highest number an imported entry may keep — far above any real vault. */
const MAX_ENTRY_NUMBER = 1_000_000_000;

/**
 * The import's entry rows for `entries`. An ID arrives only once (a crafted
 * file could carry it twice — the first wins), and so does a number: the
 * second holder of a number (`idx_entries_number` is unique), or one out of
 * range, gets none and is numbered afterwards (`numberUnnumbered`).
 */
function entryRowsForInsert(rows: Row[]): Row[] {
  const seen = new Set<string>();
  const numbers = new Set<number>();
  const out: Row[] = [];
  for (const row of rows) {
    const id = String(row.id);
    if (seen.has(id)) {
      console.warn(`[backup] entry ${id} is in the file twice — skipped`);
      continue;
    }
    seen.add(id);
    const entry = asEntryRow(row);
    const number = Number(entry.entry_number);
    // A number out of range (a crafted 1e20 would make every next number collide) is given afresh.
    if (entry.entry_number != null && (!Number.isSafeInteger(number) || number < 1 || number > MAX_ENTRY_NUMBER || numbers.has(number))) entry.entry_number = null;
    else if (entry.entry_number != null) numbers.add(number);
    out.push(entry);
  }
  return out;
}

/**
 * The columns of `tasks` a file's row is brought into — all of them on every
 * row, for the same reason as `ENTRY_COLUMNS`. `tags` is not among them: it
 * goes to `task_tags` (`insertTagLinks`).
 */
const TASK_COLUMNS = [
  'id', 'title', 'category_id', 'completed', 'completed_at', 'sort_order',
  'description', 'created_at', 'updated_at', 'deleted_at',
] as const;

/** The image columns of a task row at import. */
const IMAGE_FIELDS_TASK = imageColumns('tasks');

/**
 * The file's task rows in the shape of the table: every column, an ID only
 * once (the first wins), the description as text, and `tags` as a clean list of IDs for
 * `insertTagLinks` (no column: `insertRows` leaves it out). The file is
 * foreign: a row without an ID is dropped.
 */
function taskRowsOf(rows: Row[] | undefined): Row[] {
  const seen = new Set<string>();
  const out: Row[] = [];
  const now = nowIso();
  for (const row of rows ?? []) {
    if (typeof row !== 'object' || row === null || typeof row.id !== 'string' || !row.id || seen.has(row.id)) continue;
    seen.add(row.id);
    const task: Row = {};
    for (const column of TASK_COLUMNS) task[column] = row[column] ?? null;
    task.title = typeof row.title === 'string' ? row.title : '';
    task.completed = row.completed ? 1 : 0;
    task.sort_order = Number.isSafeInteger(row.sort_order) ? row.sort_order : 0;
    task.description = typeof row.description === 'string' ? row.description : '';
    task.created_at = typeof row.created_at === 'string' && row.created_at ? row.created_at : now;
    task.updated_at = typeof row.updated_at === 'string' && row.updated_at ? row.updated_at : task.created_at;
    task.tags = tagIdList(row.tags);
    out.push(task);
  }
  return out;
}

/** Gives every entry without a number the next free one, in creation order. */
async function numberUnnumbered(db: Awaited<ReturnType<typeof getDb>>): Promise<void> {
  const rows = await db.select<{ id: string }[]>('SELECT id FROM entries WHERE entry_number IS NULL ORDER BY created_at, id');
  if (!rows.length) return;
  const [{ n }] = await db.select<{ n: number }[]>('SELECT COALESCE(MAX(entry_number), 0) AS n FROM entries');
  await db.batch(rows.map((r, i) => ['UPDATE entries SET entry_number=$1 WHERE id=$2', [n + i + 1, r.id]] as const));
}

/** Does an entry row pass the selection by category? `known`: the category IDs at hand. */
function entrySelected(row: Row, selection: EntrySelection, known: ReadonlySet<string>): boolean {
  const category = row.category_id == null ? null : String(row.category_id);
  if (category === null || !known.has(category)) return selection.includeUncategorized;
  return selection.categoryIds === null || selection.categoryIds.includes(category);
}

/** Selects every category, with the uncategorized entries. */
const ALL_ENTRIES: EntrySelection = { categoryIds: null, includeUncategorized: true };

/** Does the selection take any entry at all? */
function selectsEntries(selection: EntrySelection): boolean {
  return selection.includeUncategorized || selection.categoryIds === null || selection.categoryIds.length > 0;
}

interface VaultData {
  /** The entries, as in the `entries` table. */
  entries?: Row[];
  /** The global list; its own switch (`includeCategories`). */
  categories?: Row[];
  /** The views; their own switch (`includeViews`). */
  views?: Row[];
  /** The custom blocks; their own switch (`includeBlocks`). */
  blockDefinitions?: Row[];
  /** The templates; their own switch (`includeTemplates`). */
  templates?: Row[];
  tags?: Row[];
  tasks?: Row[];
  taskLinks?: Row[];
  /** The lexicon's languages. */
  languages?: Row[];
  /** Their vocabulary — worthless without its language, hence always together. */
  lexiconEntries?: Row[];
  /** The vault's own symbols (table `symbols`). */
  symbols?: Row[];
  /** The pictures taken into "Images", with their files in `images`. */
  vaultImages?: Row[];
  /**
   * The blocks of the entries and templates in the file: the rows of
   * `blocks` without `row_id` and `text`, the owner in `entry_id` or
   * `template_id`. `block_refs` does not travel: the import writes it from
   * the blocks.
   */
  blocks?: Row[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Enters every image reference of the rows into `into`. The column list comes
 * from `IMAGE_FIELDS`, so that it is the same one the cleanup action uses.
 */
function collectImageRefs(table: string, rows: Row[] | undefined, into: Set<string>): void {
  const fields = IMAGE_FIELDS.find((f) => f.table === table);
  if (!fields || !rows) return;
  for (const row of rows) {
    for (const column of fields.html) {
      const value = row[column];
      // Every stored name in the markup, as the image cleanup keeps them (`collectUsedImageFilenames`).
      if (typeof value === 'string') storedImageNamesIn(value).forEach((ref) => into.add(ref));
    }
  }
}

/**
 * Builds a created_at filter clause with positional params.
 *
 * Note: placeholders start at $1, so callers must append this clause before
 * adding any other positional parameters to the same query.
 */
function buildDateFilter(dateFrom: string, dateTo: string): { clause: string; params: string[] } {
  const parts: string[] = [];
  const params: string[] = [];
  // Whole local days, as the export menu's collection counts them
  // (`createdWithin`); a range given backwards is read the right way round.
  const day = (s: string) => (s && isValid(parseISO(s)) ? parseISO(s) : null);
  let [from, to] = [day(dateFrom), day(dateTo)];
  if (from && to && from > to) [from, to] = [to, from];
  if (from) {
    parts.push('created_at >= $1');
    params.push(startOfDay(from).toISOString());
  }
  if (to) {
    parts.push(`created_at <= $${params.length + 1}`);
    params.push(endOfDay(to).toISOString());
  }
  return {
    clause: parts.length ? `AND ${parts.join(' AND ')}` : '',
    params,
  };
}

function deletedFilter(includeDeleted: boolean): string {
  return includeDeleted ? '' : 'AND deleted_at IS NULL';
}

/**
 * Maximum number of bound values per query. SQLite tolerates far more, but a
 * fixed cut makes the query independent of the vault's size.
 */
const IN_CHUNK = 400;

/**
 * Runs a query with an `IN (...)` list without writing the values into the
 * SQL string.
 *
 * The predecessor built the list by string concatenation. The IDs in it
 * are not necessarily assigned by the app: a backup import takes them verbatim
 * from the file, and on the next export they ended up unbound in
 * `db.select`. sqlx splits SQL at `;` and runs every statement
 * (`sqlx-sqlite/src/statement/virtual.rs`), so a crafted
 * backup could execute arbitrary SQL — a second-order
 * injection, triggered only by a later, harmless-looking action.
 */
async function selectWhereIn(
  db: Awaited<ReturnType<typeof getDb>>,
  buildSql: (placeholders: string) => string,
  rows: Row[],
  field: string = 'id',
): Promise<Row[]> {
  const ids = rows.map((r) => String(r[field]));
  const out: Row[] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const chunk = ids.slice(i, i + IN_CHUNK);
    const placeholders = chunk.map((_, n) => `$${n + 1}`).join(',');
    out.push(...(await db.select<Row[]>(buildSql(placeholders), chunk)));
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Export
// ─────────────────────────────────────────────────────────────────────────────

/** Everything in the vault — trash and settings included. The selection
 *  of the automatic backup: one with gaps would be a trap. */
export const FULL_BACKUP_OPTIONS: Required<BackupOptions> = {
  ...ALL_ENTRIES,
  ...allKinds(),
  dateFrom: '',
  dateTo: '',
  includeDeleted: true,
  includeSettings: true,
};

/**
 * The rows of `blocks` of these owners, as the file carries them (without
 * `row_id`, which is the vault's own, and `text`, which follows from the
 * block), in owner and position order. Their pictures go into `into`, from
 * the blocks themselves (`blockRefs`): a picture that only stands in a
 * block's JSON — a canvas background, a copy's image prefill — comes along too.
 */
async function exportBlockRows(
  db: Awaited<ReturnType<typeof getDb>>, kind: BlockOwnerKind, owners: Row[], into: Set<string>,
): Promise<Row[]> {
  const { column } = OWNER[kind];
  const rows = await selectWhereIn(
    db, (ph) => `SELECT * FROM blocks WHERE ${column} IN (${ph}) ORDER BY ${column}, position`, owners,
  );
  for (const row of rows) {
    delete row.row_id;
    delete row.text;
    for (const ref of blockRefs(fromBlockRow(row as StoredBlockRow))) {
      if (ref.kind === 'image') into.add(ref.target);
    }
    // And every stored name anywhere in the row, as the image cleanup keeps them
    // (`collectUsedImageFilenames`): a block `blockRefs` cannot fully read
    // (broken JSON, a newer type) still takes its pictures along.
    for (const key of ['title', 'config', 'data', 'attrs', 'html']) {
      if (typeof row[key] === 'string') storedImageNamesIn(row[key]).forEach((name) => into.add(name));
    }
  }
  return rows;
}

/**
 * Where the icon columns of `ICON_FIELDS` travel in a backup's `data`. A
 * table missing here would lose its icons on the way.
 */
const ICON_DATA_KEYS: Record<string, keyof VaultData> = {
  entries: 'entries',
  templates: 'templates',
  block_definitions: 'blockDefinitions',
  languages: 'languages',
  views: 'views',
};

/**
 * The icon files the rows of a vault's content name: the icon columns
 * (`ICON_FIELDS`), every stored name in the block rows' `config` (a
 * custom block's copy carries its icon there) and, where the settings come
 * along, the icons of the rail's groups. A name that is no file in
 * `icons/` — a picture of a block — is skipped.
 */
async function iconNamesOf(data: VaultData, settings: unknown): Promise<string[]> {
  const names = new Set<string>(railIconFiles(importableSettings(settings)?.rail.layout ?? { slots: [], hidden: [] }));
  for (const { table, column } of ICON_FIELDS) {
    const rows = data[ICON_DATA_KEYS[table]] as Row[] | undefined;
    for (const row of rows ?? []) {
      const name = storedImageName(typeof row[column] === 'string' ? row[column] : null);
      if (name) names.add(name);
    }
  }
  for (const row of data.blocks ?? []) {
    if (typeof row.config === 'string') storedImageNamesIn(row.config).forEach((name) => names.add(name));
  }
  const stored = await iconFileNames();
  return [...names].filter((name) => stored.has(name));
}

/**
 * Points every icon column of the file's rows at the name its icon was
 * stored under here (`iconMap`, from the archive); a view's line symbol
 * (`lib/viewSymbols.ts`) stays as it is. A value that is neither an
 * emoji, a known symbol on a view nor an icon the file brings (a data
 * URL, a name without its file, a symbol this version does not have or on
 * another row) is dropped, so that the row falls back to its default icon.
 */
/** One icon value of `remapIconColumns`: the file's new name, a view's known symbol, an emoji, or `''`. */
function remapIcon(table: string, value: string, iconMap: ReadonlyMap<string, string>): string {
  const name = storedImageName(value);
  if (name) return iconMap.get(name) ?? '';
  if (isSymbolIconValue(value)) return table === 'views' && viewSymbol(value) ? value : '';
  return plausibleEmoji(value);
}

function remapIconColumns(data: VaultData, iconMap: ReadonlyMap<string, string>): VaultData {
  const out: VaultData = { ...data };
  for (const { table, column } of ICON_FIELDS) {
    const key = ICON_DATA_KEYS[table];
    const rows = data[key] as unknown;
    if (!Array.isArray(rows)) continue;
    (out as Record<string, unknown>)[key] = rows.map((row: unknown) => {
      if (typeof row !== 'object' || row === null) return row;
      const value = (row as Row)[column];
      if (typeof value !== 'string' || !value) return row;
      const next = remapIcon(table, value, iconMap);
      return next === value ? row : { ...row, [column]: next || null };
    });
  }
  return out;
}

/**
 * A vault's content according to `options`, with the stored names of the
 * pictures and icons it names — their files go into the archive beside it.
 * For `raw`, a raw backup's database: its settings come along instead of the
 * active vault's, and no icons are looked up here. Writes nothing; the
 * schema harness calls it directly.
 */
export async function collectVaultContent(
  db: Awaited<ReturnType<typeof getDb>>,
  options: BackupOptions,
  raw?: { settings: unknown },
): Promise<{ content: VaultContent; images: string[]; icons: string[] }> {
  const data: VaultData = {};
  const allImagePaths = new Set<string>();

  const { clause: dateClause, params: dateParams } = buildDateFilter(options.dateFrom, options.dateTo);
  const deletedClause = deletedFilter(options.includeDeleted);

  // ── Entries ──────────────────────────────────────────────────────────────
  // One table, one array — the selection by category decides which come
  // along. An entry whose category is in the trash counts as uncategorized,
  // as everywhere it is shown.
  if (selectsEntries(options)) {
    const live = new Set((await db.select<{ id: string }[]>('SELECT id FROM categories WHERE deleted_at IS NULL')).map((r) => r.id));
    const rows = await db.select<Row[]>(`SELECT * FROM entries WHERE 1=1 ${dateClause} ${deletedClause}`, dateParams);
    data.entries = await withTagLists(db, 'entry', rows.filter((row) => entrySelected(row, options, live)));
    collectImageRefs('entries', data.entries, allImagePaths);
    data.blocks = await exportBlockRows(db, 'entry', data.entries, allImagePaths);
  }

  // ── Views ────────────────────────────────────────────────────────────────
  // Trashed ones only with the trash, like the entries.
  if (options.includeViews) {
    data.views = await db.select<Row[]>(`SELECT * FROM views WHERE 1=1 ${deletedClause}`);
  }

  // ── Tags ─────────────────────────────────────────────────────────────────
  // With the trash, the tags in it too: entries keep carrying their IDs.
  if (options.includeTags) {
    data.tags = await db.select<Row[]>(`SELECT * FROM tags WHERE 1=1 ${deletedClause}`);
  }

  // ── Tasks ────────────────────────────────────────────────────────────────
  if (options.includeTasks) {
    data.tasks = await withTagLists(db, 'task', await db.select<Row[]>(
      `SELECT * FROM tasks WHERE 1=1 ${dateClause} ${deletedClause}`,
      dateParams,
    ));
    // The pictures in the descriptions travel with them.
    collectImageRefs('tasks', data.tasks, allImagePaths);
    data.taskLinks = await selectWhereIn(
      db,
      (ph) => `SELECT * FROM task_links WHERE task_id IN (${ph})`,
      data.tasks ?? [],
    );
  }

  // ── Images ───────────────────────────────────────────────────────────────
  // The pictures taken into "Images" belong to no module: all of them, trash
  // included, with their files — like the templates, one list, no date question.
  if (options.includeImages) {
    data.vaultImages = await withTagLists(db, 'image', await db.select<Row[]>(`SELECT * FROM images`));
    for (const row of data.vaultImages) {
      const file = storedImageName(typeof row.file === 'string' ? row.file : null);
      if (file) allImagePaths.add(file);
    }
  }

  // ── Categories ───────────────────────────────────────────────────────────
  // The one list, all of it. Soft-deleted categories too: their contents are
  // exported along and need their counterpart, otherwise the import fails on
  // the foreign key. Without them the file's entries and tasks carry no
  // category (below, and `vaultContentOf` on reading).
  data.categories = options.includeCategories ? await db.select<Row[]>(`SELECT * FROM categories`) : [];
  // The categories are read after their contents, and deleting or
  // merging a category runs over several statements without a
  // transaction. If it fell exactly in between, a content would carry a category
  // that is missing from the file — and the import would reject the whole backup
  // (`assertPayloadReferencesResolve`). "Uncategorized" is what
  // deleting does to these rows anyway. On a merge the
  // backup loses the assignment to the target category for these rows — accepted,
  // the window is a few statements wide. The tables: `CATEGORIZED_TABLES`.
  const known = new Set(data.categories.map((c) => String(c.id)));
  for (const rows of [data.entries, data.tasks]) {
    for (const row of rows ?? []) {
      if (row.category_id != null && !known.has(String(row.category_id))) row.category_id = null;
    }
  }
  if (!data.categories.length) delete data.categories;

  // ── Custom blocks ────────────────────────────────────────────────────────
  // The vault's own blocks. All of it, trash included —
  // one list, no date question.
  if (options.includeBlocks) {
    data.blockDefinitions = await db.select<Row[]>(`SELECT * FROM block_definitions`);
    // The image defaults travel along, even if no copy uses them yet.
    for (const row of data.blockDefinitions) {
      definitionImageRefs(parseDefinitionElements(row.elements)).forEach((ref) => allImagePaths.add(ref));
    }
  }

  // ── Templates ────────────────────────────────────────────────────────────
  // Like the custom blocks: all of it, trash included, with the images in the block stack.
  if (options.includeTemplates) {
    data.templates = await withTagLists(db, 'template', await db.select<Row[]>(`SELECT * FROM templates`));
    // Their tasks in the row, like the tags: `[{ title }]`.
    const templateTasks = await readTemplateTasks(db);
    for (const row of data.templates) row.tasks = (templateTasks.get(String(row.id)) ?? []).map(({ title }) => ({ title }));
    data.blocks = [...(data.blocks ?? []), ...await exportBlockRows(db, 'template', data.templates, allImagePaths)];
  }

  // ── Lexicon ──────────────────────────────────────────────────────────────
  // Languages and vocabulary travel together and in full, trash included: it is
  // one list, no date question — like the custom blocks and the templates.
  if (options.includeLexicon) {
    data.languages = await db.select<Row[]>(`SELECT * FROM languages`);
    data.lexiconEntries = await db.select<Row[]>(`SELECT * FROM lexicon_entries`);
  }

  // ── Own symbols ──────────────────────────────────────────────────────────
  // Always and in full, like the lexicon: a short list, path data in the row.
  data.symbols = await db.select<Row[]>('SELECT * FROM symbols');

  const content: VaultContent = {
    exportedAt: new Date().toISOString(),
    filters: options,
    data,
    ...(options.includeSettings && {
      settings: raw ? raw.settings : useSettingsStore.getState().settings,
    }),
  };
  // A raw backup's pictures come from its own archive, not from this vault's folders.
  // Without "Images" no picture file goes along: the rows still name theirs.
  return { content, images: options.includeImages ? [...allImagePaths] : [], icons: raw ? [] : await iconNamesOf(data, content.settings) };
}

/** A file's settings with the icons of the rail's groups under the names they were stored under here (`iconMap`). */
function withStoredIcons(settings: VaultSettings, iconMap: ReadonlyMap<string, string>): VaultSettings {
  return { ...settings, rail: { ...settings.rail, layout: renameRailIconFiles(settings.rail.layout, iconMap) } };
}

/** The name a vault file gets in the save dialog. */
export function vaultFileName(date = new Date()): string {
  return `emerald-backup-${date.toISOString().slice(0, 10)}.vault.emerald`;
}

/**
 * Writes the vault's content as a `.vault.emerald` at `path`, without a
 * dialog: the manifest of the kind `vault`, the pictures and icons as members
 * of the archive (read from the vault by Rust, never through here).
 */
export async function writeVaultFile(path: string, options: BackupOptions, protection: EmeraldProtection): Promise<void> {
  const { content, images, icons } = await collectVaultContent(await getDb(), options);
  await writeArchive(path, 'vault', JSON.stringify(vaultManifestOf(content)), images.map((name) => ({ name })), icons, protection);
}

/** Resolves to `false` when the save dialog was cancelled — nothing was
 *  written, and the UI must not report success then. */
export async function exportDatabase(
  options: BackupOptions,
  protection: EmeraldProtection = { type: 'vaultKey' },
): Promise<boolean> {
  // The dialog opens in the active vault's `export/` folder, like every export.
  const savePath = await save({
    defaultPath: await exportDefaultPath(vaultFileName()),
    filters: [{ name: 'Emerald', extensions: ['emerald'] }],
  });
  if (!savePath) return false;

  // By default under the vault's key, with its `vault.key` in the header
  // (`emerald_file.rs`) — opens with the password that applies now.
  await writeVaultFile(withEmeraldEnding(savePath, '.vault.emerald'), options, protection);
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Open + preview
// ─────────────────────────────────────────────────────────────────────────────

/**
 * An opened `.vault.emerald`: its content and what the import offers from it.
 * Its pictures wait in the file under `ticket` until the import stores them;
 * whoever drops it closes it (`closeImportSource`).
 */
export interface OpenedVaultFile {
  ticket: string;
  content: VaultContent;
  preview: BackupPreview;
}

/**
 * A file opened by the import window as a vault's content — still
 * open. A raw backup's content is read from its database first.
 */
export async function openedVaultFile(opened: OpenedArchive): Promise<OpenedVaultFile> {
  const content = opened.kind === 'raw' ? await rawBackupContent(opened) : vaultContentOf(opened.manifest);
  return { ticket: opened.ticket, content, preview: previewOf(content) };
}

/** When a raw backup was written, from its manifest — `null` if it does not say. */
function rawBackupDate(manifest: string): string | null {
  try {
    const parsed: unknown = JSON.parse(manifest);
    const created = isRecord(parsed) ? parsed.createdAt : null;
    return typeof created === 'string' && !Number.isNaN(Date.parse(created)) ? created : null;
  } catch {
    return null;
  }
}

/**
 * Brings a raw backup's database to this version's schema, as opening a vault
 * does (`runMigrations`). One without any schema is no vault's, one from
 * before the fresh start or from a newer app is refused — before anything is
 * written. The copy is the backup's, not the vault's: what the migrations
 * change there is thrown away with it.
 */
export async function prepareRawDatabase(db: Database): Promise<void> {
  const stamped = await db.select<{ n: number }[]>(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'schema_version'",
  );
  if (!stamped[0]?.n) throw new EmeraldNotice(i18n.t('emeraldImport.unsupported'));
  try {
    await runMigrations(db);
  } catch (err) {
    const version = vaultVersionErrorOf(err);
    if (version === VAULT_TOO_NEW) throw new EmeraldNotice(i18n.t('emeraldImport.newVersion'));
    if (version === VAULT_OUTDATED) throw new EmeraldNotice(i18n.t('emeraldImport.oldVersion'));
    throw err;
  }
}

/**
 * The content of a raw backup: its database unpacked beside the active vault
 * and opened under the backup's own key (`open_raw_backup_db`), read whole
 * like a vault, then closed and removed again. Its pictures stay in the file
 * until the import stores them.
 */
async function rawBackupContent(opened: OpenedArchive): Promise<VaultContent> {
  // With no vault open (the vault picker's "From backup"), Rust unpacks it in
  // a folder of its own below the app's data (an empty id).
  const vaults = useVaultStore.getState();
  const vaultId = hasActiveVault(vaults) && !vaults.openFailed ? vaults.activeVaultId : '';
  let handle: string;
  try {
    handle = await invoke<string>('open_raw_backup_db', { ticket: opened.ticket, vaultId });
  } catch (err) {
    // A half-unpacked file goes as well — and the folder of its own, without a vault.
    await invoke('discard_raw_backup_db', { vaultId }).catch(() => undefined);
    const notice = noticeFor(err);
    throw notice ? new EmeraldNotice(notice) : err;
  }
  try {
    const db = Database.fromHandle(handle);
    await prepareRawDatabase(db);
    let settings: unknown;
    try {
      settings = opened.settings === undefined ? undefined : JSON.parse(opened.settings);
    } catch {
      // Unreadable settings: the backup is still one, without them.
    }
    const { content } = await collectVaultContent(db, FULL_BACKUP_OPTIONS, { settings });
    // The day of the backup, not of this reading.
    return { ...content, exportedAt: rawBackupDate(opened.manifest) ?? content.exportedAt };
  } finally {
    await invoke('discard_raw_backup_db', { vaultId })
      .catch((err: unknown) => console.warn('[backup] raw backup database left behind:', err));
  }
}

/**
 * The file's pictures and icons stored in the active vault. Opening read only
 * the parts it needed: a damaged picture further in shows only here, and is
 * named like any other damage of a file.
 */
async function storeFiles(file: OpenedVaultFile, images: boolean): Promise<StoredArchiveFiles> {
  try {
    return await storeArchiveFiles(file.ticket, { images });
  } catch (err) {
    const notice = noticeFor(err);
    throw notice ? new EmeraldNotice(notice) : err;
  }
}

/** Rows that are not in the trash. */
const liveRows = (rows: Row[] | undefined) => (rows ?? []).filter((r) => isRecord(r) && r.deleted_at == null);

/** The entries that show a picture: by a block that names one (`blockRefs`). */
function entriesWithPictures(blocks: Row[] | undefined): Set<string> {
  const out = new Set<string>();
  for (const row of blocks ?? []) {
    if (!isRecord(row) || typeof row.entry_id !== 'string' || out.has(row.entry_id)) continue;
    const stored = fileBlockRow(row);
    if (stored && blockRefs(fromBlockRow(stored)).some((ref) => ref.kind === 'image')) out.add(row.entry_id);
  }
  return out;
}

/** What the import offers to choose from: the categories in use and how many entries each holds, and how much of each kind. */
function previewOf(backup: VaultContent): BackupPreview {
  const d = backup.data;
  const entries = d.entries ?? [];
  const known = new Set((d.categories ?? []).map((c) => String(c.id)));
  const entryCounts: Record<string, number> = {};
  let uncategorizedCount = 0;
  for (const row of entries) {
    const category = row.category_id == null ? null : String(row.category_id);
    if (category === null || !known.has(category)) uncategorizedCount += 1;
    else entryCounts[category] = (entryCounts[category] ?? 0) + 1;
  }
  // Only show categories that are actually used by entries or tasks in this backup.
  const usedCatIds = new Set([...entries, ...(d.tasks ?? [])].map((r) => String(r.category_id)));
  const pictured = entriesWithPictures(d.blocks);
  return {
    exportedAt: backup.exportedAt,
    entriesCount: entries.length,
    uncategorizedCount,
    entryCounts,
    templatesCount: d.templates?.length ?? 0,
    taskCount: d.tasks?.length ?? 0,
    languagesCount: d.languages?.length ?? 0,
    categories: (d.categories ?? []).filter((c) => usedCatIds.has(String(c.id))) as BackupCategoryEntry[],
    hasSettings: isRecord(backup.settings),
    counts: {
      includeTasks: liveRows(d.tasks).length,
      includeCategories: liveRows(d.categories).length,
      includeTemplates: liveRows(d.templates).length,
      includeViews: liveRows(d.views).length,
      includeBlocks: liveRows(d.blockDefinitions).length,
      includeTags: liveRows(d.tags).length,
      includeImages: picturesNamedIn(d).size,
      includeLexicon: liveRows(d.languages).length,
    },
    has: {
      includeTasks: Array.isArray(d.tasks),
      includeCategories: Array.isArray(d.categories),
      includeTemplates: Array.isArray(d.templates),
      includeViews: Array.isArray(d.views),
      includeBlocks: Array.isArray(d.blockDefinitions),
      includeTags: Array.isArray(d.tags),
      includeImages: Array.isArray(d.vaultImages),
      includeLexicon: Array.isArray(d.languages),
    },
    entryFacts: entries.map((row) => ({
      category: row.category_id == null || !known.has(String(row.category_id)) ? null : String(row.category_id),
      tags: tagIdList(row.tags),
      images: pictured.has(String(row.id)),
      created: typeof row.created_at === 'string' ? row.created_at : '',
      deleted: row.deleted_at != null,
    })),
  };
}

/**
 * The picture files a file's rows name — every stored name in them, the
 * icons left out. An estimate for the card's number, the archive is not
 * counted: what the rows name is what the import would bring.
 */
function picturesNamedIn(d: VaultData): Set<string> {
  const names = new Set<string>();
  for (const rows of Object.values(d)) {
    if (Array.isArray(rows)) storedImageNamesIn(JSON.stringify(rows)).forEach((name) => names.add(name));
  }
  // A block copy's icon in its `config` stays counted: rare, and the number is an estimate.
  for (const { table, column } of ICON_FIELDS) {
    for (const row of (d[ICON_DATA_KEYS[table]] as Row[] | undefined) ?? []) {
      const icon = storedImageName(typeof row?.[column] === 'string' ? row[column] : null);
      if (icon) names.delete(icon);
    }
  }
  return names;
}

/**
 * The export's numbers: how much of each kind the vault holds (not in the
 * trash), with the size of its picture files, and its entries as their needs.
 */
export async function vaultKindCounts(
  db: Awaited<ReturnType<typeof getDb>>,
  pictureFiles: readonly { bytes: number }[],
): Promise<{ counts: KindCounts; entryFacts: EntryFact[] }> {
  const count = async (table: string) => (await db.select<{ n: number }[]>(`SELECT COUNT(*) AS n FROM ${table} WHERE deleted_at IS NULL`))[0]?.n ?? 0;
  const entries = await db.select<Row[]>('SELECT id, category_id, created_at, deleted_at FROM entries');
  const tags = await readTagLinks(db, 'entry', entries.map((r) => String(r.id)));
  const pictured = new Set((await db.select<{ id: string }[]>(
    "SELECT DISTINCT b.entry_id AS id FROM block_refs r JOIN blocks b ON b.row_id = r.block_row WHERE r.target_kind = 'image' AND b.entry_id IS NOT NULL",
  )).map((r) => r.id));
  const live = new Set((await db.select<{ id: string }[]>('SELECT id FROM categories WHERE deleted_at IS NULL')).map((r) => r.id));
  return {
    counts: {
      includeTasks: await count('tasks'),
      includeCategories: await count('categories'),
      includeTemplates: await count('templates'),
      includeViews: await count('views'),
      includeBlocks: await count('block_definitions'),
      includeTags: await count('tags'),
      includeImages: pictureFiles.length,
      includeLexicon: await count('languages'),
      imageBytes: pictureFiles.reduce((sum, file) => sum + file.bytes, 0),
    },
    entryFacts: entries.map((row) => ({
      category: row.category_id != null && live.has(String(row.category_id)) ? String(row.category_id) : null,
      tags: tags.get(String(row.id)) ?? [],
      images: pictured.has(String(row.id)),
      created: String(row.created_at ?? ''),
      deleted: row.deleted_at != null,
    })),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Image restore helpers
// ─────────────────────────────────────────────────────────────────────────────

function remapPaths(value: unknown, pathMap: Map<string, string>): unknown {
  return typeof value === 'string' ? renameAll(value, pathMap) : value;
}

/** Rewrite brought-along definitions onto this vault: image defaults, link defaults (on merge the new IDs) and a link field's category filter. */
export function remapDefinitionRows(
  rows: unknown, pathMap: Map<string, string>,
  { link, category }: { link?: LinkDefaultResolver; category?: (id: string) => string | undefined } = {},
): unknown {
  if (!Array.isArray(rows)) return rows;
  return rows.map((r) => {
    if (typeof r !== 'object' || r === null) return r;
    const elements = remapDefinitionDefaults((r as Row).elements, (name) => pathMap.get(name) ?? name, link);
    return { ...r, elements: category ? remapDefinitionCategories(elements, category) : elements };
  });
}

function remapRow(row: Row, fields: string[], pathMap: Map<string, string>): Row {
  const out = { ...row };
  for (const f of fields) {
    if (out[f] != null) out[f] = remapPaths(out[f], pathMap);
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Insert helpers (used by both replace and merge)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Rows come from a parsed backup file (untrusted JSON) — their keys must never
 * be concatenated into SQL as-is. We only allow columns that PRAGMA table_info
 * reports for the real (hardcoded) target table, so a crafted backup can at
 * worst omit/skip a column, never inject SQL through the column list.
 */
async function insertRows(
  db: Awaited<ReturnType<typeof getDb>>,
  table: string,
  rows: Row[],
  orIgnore = false,
): Promise<void> {
  if (!rows.length) return;
  const tableInfo = await db.select<{ name: string }[]>(`PRAGMA table_info(${table})`);
  const validColumns = new Set(tableInfo.map((c) => c.name));
  const cols = Object.keys(rows[0]).filter((c) => validColumns.has(c));
  if (!cols.length) return;
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
  const sql = `INSERT ${orIgnore ? 'OR IGNORE ' : ''}INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`;
  // One transaction per chunk instead of one per row — otherwise SQLite commits the
  // file once for every row. Chunks, so that no IPC message carries the
  // entire content of a large backup.
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    await db.batch(rows.slice(i, i + INSERT_CHUNK).map((row) => [sql, cols.map((c) => row[c])] as const));
  }
}

/** Rows per `batch` in `insertRows`. */
const INSERT_CHUNK = 500;

/**
 * The custom blocks of a backup: by ID, `INSERT OR IGNORE` — a
 * definition that already exists here (also in the trash) stays as it
 * is; the import deletes none ("Replace vault" empties the vault before). The copies in the
 * entries carry their elements themselves, a differing version here changes
 * nothing about them. Crafted `elements`/`display` are caught on reading
 * (`fromRow.blockDefinition` validates as for content).
 *
 * The file is foreign: every row is first brought into the complete column shape
 * — `insertRows` takes the columns of the first row, and a row
 * without a required column would abort the INSERT. Anything without a usable ID is dropped.
 */
export async function insertBlockDefinitions(
  db: Awaited<ReturnType<typeof getDb>>,
  rows: unknown,
): Promise<void> {
  if (!Array.isArray(rows)) return;
  const now = nowIso();
  const text = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
  const json = (v: unknown, fallback: string) => (typeof v === 'string' ? v : JSON.stringify(v ?? JSON.parse(fallback)));
  const normalized = rows
    .filter((r): r is Row => typeof r === 'object' && r !== null && isDefinitionId((r as Row).id))
    .map((r) => ({
      id: r.id as string,
      name: text(r.name, ''),
      icon: text(r.icon, '') || DEFAULT_DEFINITION_ICON,
      elements: json(r.elements, '[]'),
      display: json(r.display, '{}'),
      sort_order: Number.isFinite(r.sort_order) ? r.sort_order : 0,
      created_at: text(r.created_at, now),
      updated_at: text(r.updated_at, now),
      deleted_at: typeof r.deleted_at === 'string' ? r.deleted_at : null,
    }));
  await insertRows(db, 'block_definitions', normalized, true);
}

/**
 * The pictures of "Images" from a file: like the templates never deleted,
 * missing ones added — by file, since a file is one picture. The file name
 * follows the images stored here (`pathMap`). An ID already taken by another
 * picture gets a new one.
 */
async function insertVaultImages(
  db: Awaited<ReturnType<typeof getDb>>,
  rows: unknown,
  pathMap: Map<string, string>,
): Promise<void> {
  if (!Array.isArray(rows)) return;
  const local = await db.select<{ id: string; file: string }[]>('SELECT id, file FROM images');
  const files = new Set(local.map((r) => r.file));
  const ids = new Set(local.map((r) => r.id));
  const fresh: Row[] = [];
  for (const raw of rows) {
    if (typeof raw !== 'object' || raw === null) continue;
    const row = raw as Row;
    const before = typeof row.file === 'string' ? row.file : '';
    const file = storedImageName(pathMap.get(before) ?? before);
    if (!file || files.has(file)) continue;
    files.add(file);
    const id = typeof row.id === 'string' && /^[\w-]{1,100}$/.test(row.id) && !ids.has(row.id) ? row.id : generateId();
    ids.add(id);
    const at = typeof row.created_at === 'string' ? row.created_at : nowIso();
    fresh.push({
      ...row,
      id,
      file,
      // Live, whatever the file says: a picture arriving in the trash would be
      // purged on a later open, and its file with it, though this vault's own
      // texts may show it.
      deleted_at: null,
      created_at: at,
      updated_at: typeof row.updated_at === 'string' ? row.updated_at : at,
    });
  }
  await insertRows(db, 'images', fresh);
  await insertTagLinks(db, 'image', fresh, (id) => id);
}

/**
 * The templates of a backup: by ID, `INSERT OR IGNORE` like the custom
 * blocks — an existing template (also in the trash, also the built-in
 * sigil template) stays as it is, none is deleted. New ones go to the end
 * of the list in their order.
 *
 * The file is foreign: every row runs through `fromRow.template` as on
 * reading; its blocks come as rows (`insertImportedBlocks`). Which category
 * starts with it is the category's business (`applyStartTemplates`).
 */
async function insertTemplates(
  db: Awaited<ReturnType<typeof getDb>>,
  rows: unknown,
): Promise<string[]> {
  if (!Array.isArray(rows)) return [];
  const local = (await db.select<Row[]>('SELECT * FROM templates')).map(fromRow.template);
  const known = new Set(local.map((t) => t.id));

  const now = nowIso();
  const fresh = rows
    .filter((r): r is Row => typeof r === 'object' && r !== null && isTemplateId((r as Row).id))
    .map((r) => ({ ...fromRow.template(r), tasks: templateTasksFrom(r.tasks) }))
    .sort((a, b) => a.sort_order - b.sort_order)
    // An ID that is already there — also a second row of the same ID in the file — does not get in.
    .filter((t) => !known.has(t.id) && !!known.add(t.id));
  let sortOrder = await nextTemplateSortOrder(db);
  const normalized = fresh.map((t) => {
    return templateToRow({
      ...t,
      content: '',
      sort_order: sortOrder++,
      created_at: t.created_at || now,
      updated_at: t.updated_at || now,
    });
  });
  await insertRows(db, 'templates', normalized, true);
  const inserted = new Set(normalized.map((t) => t.id));
  await insertTagLinks(db, 'template', fresh.map((t) => ({ id: t.id, tags: t.tags })), (id) => (inserted.has(id) ? id : undefined));
  const tasks = fresh.filter((t) => t.tasks.length).flatMap((t) => templateTaskStatements(t.id, t.tasks));
  if (tasks.length) await db.batch(tasks);
  return normalized.map((t) => t.id);
}

/** Statements per `batch` when inserting block rows — a block is a few of them. */
const BLOCK_BATCH = 500;

/** A row of `data.blocks` in the shape `fromBlockRow` reads — the file is foreign, so every value is checked. */
function fileBlockRow(row: Row): StoredBlockRow | null {
  if (typeof row.id !== 'string' || !row.id || typeof row.type !== 'string' || !row.type) return null;
  return {
    id: row.id,
    type: row.type,
    version: Number.isInteger(row.version) && row.version > 0 ? row.version : null,
    hidden: row.hidden === 1 ? 1 : 0,
    title: asString(row.title),
    config: asString(row.config),
    data: asString(row.data),
    attrs: asString(row.attrs),
    html: asString(row.html) ?? '',
  };
}

/**
 * The blocks of a file, for the owners the import has just inserted:
 * `owners` maps an owner's ID in the file to its ID here (a merge's fresh one), and
 * an owner not in it — filtered out, or a template that already existed here —
 * gets none. Each block goes through `remapBlock` (pictures, the tags it
 * gives, the categories it names, and on a merge the IDs) and keeps its position and time
 * (`copyBlockStatements`); `block_refs` is written from it.
 */
async function insertImportedBlocks(
  db: Awaited<ReturnType<typeof getDb>>,
  rows: Row[] | undefined,
  kind: BlockOwnerKind,
  owners: ReadonlyMap<string, string>,
  remap: BlockRemap,
): Promise<void> {
  if (!Array.isArray(rows) || !rows.length || !owners.size) return;
  const { column } = OWNER[kind];
  const byOwner = new Map<string, CopiedBlock[]>();
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue;
    const owner = typeof row[column] === 'string' ? owners.get(row[column]) : undefined;
    if (owner === undefined) continue;
    const stored = fileBlockRow(row);
    if (!stored) continue;
    const list = byOwner.get(owner) ?? [];
    list.push({
      block: remapBlock(fromBlockRow(stored), remap),
      position: typeof row.position === 'string' ? row.position : null,
      updatedAt: typeof row.updated_at === 'string' && row.updated_at ? row.updated_at : null,
    });
    byOwner.set(owner, list);
  }
  const now = nowIso();
  let batch: Statement[] = [];
  for (const [id, copies] of byOwner) {
    batch.push(...copyBlockStatements({ kind, id }, copies, now));
    if (batch.length >= BLOCK_BATCH) {
      await db.batch(batch);
      batch = [];
    }
  }
  if (batch.length) await db.batch(batch);
}

/**
 * The lexicon of a backup: by ID, `INSERT OR IGNORE` like the custom
 * blocks and the templates — a language that already exists here (also in the
 * trash) stays as it is; none is deleted, not even on
 * replace. New ones go to the end of the list in their order.
 *
 * The vocabulary comes afterwards, and only for a language that really
 * exists here: `lexicon_entries.language_id` carries a foreign key, a word
 * without its language would make the whole import fail. So for an already
 * existing language the brought-along vocabulary **is added**; it
 * gets new slots at the end of its list, otherwise two words would sit on
 * the same `sort_order` and the order would be random.
 *
 * The file is foreign: every row runs through `fromRow.*` as on reading, and
 * whatever has no ID is dropped.
 */
async function insertLexicon(
  db: Awaited<ReturnType<typeof getDb>>,
  languageRows: unknown,
  entryRows: unknown,
): Promise<void> {
  const now = nowIso();
  const rows = <T,>(value: unknown, read: (row: Row) => T): T[] => (Array.isArray(value) ? value : [])
    .filter((r): r is Row => typeof r === 'object' && r !== null && typeof r.id === 'string' && !!r.id)
    .map(read);

  const known = new Set(
    (await db.select<Row[]>('SELECT id FROM languages')).map((r) => String(r.id)),
  );

  const fresh: Language[] = [];
  for (const language of rows(languageRows, fromRow.language).sort((a, b) => a.sort_order - b.sort_order)) {
    // An ID that is already there — also a second row of the same ID in the file — does not get in.
    if (known.has(language.id)) continue;
    known.add(language.id);
    fresh.push(language);
  }
  let languageOrder = await nextLanguageSortOrder(db);
  await insertRows(db, 'languages', fresh.map((l) => ({
    id: l.id,
    name: l.name,
    icon: l.icon || DEFAULT_LANGUAGE_ICON,
    alphabet: alphabetToJson(l.alphabet),
    sort_order: languageOrder++,
    created_at: l.created_at || now,
    updated_at: l.updated_at || now,
    deleted_at: l.deleted_at,
  })), true);

  // `known` now holds exactly the languages of this vault: the ones found and
  // the ones just inserted. A second SELECT is not needed for that.
  const entryOrder = new Map<string, number>();
  const entries: Row[] = [];
  for (const entry of rows(entryRows, fromRow.lexiconEntry).sort((a, b) => a.sort_order - b.sort_order)) {
    if (!known.has(entry.language_id)) continue;
    const next = entryOrder.get(entry.language_id) ?? await nextEntrySortOrder(db, entry.language_id);
    entryOrder.set(entry.language_id, next + 1);
    entries.push({
      id: entry.id,
      language_id: entry.language_id,
      term: entry.term,
      translation: entry.translation,
      pronunciation: entry.pronunciation,
      note: entry.note,
      sort_order: next,
      created_at: entry.created_at || now,
      updated_at: entry.updated_at || now,
    });
  }
  await insertRows(db, 'lexicon_entries', entries, true);
}

/**
 * The own symbols of a backup: by ID, `INSERT OR IGNORE` like the lexicon —
 * one that exists here stays; the import deletes none ("Replace vault" empties the vault before). The file
 * is foreign: a row without an id or usable path data is dropped.
 */
async function insertSymbols(db: Awaited<ReturnType<typeof getDb>>, symbolRows: unknown): Promise<void> {
  const symbols = (Array.isArray(symbolRows) ? symbolRows : [])
    .filter((r): r is Row => typeof r === 'object' && r !== null)
    .map(readUserSymbol)
    .filter((s): s is UserSymbol => !!s);
  await insertRows(db, 'symbols', symbols.map((s) => ({ ...s })), true);
}

// ─────────────────────────────────────────────────────────────────────────────
// Replace import
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The file's content as far as it was chosen: every kind on its own. The
 * categories stay even when not chosen — the entries and views still find
 * the vault's own of the same name through them; only new ones are not made
 * then (`importCategories`).
 */
export function applyTypeFilters(d: VaultData, f: KindSelection & EntrySelection): VaultData {
  const known = new Set((d.categories ?? []).map((c) => String(c.id)));
  const anyEntries = selectsEntries(f);
  const entries = anyEntries ? (d.entries ?? []).filter((row) => entrySelected(row, f, known)) : [];
  const owners = new Set(entries.map((row) => String(row.id)));
  return {
    ...d,
    entries,
    // The blocks of the entries chosen, and the templates' with the templates.
    blocks: (d.blocks ?? []).filter((row) => isRecord(row) && (
      (typeof row.entry_id === 'string' && owners.has(row.entry_id))
      || (f.includeTemplates && typeof row.template_id === 'string'))),
    blockDefinitions:   f.includeBlocks       ? d.blockDefinitions  : [],
    templates:          f.includeTemplates    ? d.templates         : [],
    views:              f.includeViews        ? d.views             : [],
    tasks:              f.includeTasks        ? d.tasks             : [],
    taskLinks:          f.includeTasks        ? d.taskLinks         : [],
    tags:               f.includeTags         ? d.tags              : [],
    vaultImages:        f.includeImages       ? d.vaultImages       : [],
    languages:          f.includeLexicon      ? d.languages         : [],
    lexiconEntries:     f.includeLexicon      ? d.lexiconEntries    : [],
  };
}

/**
 * The file's categories into this vault, returning the mapping its rows are
 * pointed with. `create`: every category of the file comes along — a live
 * one, and one in the trash that something of the file still names — and one
 * not here is made. Without it only what the chosen content names is matched
 * to the vault's own (by ID for built-ins and starters, otherwise by name); a
 * category not found leaves its rows without one.
 *
 * `converted`: a file of the converter of 0.1.x data, and how it comes in
 * (`VaultContent.converted`). With `create` it brings every old category, the
 * trashed ones too; 'fill' (Replace, new vault) takes the file's emoji for a
 * category it shares — the old look; 'merge' keeps the vault's own emoji and
 * leaves out the converter's seeded rows (`withoutUnusedSeededRows`).
 *
 * `exact` (with `create`; Replace and a new vault, which start from a fresh
 * vault): the file's categories arrive as they are — the trashed ones too,
 * a seeded built-in or starter with the file's name, emoji, place and trash
 * state, every other one under its own ID and place (`resolveImportedCategories`)
 * — and a starter the fresh vault seeded but the file's vault had deleted for
 * good goes again (`dropSeededStartersNotIn`).
 */
async function importCategories(
  db: Awaited<ReturnType<typeof getDb>>,
  d: VaultData,
  { create, converted, exact = false }: { create: boolean; converted?: 'fill' | 'merge'; exact?: boolean },
): Promise<CategoryResolution> {
  const used = await usedCategoryRows(db, d);
  const usedIds = new Set(used.map((c) => String(c.id)));
  const asTheyAre = create && exact;
  let rows = create
    ? (d.categories ?? []).filter((c) => isRecord(c) && (c.deleted_at == null || !!converted || asTheyAre || usedIds.has(String(c.id))))
    : used;
  if (converted === 'merge') rows = withoutUnusedSeededRows(rows, d);
  const resolution = await resolveImportedCategories(db, rows, { create, fileEmoji: converted === 'fill', exact: asTheyAre });
  // A file without categories (an old or partial one) keeps the fresh vault's starters.
  if (asTheyAre && rows.length > 0) await dropSeededStartersNotIn(db, resolution.map);
  return resolution;
}

/**
 * Filling from a file that carries its categories: a starter the fresh vault
 * seeded but the file's vault no longer had (deleted for good there) goes
 * again — nothing of the file is in it.
 */
async function dropSeededStartersNotIn(db: Awaited<ReturnType<typeof getDb>>, map: Map<string, string>): Promise<void> {
  const kept = new Set(map.values());
  const seeded = await db.select<{ id: string }[]>('SELECT id FROM categories WHERE is_builtin = 0');
  for (const { id } of seeded) {
    if (STARTER_CATEGORY_IDS.has(id) && !kept.has(id)) await purgeCategory(db, id);
  }
}

/**
 * A converted file merged into a vault of the user's: the seeded rows of the
 * converter's new vault (built-ins, starters) are not old data — only those a
 * converted entry or task is in come along.
 */
function withoutUnusedSeededRows(rows: Row[], d: VaultData): Row[] {
  const inUse = new Set([...(d.entries ?? []), ...(d.tasks ?? [])].filter((r) => r?.category_id != null).map((r) => String(r.category_id)));
  return rows.filter((c) => !(c.is_builtin || STARTER_CATEGORY_IDS.has(String(c.id))) || inUse.has(String(c.id)));
}

/**
 * Translates a backup's categories into this vault's: same ID
 * (the builtins) or same name (case-insensitive) → local row,
 * otherwise newly created (by ID alone under `exact`, see below). Returns the mapping backup ID → local ID, with
 * which the content arrays are re-pointed (`remapCategoryIds`), and the
 * start templates the newly created ones bring (`applyStartTemplates`,
 * once the templates are in).
 *
 * Categories are never deleted here: a merge or an import of entries adds to
 * the vault's own, and "Replace vault" empties the vault before (`emptyVault`)
 * and drops the starters the file lacks after (`importCategories`).
 *
 * `create` false: the vault's categories are only looked up — a category in
 * the trash is no match, none is made or changed. `fileEmoji`: a matched
 * category takes the row's emoji (a converted old vault filling one, the old
 * look; only with `create`). `exact`: the vault is fresh or emptied and
 * takes the file as it is — nothing is matched by name; a built-in or starter
 * the fresh vault seeded, matched by ID, takes the file's name, emoji, place
 * and trash state (a built-in never goes to the trash, as in the app); every
 * other category is made under its own ID and place.
 */
export async function resolveImportedCategories(
  db: Awaited<ReturnType<typeof getDb>>,
  rows: Row[],
  { create = true, fileEmoji = false, exact = false }: { create?: boolean; fileEmoji?: boolean; exact?: boolean } = {},
): Promise<CategoryResolution> {
  const local = await db.select<Row[]>('SELECT id, name, emoji, deleted_at, sort_order, is_builtin FROM categories');
  const localById = new Map(local.map((r) => [String(r.id), r]));
  // If the same name exists both active and in the trash (a vault from before the
  // name rule), the active one applies: the later entries of the map win.
  const byLiveLast = [...local].sort((a, b) => Number(!a.deleted_at) - Number(!b.deleted_at));
  const localByKey = new Map(byLiveLast.map((r) => [categoryKey(String(r.name)), r]));
  let nextSort = local.reduce((m, r) => Math.max(m, Number(r.sort_order ?? 0)), -1) + 1;

  // A built-in category carries only its English seed in the column
  // ("Sigils"); it is displayed via its locale key.
  const nameOf = (row: Row) => (row.is_builtin
    ? i18n.t(`categories.builtin.${String(row.id)}`, { defaultValue: String(row.name ?? '') })
    : String(row.name ?? ''));
  // Built-ins and starters (`dreams`, `ritual` …) have the same ID in every
  // vault; a starter's name may have been renamed or come from another app
  // language. Matched by ID, or the views that name them would end up on a
  // duplicate.
  const sameIdEverywhere = (row: Row) => !!row.is_builtin || STARTER_CATEGORY_IDS.has(String(row.id));
  // Unless another category of the file already claims that local starter by
  // its name (the starter renamed there, its old name given to a new one):
  // then the starter goes by name too, so two categories stay two.
  const claimedByName = new Set<string>();
  for (const row of rows) {
    if (sameIdEverywhere(row) && localById.has(String(row.id))) continue;
    const named = localByKey.get(categoryKey(nameOf(row)));
    if (named) claimedByName.add(String(named.id));
  }
  // Built-ins always go by ID; a starter only while no other category of the file claims it by name.
  // Filling as it is (`exact`): every seeded row goes by ID, and nothing by name.
  const matchesById = (row: Row) => !!row.is_builtin
    || (STARTER_CATEGORY_IDS.has(String(row.id)) && (exact || !claimedByName.has(String(row.id))));

  const map = new Map<string, string>();
  const startTemplates = new Map<string, string>();
  for (const row of rows) {
    const id = String(row.id);
    const template = typeof row.template_id === 'string' && isTemplateId(row.template_id) ? row.template_id : null;
    const name = nameOf(row);
    const key = categoryKey(name);
    const byId = matchesById(row) ? localById.get(id) : undefined;
    const found = exact ? byId : byId ?? localByKey.get(key);
    // Without `create` the vault's categories are only looked up, never
    // changed: one in the trash is no match, and none gets a start template.
    const match = !create && found?.deleted_at != null ? undefined : found;
    if (match && exact && String(match.id) === id) {
      map.set(id, id);
      if (template) startTemplates.set(id, template);
      const asIs = {
        name: String(row.name ?? '').trim() || String(match.name), emoji: String(row.emoji || match.emoji || '📁'),
        sort_order: Number.isFinite(Number(row.sort_order)) ? Number(row.sort_order) : Number(match.sort_order ?? 0),
        deleted_at: !match.is_builtin && typeof row.deleted_at === 'string' ? row.deleted_at : null,
      };
      await db.execute('UPDATE categories SET name=$1, emoji=$2, sort_order=$3, deleted_at=$4 WHERE id=$5',
        [asIs.name, asIs.emoji, asIs.sort_order, asIs.deleted_at, id]);
      Object.assign(match, asIs);
      continue;
    }
    if (match) {
      map.set(id, String(match.id));
      // A local category keeps its own start template; one without gets the file's.
      if (template && create) startTemplates.set(String(match.id), template);
      if (create && fileEmoji && typeof row.emoji === 'string' && row.emoji && row.emoji !== match.emoji) {
        await db.execute('UPDATE categories SET emoji=$1 WHERE id=$2', [row.emoji, match.id]);
        match.emoji = row.emoji;
      }
      // An imported active category brings its local counterpart back from the trash.
      if (match.deleted_at != null && row.deleted_at == null) {
        await db.execute('UPDATE categories SET deleted_at=NULL WHERE id=$1', [match.id]);
        match.deleted_at = null;
      }
      continue;
    }
    if (!create) continue;
    const newId = localById.has(id) ? generateId() : id;
    const inserted: Row = {
      id: newId, name, emoji: String(row.emoji ?? '📁'),
      sort_order: exact && Number.isFinite(Number(row.sort_order)) ? Number(row.sort_order) : nextSort++,
      is_builtin: 0, deleted_at: row.deleted_at ?? null,
    };
    await db.execute(
      'INSERT INTO categories (id, name, emoji, sort_order, is_builtin, deleted_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [inserted.id, inserted.name, inserted.emoji, inserted.sort_order, inserted.is_builtin, inserted.deleted_at]
    );
    localById.set(newId, inserted);
    localByKey.set(key, inserted);
    map.set(id, newId);
    if (template) startTemplates.set(newId, template);
  }
  return { map, startTemplates };
}

interface CategoryResolution {
  /** Backup ID → local ID. */
  map: Map<string, string>;
  /** Local category ID → the start template the file gives it. */
  startTemplates: Map<string, string>;
}

/**
 * The start templates of the file, once its templates are in: a category
 * that has none yet gets the file's — if that template is here. A category
 * with a start template of its own keeps it.
 */
async function applyStartTemplates(db: Awaited<ReturnType<typeof getDb>>, startTemplates: Map<string, string>): Promise<void> {
  for (const [category, template] of startTemplates) {
    await db.execute(
      'UPDATE categories SET template_id=$1 WHERE id=$2 AND template_id IS NULL AND EXISTS (SELECT 1 FROM templates WHERE id=$1)',
      [template, category],
    );
  }
}

/**
 * Only the categories that some content of the (already filtered) payload
 * points to — entries, tasks, the views' filters, the settings of the
 * blocks that come along (`blockCategoryIds`) — and the ones whose
 * start template the file brings. The export sends
 * the whole table along; what nobody needs here — excluded categories,
 * unused ones — should not become a row in the vault.
 */
async function usedCategoryRows(db: Awaited<ReturnType<typeof getDb>>, d: VaultData): Promise<Row[]> {
  const used = new Set(
    [...(d.entries ?? []), ...(d.tasks ?? [])]
      .filter((r) => r.category_id != null)
      .map((r) => String(r.category_id))
  );
  for (const row of d.views ?? []) {
    const savedView = { sections: parseViewSections(row?.sections) };
    // Both forms of a view's filter: an entries section's categories, a tasks section's chips.
    [...viewCategoryIds(savedView), ...viewChipIds(savedView, CATEGORY_CHIP)].forEach((id) => used.add(id));
  }
  (await blockCategoryIds(db, d)).forEach((id) => used.add(id));
  // And a category whose start template comes along — otherwise a fresh vault would lose it.
  const templates = new Set((d.templates ?? []).map((t) => String(t?.id)));
  for (const c of d.categories ?? []) if (c?.template_id != null && templates.has(String(c.template_id))) used.add(String(c.id));
  return (d.categories ?? []).filter((c) => used.has(String(c.id)));
}

/**
 * The categories the blocks of the file's entries and templates and its
 * custom blocks name in their settings (a link field's filter) — as each type
 * reports them (`blockRefs`, kind `category`). Only what the import actually
 * writes: the blocks of the entries that come along and of the templates and
 * custom blocks this vault does not have yet (`insertTemplates`,
 * `insertBlockDefinitions` keep one it has) — an entry the selection left out
 * or a template already here brings nothing.
 */
async function blockCategoryIds(db: Awaited<ReturnType<typeof getDb>>, d: VaultData): Promise<Set<string>> {
  const ids = new Set<string>();
  const localIds = async (table: 'templates' | 'block_definitions') =>
    new Set((await db.select<{ id: string }[]>(`SELECT id FROM ${table}`)).map((r) => r.id));
  const localTemplates = await localIds('templates');
  const localDefinitions = await localIds('block_definitions');
  const owners: Record<'entry_id' | 'template_id', Set<string>> = {
    entry_id: new Set((d.entries ?? []).map((r) => String(r?.id))),
    template_id: new Set((d.templates ?? []).map((r) => String(r?.id)).filter((id) => !localTemplates.has(id))),
  };
  for (const row of d.blocks ?? []) {
    if (!isRecord(row)) continue;
    const owned = (['entry_id', 'template_id'] as const).some((column) => typeof row[column] === 'string' && owners[column].has(row[column]));
    const stored = owned ? fileBlockRow(row) : null;
    if (!stored) continue;
    for (const ref of blockRefs(fromBlockRow(stored))) if (ref.kind === 'category') ids.add(ref.target);
  }
  for (const row of d.blockDefinitions ?? []) {
    if (isRecord(row) && !localDefinitions.has(String(row.id))) definitionCategoryRefs(parseDefinitionElements(row.elements)).forEach((id) => ids.add(id));
  }
  return ids;
}

/**
 * The file's views, their category IDs translated to this vault's (an
 * ID that points nowhere here drops out). `replace`: the file's views take
 * the place of the vault's — a vault has one set of views, and two start
 * views or the fresh vault's four beside the file's would be wrong. A file
 * without live views leaves the vault's. `merge`: a view the vault lacks is added,
 * never as start view (the vault keeps its own); one it has — by ID, or a
 * live one by name, like the four every vault starts with — stays as it is.
 * Either way exactly one live view is start afterwards. `linkId`:
 * the ID here of an entry or task of the file (`undefined`: unchanged), so that a condition "links
 * to" points at the copy, like the chips in the content.
 */
async function importViews(
  db: Awaited<ReturnType<typeof getDb>>,
  rows: Row[] | undefined,
  catMap: Map<string, string>,
  mode: 'replace' | 'merge',
  linkId?: (id: string) => string | undefined,
): Promise<void> {
  const valid = (rows ?? []).filter((raw): raw is Row & { id: string } =>
    typeof raw === 'object' && raw !== null && typeof raw.id === 'string' && /^[\w-]{1,100}$/.test(raw.id));
  const live = valid.filter((raw) => raw.deleted_at == null);
  // Without a live view the file could not give the vault its start view: the vault keeps its own.
  if (!live.length) return;
  const categories = new Set((await db.select<{ id: string }[]>('SELECT id FROM categories')).map((r) => r.id));
  const localRows = await db.select<{ id: string; name: string; deleted_at: string | null }[]>('SELECT id, name, deleted_at FROM views');
  const local = new Set(localRows.map((r) => r.id));
  const nameKey = (name: unknown) => String(name ?? '').trim().toLocaleLowerCase();
  const localNames = new Set(localRows.filter((r) => r.deleted_at == null).map((r) => nameKey(r.name)));
  if (mode === 'replace') {
    await db.execute('DELETE FROM views');
    local.clear();
    localNames.clear();
  }
  const now = nowIso();
  // Replace: the file's start view, the first live one if it names none. Merge: none.
  // The start view always stands in the rail (`setStartView`), whatever the file says.
  const startId = mode === 'replace' ? (live.find((raw) => Boolean(raw.is_start)) ?? live[0])?.id : undefined;
  for (const raw of valid) {
    if (local.has(raw.id) || (raw.deleted_at == null && localNames.has(nameKey(raw.name)))) continue;
    const row = fromRow.view(raw);
    const sections = row.sections.map((section) => {
      if (section.kind === 'collection') {
        // Its tag chips were remapped with the tags; "No category" stays by itself.
        return mapCollectionChips(section, {
          tag: (id) => id,
          category: (id) => {
            const local = catMap.get(id) ?? id;
            return categories.has(local) ? local : null;
          },
        });
      }
      const mapped = section.filter.categories?.map((id) => catMap.get(id) ?? id).filter((id) => categories.has(id));
      const blocks = linkId && section.filter.blocks && mapTreeConditions(section.filter.blocks, (c) => {
        const arg = c.op === 'linksTo' && typeof c.arg === 'object' ? c.arg : undefined;
        const id = arg && linkId(arg.id);
        return arg && id ? { ...c, arg: { ...arg, id } } : c;
      });
      return {
        ...section,
        filter: {
          ...section.filter,
          ...(mapped ? { categories: [...new Set(mapped)] } : {}),
          ...(blocks ? { blocks } : {}),
        },
      };
    });
    await db.execute(
      `INSERT INTO views (id, name, icon, color, in_rail, is_start, position, sections, created_at, updated_at, deleted_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [row.id, row.name, row.icon, row.color, row.in_rail || row.id === startId ? 1 : 0, row.id === startId ? 1 : 0, row.position,
        JSON.stringify(sections), row.created_at || now, row.updated_at || now, row.deleted_at],
    );
    local.add(row.id);
  }
}

/** The rows' categories pointed at this vault's; one the import did not bring or find leaves its row without one. */
function remapCategoryIds(rows: Row[], map: Map<string, string>): Row[] {
  return rows.map((r) => ({
    ...r,
    category_id: r.category_id == null ? null : map.get(String(r.category_id)) ?? null,
  }));
}

/**
 * Checks whether every category reference of the payload is resolvable — either from
 * the backup itself or from the target vault's existing data.
 *
 * Runs **before** the first DELETE. Without this pre-check, a backup
 * with an unresolvable category would only fail at INSERT on the foreign key —
 * the vault would stay untouched thanks to the working copy (`importStaging.ts`),
 * but the message would not say which category is missing.
 */
export async function assertPayloadReferencesResolve(
  db: Awaited<ReturnType<typeof getDb>>,
  d: VaultData,
): Promise<void> {
  // Categories survive every import (see resolveImportedCategories) — the
  // vault's existing data therefore counts as a target in both modes.
  const known = new Set((d.categories ?? []).map((c) => String(c.id)));
  for (const row of await db.select<Row[]>('SELECT id FROM categories')) {
    known.add(String(row.id));
  }

  const checks = [
    ['entries', 'entries'],
    ['tasks', 'tasks'],
  ] as const;

  for (const [rowsKey, label] of checks) {
    const missing = new Set<string>();
    for (const row of d[rowsKey] ?? []) {
      // "Uncategorized" is a valid state — and the one every new entry
      // starts with. An empty *string* remains a miss.
      if (row.category_id == null) continue;
      const id = String(row.category_id);
      if (!known.has(id)) missing.add(id || '(empty)');
    }
    if (missing.size) {
      throw new Error(
        `The backup's ${label} point to categories that exist neither in the ` +
          `file nor in this vault: ${[...missing].join(', ')}. ` +
          'The import was aborted before anything changed.'
      );
    }
  }
}

/**
 * Per picture and icon of the file, the name it was stored under here — what
 * `storeArchiveFiles` returns, before the rows are written.
 */
export type ImportedFiles = StoredArchiveFiles;

/**
 * Options of `doReplace` and `doMerge`. `createCategories`: the file's
 * categories come along as a kind of their own ("Categories" chosen) — new ones
 * are made. Without, the rows find only the vault's own (`importCategories`).
 */
export interface FillOptions {
  createCategories?: boolean;
}

/**
 * Writes a file's content into a vault that holds only what a fresh one
 * starts with — a new vault, or one `emptyVault` has just cleared. The views
 * are the file's when it brings live ones (a vault has one set of them),
 * otherwise the fresh vault's four stay.
 */
export async function doReplace(
  db: Awaited<ReturnType<typeof getDb>>,
  backup: VaultContent,
  files: ImportedFiles,
  { createCategories = true }: FillOptions = {},
): Promise<void> {
  const pathMap = new Map(files.images);
  // The block copies name their icons in `config`, beside their pictures: one
  // rename for both (the same bytes have the same name in either folder).
  const fileMap = new Map([...pathMap, ...files.icons]);
  // Tags are matched to the vault's own (a fresh vault's are none), by ID or name.
  const { data: d, blockTag } = await importTagsAndRemap(db, remapIconColumns(backup.data, files.icons));

  await assertPayloadReferencesResolve(db, d);

  // Categories first: the contents get the local IDs before they are
  // inserted. A fresh vault's built-in and starter ones match by ID.
  const { map: catMap, startTemplates } = await importCategories(db, d, { create: createCategories, converted: backup.converted && 'fill', exact: createCategories });

  const entries = entryRowsForInsert(remapCategoryIds((d.entries ?? []), catMap));
  // The only IDs that change here: a link to a former subtask goes to the task it is in.
  const nextId = (id: string) => backup.foldedTasks?.get(id);
  const tasks = remapCategoryIds(taskRowsOf(d.tasks).map((r) => {
    const out = remapRow(r, IMAGE_FIELDS_TASK, pathMap);
    out.description = rewriteInternalLinkIds(String(out.description), nextId);
    return out;
  }), catMap);

  // Custom blocks added by ID. `db` here is the working copy (`importViaStaging`):
  // if anything fails before the end, the vault stays as it was.
  // A category the blocks name may have found a local one of its name: they follow it.
  const category = (id: string) => catMap.get(id);
  const link = backup.foldedTasks && ((target: { id: string; label: string }) => ({ ...target, id: nextId(target.id) ?? target.id }));
  await insertBlockDefinitions(db, remapDefinitionRows(d.blockDefinitions, pathMap, { link, category }));
  const templateIds = await insertTemplates(db, d.templates);
  await applyStartTemplates(db, startTemplates);
  await importViews(db, d.views, catMap, 'replace', nextId);
  // Like the custom blocks and the templates: added by ID.
  await insertLexicon(db, d.languages, d.lexiconEntries);
  await insertVaultImages(db, d.vaultImages, pathMap);
  await insertSymbols(db, d.symbols);

  // The vault is fresh or emptied: no entry or task of its own is in the way.
  await insertRows(db, 'entries', entries);
  await numberUnnumbered(db);
  const same = (ids: string[]) => new Map(ids.map((id) => [id, id]));
  const insertedEntries = new Set(entries.map((r) => String(r.id)));
  await insertTagLinks(db, 'entry', d.entries, (id) => (insertedEntries.has(id) ? id : undefined));
  await insertImportedBlocks(db, d.blocks, 'entry', same(entries.map((r) => String(r.id))), { images: fileMap, id: nextId, tags: blockTag, categories: category });
  await insertImportedBlocks(db, d.blocks, 'template', same(templateIds), { images: fileMap, id: nextId, tags: blockTag, categories: category });
  await insertRows(db, 'tasks', tasks);
  await insertTagLinks(db, 'task', tasks, (id) => id);
  if (d.taskLinks) await insertRows(db, 'task_links', d.taskLinks);

  // Imported task_links can point to entries left out. Same sweep as for the trash.
  await sweepDanglingTaskLinks(db);
  // The link directory anew from what is here now: the file brings none.
  await rebuildLinks(db);
}

// ─────────────────────────────────────────────────────────────────────────────
// Merge import (fresh IDs)
// ─────────────────────────────────────────────────────────────────────────────

export async function doMerge(
  db: Awaited<ReturnType<typeof getDb>>,
  backup: VaultContent,
  files: ImportedFiles,
  { createCategories = true }: FillOptions = {},
): Promise<void> {
  const pathMap = new Map(files.images);
  const fileMap = new Map([...pathMap, ...files.icons]);
  const { data: d, blockTag } = await importTagsAndRemap(db, remapIconColumns(backup.data, files.icons));

  // Merge deletes nothing, but aborts midway through inserting if a
  // category is missing — check beforehand so the message says which.
  await assertPayloadReferencesResolve(db, d);
  // Merged into a vault of the user's: its categories keep their emoji.
  const { map: catMap, startTemplates } = await importCategories(db, d, { create: createCategories, converted: backup.converted && 'merge' });

  // Every entry and task arrives under a fresh ID of its own — a plain UUID like
  // one created here, so a copy is an entry like any other (a `.emerald` file
  // only carries entries with such IDs). No conflicts with what is here, even
  // when the same file is merged twice.
  const newIds = new Map<string, string>();
  for (const r of [...(d.entries ?? []), ...(d.tasks ?? [])] as Row[]) {
    const id = r.id as string;
    if (!newIds.has(id)) newIds.set(id, generateId());
  }
  for (const [subtask, task] of backup.foldedTasks ?? []) if (newIds.has(task)) newIds.set(subtask, newIds.get(task)!);
  /** The ID here of an entry or task of the file; `undefined` for any other ID. */
  const nextId = (id: string): string | undefined => newIds.get(id);
  function remapId(id: unknown): unknown {
    return typeof id === 'string' ? nextId(id) ?? id : id;
  }

  /**
   * `entry_number` is stored with the entry and unique over all of them. On
   * merge the numbers are therefore shifted behind the existing ones —
   * otherwise two entries would show the same `#n`.
   */
  const [{ n: offset }] = await db.select<{ n: number }[]>('SELECT COALESCE(MAX(entry_number), 0) AS n FROM entries');

  function remapEntry(row: Row, imagePaths: string[], numbered = false): Row {
    const out = remapRow(row, imagePaths, pathMap);
    // Every row here is one of `d.entries`/`d.tasks`, which filled `newIds`.
    out.id = nextId(out.id as string)!;
    if (numbered && out.entry_number != null) {
      out.entry_number = Number(out.entry_number) + offset;
    }
    return out;
  }

  const entries = entryRowsForInsert(remapCategoryIds((d.entries ?? []).map((r: Row) =>
    remapEntry(r, [], true)
  ), catMap));
  // A description's link chips point at the copies, like the entries' blocks.
  const tasks = remapCategoryIds(taskRowsOf(d.tasks).map((r: Row) => {
    const out = remapEntry(r, IMAGE_FIELDS_TASK);
    out.description = rewriteInternalLinkIds(String(out.description), nextId);
    return out;
  }), catMap);
  const taskLinks = (d.taskLinks ?? []).map((r: Row) => ({
    ...r,
    id: generateId(),
    task_id: remapId(r.task_id),
    target_id: remapId(r.target_id),
  }));

  // Categories and tags are already resolved (resolveImportedCategories,
  // importTagsAndRemap above).
  // Under the file's own ID, so that a block arriving twice stays one.
  // Link defaults point to the renamed entries, like the chips in the content.
  // Their categories follow the file's, as in the blocks below.
  const category = (id: string) => catMap.get(id);
  await insertBlockDefinitions(
    db, remapDefinitionRows(d.blockDefinitions, pathMap, {
      link: (t) => ({ id: String(remapId(t.id)), label: t.label }),
      category,
    }),
  );
  // Under the file's own ID, like the definitions.
  const templateIds = await insertTemplates(db, d.templates);
  await applyStartTemplates(db, startTemplates);
  await importViews(db, d.views, catMap, 'merge', nextId);
  // Under the file's own ID like the two above: a language stands on its own, its ID
  // appears in no entry.
  await insertLexicon(db, d.languages, d.lexiconEntries);
  // By file, like the replace: a picture that is already here stays as it is.
  await insertVaultImages(db, d.vaultImages, pathMap);
  // The same for own symbols: an element on an altar keeps its own copy of the path.
  await insertSymbols(db, d.symbols);

  // Content: plain INSERT with fresh IDs (no conflicts possible)
  await insertRows(db, 'entries', entries);
  await numberUnnumbered(db);
  // The blocks under the new owners, their pictures and links pointed here like the rows'.
  const inserted = new Set(entries.map((r) => String(r.id)));
  const owners = new Map([...newIds].filter(([, to]) => inserted.has(to)));
  await insertTagLinks(db, 'entry', d.entries, (id) => owners.get(id));
  await insertImportedBlocks(db, d.blocks, 'entry', owners, { images: fileMap, id: nextId, tags: blockTag, categories: category });
  await insertImportedBlocks(db, d.blocks, 'template', new Map(templateIds.map((id) => [id, id])), { images: fileMap, id: nextId, tags: blockTag, categories: category });
  await insertRows(db, 'tasks', tasks);
  // The rows carry their new IDs already.
  await insertTagLinks(db, 'task', tasks, (id) => id);
  await insertRows(db, 'task_links', taskLinks, true);

  // Imported task_links can point to targets that the type filter
  // has just deselected — sweep them out as in doReplace.
  await sweepDanglingTaskLinks(db);
  await rebuildLinks(db);
}

// ─────────────────────────────────────────────────────────────────────────────
// Public import entry point
// ─────────────────────────────────────────────────────────────────────────────

/** Everything included — the default of the import filter and its reset value. */
export function allTypesIncluded(): ImportTypeFilters {
  return { ...ALL_ENTRIES, ...allKinds(), includeSettings: true };
}

/**
 * Clears a vault down to what a fresh one starts with: every row of every
 * table goes, children first, and the built-in categories, the starter set,
 * the four views and the built-in templates are made anew (`seedBuiltins`,
 * `seedBuiltinTemplates`, as on creating a vault). "Replace vault" runs it on
 * the working copy (`importViaStaging`) before it fills it from the file.
 */
export async function emptyVault(db: Awaited<ReturnType<typeof getDb>>): Promise<void> {
  for (const table of [...TABLES].reverse()) {
    if (table !== 'schema_version') await db.execute(`DELETE FROM ${table}`);
  }
  await seedBuiltins(db, (key) => i18n.t(key));
  await seedBuiltinTemplates(db, i18n.t);
}

/**
 * Fills a fresh or emptied vault from the file (`doReplace`). If the file's
 * templates come along, its version of the built-in ones applies — including
 * that a template was changed or deleted there; otherwise the fresh row would
 * displace the brought-along one, and the categories would keep starting
 * with it. Not chosen, the fresh vault's own stay.
 */
export async function fillVault(
  db: Awaited<ReturnType<typeof getDb>>,
  backup: VaultContent,
  files: ImportedFiles,
  types: ImportTypeFilters,
): Promise<void> {
  const swapTemplates = types.includeTemplates && Array.isArray(backup.data.templates) && backup.data.templates.length > 0;
  // The fresh categories' start templates, which the delete below unsets: put
  // back where the file does not carry the category and the template came back.
  const seededStarts = swapTemplates
    ? await db.select<{ id: string; template_id: string }[]>('SELECT id, template_id FROM categories WHERE template_id IS NOT NULL')
    : [];
  if (swapTemplates) {
    await db.execute(
      `DELETE FROM templates WHERE id IN (${placeholders(BUILTIN_TEMPLATE_IDS.length)})`,
      [...BUILTIN_TEMPLATE_IDS],
    );
  }
  await doReplace(db, backup, files, { createCategories: types.includeCategories });
  // A category the file carries decides its own start template, also "none".
  const fileCategories = new Set((types.includeCategories ? backup.data.categories ?? [] : []).map((c) => String(c.id)));
  for (const { id, template_id } of seededStarts) {
    if (fileCategories.has(id)) continue;
    await db.execute(
      'UPDATE categories SET template_id=$1 WHERE id=$2 AND template_id IS NULL AND EXISTS (SELECT 1 FROM templates WHERE id=$1)',
      [template_id, id],
    );
  }
}

/**
 * Imports an opened `.vault.emerald`. Its pictures and icons are stored
 * first, in the vault they are imported into (for `add-vault` the new one).
 * The file stays open: whoever opened it closes it (`closeImportSource`).
 */
export async function importDatabase(
  file: OpenedVaultFile,
  mode: ImportMode,
  /** Only for `add-vault`: name and — if the user chose one —
   *  target folder of the new vault. Without `path` the fallback from
   *  `newVaultRecord` applies (`{appDataDir}/vaults/{id}`). */
  newVault?: { name: string; path?: string },
  typeFilters?: ImportTypeFilters,
  /** Only for `merge`: which settings groups from the file should apply.
   *  replace and add-vault take over the file's settings entirely — if chosen. */
  settingsGroups: readonly SettingsGroup[] = [],
): Promise<void> {
  const backup = file.content;
  const types = typeFilters ?? allTypesIncluded();
  // Unchecked from the file — from here on only in checked form. Not chosen: the vault keeps its own.
  const backupSettings = types.includeSettings ? importableSettings(backup.settings) : null;

  // For the duration of the import the automatic editor saves are suspended,
  // in all three modes. replace keeps the original IDs and add-vault switches
  // the vault: an open editor that navigation unmounts in the process would
  // save its PRE-import state over the freshly imported rows.
  // And every mode swaps in the working copy at the end (`importStaging.ts`) —
  // whatever is saved in the vault between copy and swap would be lost.
  suspendEditorSaves();
  try {

  // The suspension only stops future saves — let store writes that are already
  // queued finish before the working copy is taken.
  await drainSerialized();

  const filteredBackup: VaultContent = {
    ...backup,
    data: applyTypeFilters(backup.data, types),
  };

  // "Replace vault" empties the vault: first a copy of it as it is now,
  // beside the automatic backups (`back_up_before_replace`). Without it,
  // nothing happens.
  if (mode === 'replace') {
    try {
      await invoke<string>('back_up_before_replace', { vaultId: await getActiveVaultId() });
    } catch (err) {
      console.error('[backup] the copy before replacing failed', err);
      // The reason as the automatic backup's page words it, where there is a specific one that fits here:
      // not the general "failed", nor "interrupted", whose text speaks of the schedule carrying on.
      const code = String(err) as AutoBackupError;
      const reasonKey = code !== 'failed' && code !== 'interrupted' && Object.prototype.hasOwnProperty.call(AUTO_BACKUP_ERROR_KEYS, code)
        ? AUTO_BACKUP_ERROR_KEYS[code] : undefined;
      const reason = reasonKey ? ` ${i18n.t(reasonKey)}` : '';
      throw new EmeraldNotice(`${i18n.t('importWindow.backupBeforeReplaceFailed')}${reason}`);
    }
  }

  if (mode === 'add-vault') {
    // 1. Create a new vault record
    const vaultRecord = await newVaultRecord(newVault?.name ?? 'Imported Vault', {
      path: newVault?.path,
    });
    const vaultId = vaultRecord.id;

    // 2. Register vault (writes to vaults.json)
    const createdRoot = await addVault(vaultRecord);
    invalidateVaultCache();

    // Before switching into the folder: then the new vault opens right away with
    // the backup's fonts, instead of the defaults first.
    if (backupSettings) {
      // Just a nicety: if writing fails, the vault starts with the
      // defaults — the import itself should not get stuck on that.
      // The groups' icons follow once their files are stored (step 4).
      await writeVaultSettings(vaultId, withStoredIcons(backupSettings, new Map())).catch((err) => {
        console.warn('[backup] could not write vault settings', err);
      });
    }

    // 3. Switch to it (resets the DB cache and creates the schema in the new empty DB).
    // Only the list is taken from the file: its active vault may be one the
    // store left unopened (the picker's "From backup", no vault open), and
    // must not become the store's — a failed switch would fall back to it.
    useVaultStore.setState({ vaults: (await loadVaultsFile()).vaults });
    // `editsResolved`: the question about ongoing edits was asked
    // before the import began (`useVaultImport`). If it came up here again and
    // the answer were "keep editing", the old vault would stay active —
    // and step 4 would fill it instead of the new one.
    // If the user cancels at the new vault's password, the import is
    // cancelled — and the just-created empty vault is removed again, with the
    // folder this attempt made (only if it is still empty).
    const switched = await useVaultStore.getState().switchVault(vaultId, { editsResolved: true }).catch(async (err: unknown) => {
      if (keyErrorOf(err) === VAULT_KEY_CANCELLED) {
        // Before removeVault: the command needs the id still registered.
        await discardNewVaultDirs(vaultId, createdRoot).catch((e: unknown) => console.warn('[backup] could not clean up the new vault folder', e));
        await useVaultStore.getState().removeVault(vaultId).catch((e: unknown) => console.warn('[backup] could not remove the new vault', e));
      }
      throw err;
    });
    if (!switched || useVaultStore.getState().activeVaultId !== vaultId) {
      throw new Error('could not switch to the new vault');
    }

    // 4. Fill the new (empty) vault with the backup data — its pictures first, into this vault.
    const files = await storeFiles(file, types.includeImages);
    // Via the working copy as with replace: an abort leaves the new vault empty rather than half filled.
    await importViaStaging(await getDb(), (staging) => fillVault(staging, filteredBackup, files, types));
    if (backupSettings && railIconFiles(backupSettings.rail.layout).length) {
      await useSettingsStore.getState().replaceSettings(withStoredIcons(backupSettings, files.icons));
    }
  } else {
    // Never directly against the vault: replacing empties it before it fills
    // it, and an aborted merge would leave half-imported data behind (see
    // `importStaging.ts`). An abort leaves the vault exactly as it was.
    const files = await storeFiles(file, types.includeImages);
    await importViaStaging(await getDb(), async (staging) => {
      if (mode === 'replace') {
        await emptyVault(staging);
        await fillVault(staging, filteredBackup, files, types);
      } else {
        await doMerge(staging, filteredBackup, files, { createCategories: types.includeCategories });
      }
    });

    // Only after a successful swap: an aborted import leaves the
    // settings as they were, too.
    if (backupSettings) {
      const incoming = withStoredIcons(backupSettings, files.icons);
      const settingsStore = useSettingsStore.getState();
      if (mode === 'replace') {
        await settingsStore.replaceSettings(incoming);
      } else if (settingsGroups.length) {
        await settingsStore.replaceSettings(withSettingsGroups(settingsStore.settings, incoming, settingsGroups, backup.settings));
      }
    }
  }

  // Reload all store data from the (now modified) active vault
  console.log(`[backup] import complete (${mode}) into ${await getActiveDbFile()}`);

  // replace swaps the rows out from under the open tabs — their entry IDs
  // come from the state before the import, so the vault's tabs and the lists'
  // working state are dropped. merge keeps existing rows, so the tabs stay
  // valid; add-vault goes through switchVault and gets that vault's tabs there.
  if (mode === 'replace') {
    resetTabs();
    closePreview();
    // Written at once: tabs that survive a crash would point at the rows from before.
    flushVaultWorkspace();
    clearSessionState();
    clearAllDrafts();
    // Straight from the file, not only after the delay: an old draft
    // that survives a crash would overwrite the imported data at the next "Done".
    await flushDrafts();
  }

  // The global search remembers an entry's plain text under (id,
  // updated_at). Both halves appear like this in the backup file: a file
  // that reuses a pair and only changes the content would otherwise inherit the
  // old text — the new one would be unfindable until restart.
  clearSearchTextCache();
  clearEntrySummaryCache();

  await reloadAllStores();
  } finally {
    resumeEditorSaves();
  }
}


/** The rows of these custom block definitions — what a `.emerald` file of entries takes along. */
export async function definitionRows(db: Awaited<ReturnType<typeof getDb>>, ids: readonly string[]): Promise<ManifestBlockDefinition[]> {
  return db.select<ManifestBlockDefinition[]>(
    // Not from the trash: what was thrown away there does not go to another vault.
    'SELECT * FROM block_definitions WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each($1)) ORDER BY sort_order',
    [JSON.stringify(ids)],
  );
}
