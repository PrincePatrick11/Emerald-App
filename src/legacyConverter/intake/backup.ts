import i18n from '../../i18n';
import { LegacyNotice } from '../notice';
import { liftToV31 } from '../oldSchema';
import type { Sql } from '../types';

/**
 * A `.emeralddb` of 0.1.x into the empty old scratch database: the rows of
 * every table the backup carries, as 0.1.3.6's own restore wrote them
 * (`doReplace` in its `dbBackup.ts`). Every 0.1.x release wrote the same frame
 * — `version: '1'`, `type: 'backup'`, `data` by table, `images` as old
 * absolute path → data URL —, older ones with fewer tables and columns.
 *
 * Unlike that restore, a built-in category the backup carries replaces the
 * seeded one: the backup holds what the user had (a renamed built-in among it).
 * The picture paths stay as the rows have them; the returned map gives their
 * bytes.
 */

type Row = Record<string, unknown>;

/** The backup's keys and the v31 tables they fill, in an order the rows can go in. */
const TABLES: readonly (readonly [key: string, table: string])[] = [
  ['wikiCategories', 'wiki_categories'],
  ['operationCategories', 'operation_categories'],
  ['altarCategories', 'altar_categories'],
  ['taskCategories', 'task_categories'],
  ['tags', 'tags'],
  ['journalEntries', 'journal_entries'],
  ['wikiArticles', 'wiki_articles'],
  ['operations', 'operations'],
  ['routines', 'routines'],
  ['altars', 'altars'],
  ['altarItems', 'altar_items'],
  ['altarPlacements', 'altar_placements'],
  ['tasks', 'tasks'],
  ['taskLinks', 'task_links'],
  ['customProperties', 'custom_properties'],
  ['links', 'links'],
];

/** The file's JSON, read once: `source` as text or already parsed; `undefined` when it is no JSON. */
export function parsedJson(source: unknown): unknown {
  if (typeof source !== 'string') return source;
  try {
    return JSON.parse(source);
  } catch {
    return undefined;
  }
}

/** What a backup of 0.1.x is: its frame, or `null` for anything else. `source`: as `parsedJson` takes it. */
export function parseLegacyBackup(source: unknown): { data: Record<string, unknown>; images: Record<string, unknown>; exportedAt: string } | null {
  const parsed = parsedJson(source);
  if (typeof parsed !== 'object' || parsed === null) return null;
  const file = parsed as Record<string, unknown>;
  if (file.version !== '1' || file.type !== 'backup') return null;
  if (typeof file.data !== 'object' || file.data === null) return null;
  const images = typeof file.images === 'object' && file.images !== null ? file.images as Record<string, unknown> : {};
  // The backup's own day, for the import window — not the day of the conversion.
  const exportedAt = typeof file.exportedAt === 'string' ? file.exportedAt : '';
  return { data: file.data as Record<string, unknown>, images, exportedAt };
}

/** A value as SQLite takes it: arrays and objects (JSON columns) as JSON text, booleans as 0/1. */
export function sqlValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value !== null && typeof value === 'object') return JSON.stringify(value);
  return value;
}

/**
 * Inserts `rows` into `table`, each with the columns it carries that the table
 * has (`PRAGMA table_info` — the file is untrusted, its keys never reach SQL
 * otherwise). A column the row lacks takes the table's default.
 */
export async function insertLegacyRows(db: Sql, table: string, rows: readonly unknown[], verb = 'INSERT OR REPLACE'): Promise<number> {
  const info = await db.select<{ name: string }[]>(`PRAGMA table_info(${table})`);
  const valid = new Set(info.map((c) => c.name));
  let inserted = 0;
  for (const raw of rows) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) continue;
    const row = raw as Row;
    const cols = Object.keys(row).filter((c) => valid.has(c));
    if (!cols.length) continue;
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
    await db.execute(
      `${verb} INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`,
      cols.map((c) => sqlValue(row[c])),
    );
    inserted += 1;
  }
  return inserted;
}

/**
 * A backup of another format version: every 0.1 release wrote '1', so it is
 * one of the 0.2.0 test builds. `source`: as `parsedJson` takes it.
 */
export function isTestBuildBackup(source: unknown): boolean {
  const parsed = parsedJson(source);
  if (typeof parsed !== 'object' || parsed === null) return false;
  const file = parsed as Record<string, unknown>;
  return file.type === 'backup' && typeof file.version === 'string' && file.version !== '1';
}

/**
 * Fills the empty old scratch `db` from the backup; returns its pictures (old
 * path → data URL). A backup of a 0.2.0 test build is refused as their
 * `.emerald` files are; anything else that is no 0.1.x backup as not old.
 */
export async function intakeBackup(source: unknown, db: Sql): Promise<Map<string, string>> {
  const backup = parseLegacyBackup(source);
  if (!backup) {
    throw new LegacyNotice(i18n.t(isTestBuildBackup(source) ? 'emeraldImport.oldVersion' : 'legacyConverter.notLegacy'));
  }
  await liftToV31(db);
  for (const [key, table] of TABLES) {
    const rows = backup.data[key];
    if (Array.isArray(rows)) await insertLegacyRows(db, table, rows);
  }
  const images = new Map<string, string>();
  for (const [path, dataUrl] of Object.entries(backup.images)) {
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) images.set(path, dataUrl);
  }
  return images;
}
