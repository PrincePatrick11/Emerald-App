/**
 * The rows of a 0.1.x database at 0.1.3.6's schema (v31), read once. Only
 * SELECTs: the database is a scratch copy, and even that is not changed here.
 */
import type { Sql } from '../types';

export type OldRow = Record<string, unknown>;

export interface OldData {
  journal: OldRow[];
  wiki: OldRow[];
  operations: OldRow[];
  creations: OldRow[];
  wikiCategories: OldRow[];
  operationCategories: OldRow[];
  taskCategories: OldRow[];
  tags: OldRow[];
  customProperties: OldRow[];
  routines: OldRow[];
  altars: OldRow[];
  altarItems: OldRow[];
  altarPlacements: OldRow[];
  altarCategories: OldRow[];
  altarIntentions: OldRow[];
  tasks: OldRow[];
  taskLinks: OldRow[];
}

/** The tables, each in a fixed order so that the result never depends on how SQLite happens to return rows. */
const QUERIES: Record<keyof OldData, string> = {
  journal: 'SELECT * FROM journal_entries ORDER BY created_at, id',
  wiki: 'SELECT * FROM wiki_articles ORDER BY created_at, id',
  operations: 'SELECT * FROM operations ORDER BY created_at, id',
  creations: 'SELECT * FROM creations ORDER BY created_at, id',
  wikiCategories: 'SELECT * FROM wiki_categories ORDER BY sort_order, id',
  operationCategories: 'SELECT * FROM operation_categories ORDER BY sort_order, id',
  taskCategories: 'SELECT * FROM task_categories ORDER BY sort_order, id',
  tags: 'SELECT * FROM tags ORDER BY name, id',
  customProperties: 'SELECT * FROM custom_properties ORDER BY sort_order, id',
  routines: 'SELECT * FROM routines ORDER BY created_at, id',
  altars: 'SELECT * FROM altars ORDER BY created_at, title, id',
  altarItems: 'SELECT * FROM altar_items ORDER BY created_at, id',
  altarPlacements: 'SELECT * FROM altar_placements ORDER BY z_index, id',
  altarCategories: 'SELECT * FROM altar_categories ORDER BY sort_order, id',
  altarIntentions: 'SELECT * FROM altar_intentions ORDER BY date',
  tasks: 'SELECT * FROM tasks ORDER BY sort_order, created_at, id',
  taskLinks: 'SELECT * FROM task_links ORDER BY id',
};

export async function readOld(db: Sql): Promise<OldData> {
  const out = {} as OldData;
  for (const key of Object.keys(QUERIES) as (keyof OldData)[]) {
    out[key] = await db.select<OldRow[]>(QUERIES[key]);
  }
  return out;
}

export const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
export const strOrNull = (v: unknown): string | null => {
  const s = str(v);
  return s ? s : null;
};
export const num = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return v != null && v !== '' && Number.isFinite(n) ? n : fallback;
};
/** `1`, `true` or `'1'` — 0.1.x wrote numbers, a backup may carry booleans. */
export const flag = (v: unknown): boolean => v === true || (v != null && v !== false && Number(v) === 1);

/** A JSON array column as a list of strings; anything unreadable as none. */
export function stringList(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  if (typeof v !== 'string' || !v.trim()) return [];
  try {
    const parsed = JSON.parse(v) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** The titles 0.1.x gave untitled rows; today an untitled entry has an empty title (v48). */
const UNTITLED = new Set(['Untitled Entry', 'Untitled Article', 'Untitled Operation', 'Untitled Altar', 'Untitled Creation']);

export function entryTitle(v: unknown): string {
  const title = str(v);
  return UNTITLED.has(title.trim()) ? '' : title;
}
