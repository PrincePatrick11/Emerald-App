/**
 * The three category tables of 0.1.x (wiki, operations, tasks) as today's one
 * `categories`: every old category becomes a category of its own, with the
 * name 0.1.3.6 showed for it and its emoji — the built-ins too ("Other",
 * "General", Ritual, Deity …). Only categories of the same name become one
 * (`categoryKey`, as the app compares names): across the old tables, with the
 * three modules of old that are categories today (Journal, Sigils, Altars),
 * and with a starter of the new vault (`output/vaultFile.ts`). A live one
 * wins over one in the trash; the merged category keeps the old emoji.
 */
import { categoryKey } from '../../lib/categories';
import { ALTAR_CATEGORY_ID, JOURNAL_CATEGORY_ID, SIGIL_CATEGORY_ID, STARTER_CATEGORY_IDS } from '../../lib/schema';
import type { ModelCategory } from '../types';
import { flag, str, strOrNull, type OldData, type OldRow } from './old';
import type { LegacyStrings } from './strings';

export type CategoryTable = 'wiki' | 'operation' | 'task';

export interface Categories {
  rows: ModelCategory[];
  /** The new category of an old row's category ID, or `null` (uncategorized). */
  of(table: CategoryTable, oldId: unknown): string | null;
  /** The name and emoji 0.1.3.6 showed for an old category — the heading of a link block. */
  shown(table: CategoryTable, oldId: unknown): { label: string; emoji: string } | undefined;
}


/**
 * IDs a vault of today gives its own rows (built-ins, starters): an old
 * category under one of them — the old built-in `ritual` — is not that row,
 * and takes a new ID, or the import would put it onto the seeded row.
 */
const TAKEN_IDS: ReadonlySet<string> = new Set([JOURNAL_CATEGORY_ID, SIGIL_CATEGORY_ID, ALTAR_CATEGORY_ID, ...STARTER_CATEGORY_IDS]);

/** The IDs that only map onto the seeded rows of a fresh vault. */
const SEEDED_BUILTINS = new Set([JOURNAL_CATEGORY_ID, SIGIL_CATEGORY_ID, ALTAR_CATEGORY_ID]);

export function buildCategories(old: OldData, strings: LegacyStrings): Categories {
  const builtinNames: Record<CategoryTable, Record<string, string>> = {
    wiki: strings.wikiCategories,
    operation: strings.operationCategories,
    task: {},
  };
  /** The name 0.1.3.6 showed: a built-in's from its locale (the row holds the English seed name), else the row's own. */
  const shownName = (table: CategoryTable, row: OldRow): string => {
    const id = str(row.id);
    const builtin = table === 'task' ? false : flag(row.is_builtin) || id === 'other';
    return (builtin && builtinNames[table][id]) || str(row.name).trim();
  };

  const sources: [CategoryTable, OldRow[]][] = [
    ['wiki', old.wikiCategories],
    ['operation', old.operationCategories],
    ['task', old.taskCategories],
  ];

  /** `old`: the emoji is an old category's — a seeded group's own gives way to the first old one. */
  interface Group { id: string; name: string; emoji: string; old: boolean; live: boolean; deleted_at: string | null; seeded: boolean }
  const groups: Group[] = [];
  const byKey = new Map<string, Group>();
  const byId = new Map<string, Group>();
  const mapping = new Map<string, Group | null>();
  const shown = new Map<string, { label: string; emoji: string }>();

  const add = (id: string, name: string, emoji: string, deletedAt: string | null, seeded: boolean): Group => {
    const key = categoryKey(name);
    let group = byId.get(id) ?? (key ? byKey.get(key) : undefined);
    if (!group) {
      group = { id, name, emoji, old: !seeded, live: false, deleted_at: deletedAt, seeded };
      groups.push(group);
      byId.set(id, group);
    } else if (!seeded && emoji && (!group.old || (!group.live && !deletedAt))) {
      // Merged by name, the old look stays: an old emoji over a seeded one,
      // a live category's over one in the trash.
      group.emoji = emoji;
      group.old = true;
    }
    if (seeded && !group.seeded) {
      // A built-in or starter takes over the group: its ID is the one every vault knows.
      byId.delete(group.id);
      group.id = id;
      group.seeded = true;
      byId.set(id, group);
    }
    if (key && !byKey.has(key)) byKey.set(key, group);
    if (!deletedAt) {
      group.live = true;
      group.deleted_at = null;
    }
    return group;
  };

  add(JOURNAL_CATEGORY_ID, strings.journal, '📓', null, true);
  add(SIGIL_CATEGORY_ID, strings.operationCategories.sigils, '🔯', null, true);
  add(ALTAR_CATEGORY_ID, strings.altar, '🪔', null, true);

  const ownIds = new Map<string, string>();
  const ownId = (id: string) => {
    if (!TAKEN_IDS.has(id)) return id;
    let fresh = ownIds.get(id);
    if (!fresh) ownIds.set(id, fresh = crypto.randomUUID());
    return fresh;
  };
  for (const [table, rows] of sources) {
    for (const row of rows) {
      const id = str(row.id);
      if (!id) continue;
      const mapKey = `${table}:${id}`;
      const name = shownName(table, row);
      shown.set(mapKey, { label: name, emoji: str(row.emoji) });
      const group = add(ownId(id), name, str(row.emoji) || '📁', strOrNull(row.deleted_at), false);
      mapping.set(mapKey, group);
    }
  }
  const rows: ModelCategory[] = groups.map((g, i) => ({
    id: g.id,
    name: g.name,
    emoji: g.emoji,
    sort_order: i,
    is_builtin: SEEDED_BUILTINS.has(g.id) ? 1 : 0,
    deleted_at: g.seeded ? null : g.deleted_at,
  }));
  const ids = new Set(rows.map((r) => r.id));

  return {
    rows,
    of(table, oldId) {
      const id = str(oldId);
      if (!id) return null;
      // Read at the end: a group's ID changes when a built-in takes it over.
      const mapped = mapping.get(`${table}:${id}`)?.id;
      // A dangling category ID: uncategorized.
      return mapped && ids.has(mapped) ? mapped : null;
    },
    shown(table, oldId) {
      return shown.get(`${table}:${str(oldId)}`);
    },
  };
}
