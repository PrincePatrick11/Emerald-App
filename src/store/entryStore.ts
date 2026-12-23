import { create } from 'zustand';
import { getDb, nextEntryNumber } from '../lib/db';
import { generateId, nowIso } from '../lib/helpers';
import { needsWrite, stampFor, type WriteOptions } from '../lib/stamp';
import { ENTRY_NUMBER_KEY, serialKey, serialized, serializedAll } from '../lib/serialize';
import { fromRow, type DbRow } from '../lib/row';
import type { Entry } from '../types';
import i18n from '../i18n';
import { displayTitle } from '../lib/entryTitle';
import { startOfNewEntry, useTemplateNoticeStore } from './templateStore';
import { planLinkedTasks } from './taskStore';
import { rememberTemplateTasks } from './templateTasks';
import { contentOf, loadBlocks, planContentWrite, readBlockTags, type BlockOwner } from '../lib/blockStore';
import { readTagLinks, readTags, tagStatements } from '../lib/tagRefs';

/**
 * All entries — one store over the single table `entries`, in one list.
 * An entry has no type: which module shows it follows from the views'
 * filters (`useViewEntries`, `lib/views.ts`).
 *
 * The list is in creation order, newest first; every view sorts for itself.
 * An entry changed in place keeps its slot, so a selector over one entry
 * (`getEntry`) re-renders only when exactly that entry changes.
 */
interface EntryState {
  entries: Entry[];
  loading: boolean;
  /**
   * Entries whose `content` is not loaded yet — `null` once all are
   * there. `fetchEntries` loads in two stages: first the metadata (the lists
   * appear immediately), the contents in the background. Until then the `content` of these
   * entries is empty; whoever needs it waits with `ensureEntryContent`.
   */
  pendingContent: ReadonlySet<string> | null;

  /**
   * Reloads all entries. `keepLoaded`: entries whose content is already loaded
   * keep it — after an import (`reloadModules`) that wrote only through this
   * store. A vault switch or backup import reloads everything.
   */
  fetchEntries: (options?: { keepLoaded?: boolean }) => Promise<void>;
  /** Loads an entry's content immediately, if it is still pending. */
  ensureEntryContent: (id: string) => Promise<void>;
  /**
   * A new entry in `categoryId`, starting with that category's start template
   * or the vault's default (`resolveStartTemplate`) — unless `blank`. `tagIds`
   * come on top of the template's tags.
   */
  createEntry: (opts?: { categoryId?: string | null; blank?: boolean; createdAt?: string; tagIds?: string[] }) => Promise<Entry>;
  duplicateEntry: (id: string) => Promise<Entry | undefined>;
  /**
   * `patch` as a function is read inside the write's turn, against the entry as
   * every earlier write left it — for a change that must not overwrite another
   * one queued before it (the head's tags). `created_at` is the entry's
   * date and may change like any field (`setEntryDate`); a value that is no
   * date is left out.
   */
  updateEntry: (id: string, patch: Partial<Entry> | ((entry: Entry) => Partial<Entry>), options?: WriteOptions) => Promise<void>;
  /**
   * The entry's date (`created_at`), date and time — to write up a ritual of
   * the day before. A change of the entry like any other: "Last modified"
   * advances, Cancel of a running edit puts the old date back.
   */
  setEntryDate: (id: string, date: Date) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  /**
   * Category and tags of many entries in one transaction — all or none.
   * `plan` says what changes for each entry, read inside the write's turn
   * (every earlier write to them is in), or `null` for none; one that changes
   * nothing is left alone. Returns, for each entry written, what it was
   * before — category or tags as `plan` named them, and the old stamp — for
   * an Undo to pass back in.
   */
  updateEntries: (ids: readonly string[], plan: (entry: Entry) => EntryBulkPatch | null) => Promise<Map<string, EntryBulkPatch>>;
  /** Many entries into the trash in one transaction. */
  deleteEntries: (ids: readonly string[]) => Promise<void>;
  restoreEntry: (id: string) => Promise<void>;
  /** Many entries back from the trash, in one transaction. */
  restoreEntries: (ids: readonly string[]) => Promise<void>;
  permanentlyDeleteEntry: (id: string) => Promise<void>;
  getEntry: (id: string) => Entry | undefined;
}

/** What `updateEntries` changes on one entry; `touch` as in `updateEntry` (Undo passes the old stamp). */
export interface EntryBulkPatch {
  category_id?: string | null;
  tags?: string[];
  touch?: WriteOptions['touch'];
}

/** `created_at` as the store writes it (ISO, UTC) — `null` for a value that is no date. */
function toStoredCreatedAt(value: unknown): string | null {
  if (typeof value !== 'string' || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const byCreatedDesc = (a: Entry, b: Entry) => b.created_at.localeCompare(a.created_at);

/** The columns of `idx_entries_list` — the query reads only the index (`ENTRIES_INDEX_DDL`). */
const LIST_COLUMNS = 'id, title, category_id, entry_number, icon, created_at, updated_at, deleted_at';

/**
 * The live entries from the database — without content, the first stage of
 * `fetchEntries` — with their tags from `entry_tags` and those their blocks
 * give them (`block_refs`). The trashed entries'
 * links come along too: reading them costs less than filtering them out.
 */
async function selectLiveEntries(): Promise<Entry[]> {
  const db = await getDb();
  // Two connections, so not the same state: a write exactly in between can
  // attach older tags to newer list columns — display only, and the next
  // load fixes it.
  const [rows, tags, blockTags] = await Promise.all([
    db.select<DbRow[]>(`SELECT ${LIST_COLUMNS} FROM entries WHERE deleted_at IS NULL`),
    readTagLinks(db, 'entry'),
    readBlockTags(db),
  ]);
  return rows.map((row) => ({
    ...fromRow.entry({ ...row, tags: tags.get(String(row.id)) ?? [] }),
    block_tags: blockTags.get(String(row.id)) ?? [],
  })).sort(byCreatedDesc);
}

/** The running second stage of `fetchEntries`; a new load makes an older one ineffective. */
let loadGeneration = 0;
/** Entries per query of the second stage. */
const CONTENT_CHUNK = 1000;

/** `pending` without the `ids` — `null` if none is left pending afterwards. */
function withoutIds(pending: ReadonlySet<string>, ids: Iterable<string>): ReadonlySet<string> | null {
  const next = new Set(pending);
  for (const id of ids) next.delete(id);
  return next.size ? next : null;
}

/**
 * Fills in the contents afterwards — only for entries that are still pending. An entry
 * that `ensureEntryContent` has already fetched and the autosave has written to
 * since would otherwise be left with the older state from this query.
 *
 * The content comes from the block rows (`blocks`), entry by entry in
 * order; `content` is what they give (`contentOf`).
 */
async function loadAllContent(generation: number): Promise<void> {
  if (generation !== loadGeneration || !useEntryStore.getState().pendingContent) return;
  const db = await getDb();
  // In chunks: a superseded load (vault switch, reloaded
  // page) stops after the current chunk instead of pushing all contents over
  // the IPC — and no single response grows to tens of megabytes.
  const contentById = new Map<string, string>();
  for (let after = -1; ;) {
    // `+deleted_at`: no index for this term. Otherwise SQLite would take
    // `idx_entries_list` and sort all remaining rows by rowid for every
    // chunk — this way it walks along the rowid.
    const rows = await db.select<{ rid: number; id: string }[]>(
      'SELECT rowid AS rid, id FROM entries WHERE +deleted_at IS NULL AND rowid > $1 ORDER BY rowid LIMIT $2',
      [after, CONTENT_CHUNK],
    );
    if (generation !== loadGeneration) return;
    const blocks = await loadBlocks(db, 'entry', rows.map((r) => r.id));
    if (generation !== loadGeneration) return;
    for (const [id, list] of blocks) contentById.set(id, contentOf(list));
    if (rows.length < CONTENT_CHUNK) break;
    after = rows[rows.length - 1].rid;
  }
  useEntryStore.setState((s) => {
    const pending = s.pendingContent;
    if (!pending) return {};
    return {
      entries: s.entries.map((e) => {
        const content = pending.has(e.id) ? contentById.get(e.id) : undefined;
        return content === undefined ? e : { ...e, content };
      }),
      pendingContent: null,
    };
  });
}

/** The content of one entry, from its block rows. */
async function selectContent(id: string): Promise<string> {
  const db = await getDb();
  return contentOf((await loadBlocks(db, 'entry', [id])).get(id) ?? []);
}

/** Retried once: a single error should not leave empty contents for the whole session. */
async function loadAllContentWithRetry(generation: number): Promise<void> {
  try {
    await loadAllContent(generation);
  } catch (err) {
    console.warn('[entries] loading content failed, retrying', err);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await loadAllContent(generation);
  }
}

/**
 * The entry `id`. Returns the object from the store itself: a selector over
 * it re-renders only when exactly this entry changes.
 */
export function findEntry(entries: readonly Entry[], id: string): Entry | undefined {
  return entries.find((e) => e.id === id);
}

/** Replaces the entry `id` in place — the others keep their objects. */
function withEntry(entries: Entry[], id: string, map: (entry: Entry) => Entry): Entry[] {
  return entries.map((e) => (e.id === id ? map(e) : e));
}

export const useEntryStore = create<EntryState>((set, get) => ({
  entries: [],
  loading: false,
  pendingContent: null,

  fetchEntries: ({ keepLoaded = false } = {}) => {
    const generation = ++loadGeneration;
    const metadata = (async () => {
      set({ loading: true });
      try {
        const fresh = await selectLiveEntries();
        if (generation !== loadGeneration) return;
        const s = get();
        const loaded = new Map<string, string>();
        if (keepLoaded) {
          for (const e of s.entries) if (!s.pendingContent?.has(e.id)) loaded.set(e.id, e.content);
        }
        const entries = fresh.map((e) => {
          const content = loaded.get(e.id);
          return content === undefined ? e : { ...e, content };
        });
        const pending = entries.filter((e) => !loaded.has(e.id)).map((e) => e.id);
        set({ entries, pendingContent: pending.length ? new Set(pending) : null });
      } finally {
        set({ loading: false });
      }
    })();
    metadata.then(() => loadAllContentWithRetry(generation)).catch((err: unknown) => console.error('[entries] loading content failed', err));
    return metadata;
  },

  ensureEntryContent: async (id) => {
    if (!get().pendingContent?.has(id)) return;
    const content = await selectContent(id);
    set((s) => {
      // In the meantime the second stage — or another call — got there first.
      if (!s.pendingContent?.has(id)) return {};
      return {
        pendingContent: withoutIds(s.pendingContent, [id]),
        entries: withEntry(s.entries, id, (e) => ({ ...e, content })),
      };
    });
  },

  // Serialized: the number is read and then written, and two quick creations
  // must not both take the same one (`idx_entries_number` is unique).
  createEntry: ({ categoryId = null, blank = false, createdAt, tagIds = [] } = {}) => serialized(ENTRY_NUMBER_KEY, async () => {
    const db = await getDb();
    const now = nowIso();
    // The "Sigils" category thus begins with calculator, drawing and charge
    // (template `core-sigil`), as long as it stays its start template. Read
    // from the row: this store does not import the category store.
    const [category] = categoryId && !blank
      ? await db.select<{ template_id: string | null }[]>('SELECT template_id FROM categories WHERE id=$1', [categoryId])
      : [];
    const start = startOfNewEntry(category?.template_id ?? null, blank);
    const id = generateId();
    const blocks = await planContentWrite(db, { kind: 'entry', id }, start.content, now);
    const entry: Entry = {
      id,
      entry_number: await nextEntryNumber(db),
      title: start.title,
      content: blocks.content,
      category_id: categoryId,
      created_at: createdAt ?? now,
      updated_at: now,
      tags: [...new Set([...start.tags, ...tagIds])],
      block_tags: blocks.blockTags,
      deleted_at: null,
    };
    // The tasks the template brings, linked from the entry and in its category.
    const tasks = planLinkedTasks(start.tasks, entry);
    // The row first: its blocks point at it.
    await db.batch([
      [
        `INSERT INTO entries (id, title, category_id, created_at, updated_at, entry_number)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [entry.id, entry.title, categoryId, entry.created_at, entry.updated_at, entry.entry_number],
      ],
      ...tagStatements('entry', entry.id, entry.tags),
      ...blocks.statements,
      ...tasks.statements,
    ]);
    blocks.commit();
    tasks.commit();
    rememberTemplateTasks(id, tasks.ids);
    set((s) => ({ entries: [entry, ...s.entries] }));
    if (start.templateId) useTemplateNoticeStore.getState().show({ entryId: entry.id, templateId: start.templateId });
    return entry;
  }),

  /**
   * Copies all content fields of the source entry; identity, number and
   * timestamps stay with the new one — and with the creation date the moon phase
   * that follows from it. The callers used to enumerate the field list
   * themselves — a new field would then silently be missing in individual places.
   */
  duplicateEntry: async (id) => {
    await get().ensureEntryContent(id);
    const src = get().getEntry(id);
    if (!src) return undefined;
    const copy = await get().createEntry({ categoryId: src.category_id, blank: true });
    const {
      id: _id,
      created_at: _created,
      updated_at: _updated,
      deleted_at: _deleted,
      entry_number: _number,
      ...fields
    } = src;
    await get().updateEntry(copy.id, { ...fields, title: displayTitle(i18n.t, 'entry', src.title) + i18n.t('common.copySuffix') });
    return get().getEntry(copy.id) ?? copy;
  },

  // serialized: see lib/serialize.ts. One key per entry.
  updateEntry: (id, change, { touch } = {}) => serialized(serialKey('entry', id), async () => {
    const entry = get().getEntry(id);
    if (!entry) return;
    let patch = typeof change === 'function' ? change(entry) : change;
    // Content that is not loaded yet is empty, not the saved one — whatever
    // sends it along cannot have read it. The editor only mounts
    // with content; this catches every other path.
    if (patch.content !== undefined && get().pendingContent?.has(id)) {
      console.warn('[entries] content of', id, 'not loaded yet — left as stored');
      const { content: _dropped, ...rest } = patch;
      patch = rest;
    }
    if (patch.created_at !== undefined) {
      const date = toStoredCreatedAt(patch.created_at);
      if (date === null) console.warn('[entries] not a date for', id, '— left as stored:', patch.created_at);
      const { created_at: _date, ...rest } = patch;
      patch = date === null ? rest : { ...rest, created_at: date };
    }
    if (!needsWrite(entry, patch, touch)) return;
    const db = await getDb();
    const merged: Entry = { ...entry, ...patch, updated_at: stampFor(entry.updated_at, touch) };

    // The blocks only if they are meant to change: as rows, only those that
    // changed (`planBlockWrite`), in the same transaction as the entry's row;
    // `content` in memory becomes what they give.
    const owner: BlockOwner = { kind: 'entry', id };
    const blocks = patch.content !== undefined
      ? await planContentWrite(db, owner, patch.content, merged.updated_at)
      : null;
    if (blocks) {
      merged.content = blocks.content;
      merged.block_tags = blocks.blockTags;
    }
    await db.batch([
      [
        `UPDATE entries
            SET title=$1, category_id=$2, updated_at=$3, created_at=$4, icon=$5
          WHERE id=$6`,
        [
          merged.title,
          merged.category_id,
          merged.updated_at,
          merged.created_at,
          merged.icon ?? null,
          id,
        ],
      ],
      // The links only when the tags are meant to change.
      ...(patch.tags !== undefined ? tagStatements('entry', id, merged.tags) : []),
      ...(blocks?.statements ?? []),
    ]);
    blocks?.commit();
    // A new date moves the entry: the list stays newest first, as loaded.
    const moved = merged.created_at !== entry.created_at;
    set((s) => {
      const entries = withEntry(s.entries, id, () => merged);
      return { entries: moved ? entries.sort(byCreatedDesc) : entries };
    });
  }),

  // An invalid date (a cleared input) is left out with a warning, not thrown.
  setEntryDate: async (id, date) => {
    if (Number.isNaN(date.getTime())) {
      console.warn('[entries] not a date for', id, '— left as stored');
      return;
    }
    await get().updateEntry(id, { created_at: date.toISOString() });
  },

  deleteEntry: (id) => get().deleteEntries([id]),

  // Serialized under every entry's key at once: `plan` sees each earlier write.
  updateEntries: (ids, plan) => serializedAll(ids.map((id) => serialKey('entry', id)), async () => {
    const wanted = new Set(ids);
    const written = new Map<string, Pick<Entry, 'category_id' | 'tags' | 'updated_at'>>();
    const before = new Map<string, EntryBulkPatch>();
    const statements: [string, unknown[]][] = [];
    for (const entry of get().entries) {
      if (!wanted.has(entry.id)) continue;
      const change = plan(entry);
      if (!change) continue;
      const { touch, ...patch } = change;
      if (!needsWrite(entry, patch, touch)) continue;
      const next = { ...entry, ...patch, updated_at: stampFor(entry.updated_at, touch) };
      written.set(entry.id, { category_id: next.category_id, tags: next.tags, updated_at: next.updated_at });
      before.set(entry.id, {
        ...('category_id' in patch ? { category_id: entry.category_id } : {}),
        ...('tags' in patch ? { tags: entry.tags } : {}),
        touch: entry.updated_at,
      });
      statements.push(['UPDATE entries SET category_id=$1, updated_at=$2 WHERE id=$3', [next.category_id, next.updated_at, entry.id]]);
      if (patch.tags !== undefined) statements.push(...tagStatements('entry', entry.id, next.tags));
    }
    if (!statements.length) return before;
    const db = await getDb();
    await db.batch(statements);
    // Only these fields onto the entry as it is now: its content may have
    // finished loading meanwhile.
    set((s) => ({ entries: s.entries.map((e) => { const w = written.get(e.id); return w ? { ...e, ...w } : e; }) }));
    return before;
  }),

  deleteEntries: async (ids) => {
    if (!ids.length) return;
    const db = await getDb();
    const now = nowIso();
    await db.batch(ids.map((id) => ['UPDATE entries SET deleted_at=$1 WHERE id=$2', [now, id]] as [string, unknown[]]));
    const gone = new Set(ids);
    set((s) => ({ entries: s.entries.filter((e) => !gone.has(e.id)) }));
  },

  restoreEntry: (id) => get().restoreEntries([id]),

  restoreEntries: async (ids) => {
    if (!ids.length) return;
    const db = await getDb();
    await db.batch(ids.map((id) => ['UPDATE entries SET deleted_at=NULL WHERE id=$1', [id]] as [string, unknown[]]));
    // Only these rows, sorted in as on load.
    const restored: Entry[] = [];
    const blockTags = await readBlockTags(db, ids);
    for (const id of ids) {
      const rows = await db.select<DbRow[]>(`SELECT ${LIST_COLUMNS} FROM entries WHERE id = $1`, [id]);
      if (!rows[0]) continue;
      restored.push({
        ...fromRow.entry({ ...rows[0], tags: await readTags(db, 'entry', id) }),
        block_tags: blockTags.get(id) ?? [],
        content: await selectContent(id),
      });
    }
    const back = new Set(restored.map((e) => e.id));
    set((s) => ({
      entries: [...s.entries.filter((e) => !back.has(e.id)), ...restored].sort(byCreatedDesc),
      // The full rows are here — even if the second stage is still running.
      pendingContent: s.pendingContent && withoutIds(s.pendingContent, back),
    }));
  },

  permanentlyDeleteEntry: async (id) => {
    const db = await getDb();
    await db.execute('DELETE FROM entries WHERE id=$1', [id]);
  },

  getEntry: (id) => findEntry(get().entries, id),
}));
