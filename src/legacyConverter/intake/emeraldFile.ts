import i18n from '../../i18n';
import { LegacyNotice } from '../notice';
import { liftToV31 } from '../oldSchema';
import type { Sql } from '../types';
import { insertLegacyRows, parsedJson } from './backup';

/**
 * A `.emerald` of 0.1.x — one journal entry, wiki article, operation or (from
 * 0.1.3.5 on) altar — into the empty old scratch database, as that release's
 * import (`importFromEmerald` in its `emeraldFormat.ts`) laid it out: the
 * meta into the columns, custom properties into `custom_properties`, an
 * altar's items, placements and categories into their tables. Every 0.1.x
 * release wrote `version: '1'`; the frame never changed, only the meta grew.
 *
 * Where that import looked things up in the vault it imported into — linked
 * entries by title, a custom category by name — the scratch has nothing to
 * look in. So the file's own references are kept instead of dropped:
 *
 * - the ids of linked operations and articles go into the columns as the file
 *   names them, and every reference with its title into `emerald_file_refs`,
 *   a table of the converter's own, so that the conversion can name them;
 * - a category the scratch lacks is created under the file's name.
 *
 * The creation date is the file's (that import set "now"). Picture paths stay
 * as written; the returned map gives their bytes.
 */

type Row = Record<string, unknown>;

/** The entry an `.emerald` of 0.1.x is about, and the meta keys that release read. */
interface LegacyEmeraldFile {
  type: 'journal' | 'wiki' | 'operations' | 'altar';
  title: string;
  createdAt: string;
  content: string;
  images: Record<string, unknown>;
  meta: Row;
}

/** What an `.emerald` of 0.1.x is: its frame, or `null` for anything else. `source`: as `parsedJson` takes it. */
export function parseLegacyEmerald(source: unknown): LegacyEmeraldFile | null {
  const parsed = parsedJson(source);
  if (typeof parsed !== 'object' || parsed === null) return null;
  const file = parsed as Row;
  if (file.version !== '1') return null;
  if (!['journal', 'wiki', 'operations', 'altar'].includes(String(file.type))) return null;
  return {
    type: file.type as LegacyEmeraldFile['type'],
    title: typeof file.title === 'string' ? file.title : '',
    createdAt: typeof file.createdAt === 'string' && file.createdAt ? file.createdAt : new Date().toISOString(),
    content: typeof file.content === 'string' ? file.content : '',
    images: typeof file.images === 'object' && file.images !== null ? file.images as Row : {},
    meta: typeof file.meta === 'object' && file.meta !== null ? file.meta as Row : {},
  };
}

/** The converter's record of what a file referred to: kind, the id in the exporting vault (if any) and the title. */
const REFS_DDL = `CREATE TABLE IF NOT EXISTS emerald_file_refs (
  entry_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  target_id TEXT,
  title TEXT NOT NULL,
  sort_order INTEGER NOT NULL
)`;

const BUILTIN_WIKI_CATEGORY_IDS = [
  'paradigm', 'bannung', 'meditation', 'ritual', 'deity', 'herb', 'symbol', 'tool', 'concept', 'spell', 'other',
];

const nonEmpty = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = (v: unknown): number | null => (typeof v === 'boolean' ? (v ? 1 : 0) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Without the keys whose value is `null`: the table's default applies there, as in that release. */
function defined(row: Row): Row {
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== undefined));
}

async function ensureTags(db: Sql, names: string[]): Promise<void> {
  for (const name of names) {
    await db.execute('INSERT OR IGNORE INTO tags (id, name) VALUES ($1, $2)', [crypto.randomUUID(), name]);
  }
}

async function insertCustomProps(db: Sql, entryId: string, entryType: string, props: unknown[]): Promise<void> {
  let order = 0;
  for (const raw of props) {
    if (typeof raw !== 'object' || raw === null) continue;
    const p = raw as Row;
    await insertLegacyRows(db, 'custom_properties', [defined({
      id: crypto.randomUUID(),
      entry_id: entryId,
      entry_type: entryType,
      name: nonEmpty(p.name) ?? '',
      type: nonEmpty(p.type) ?? 'text',
      value: typeof p.value === 'string' ? p.value : null,
      meta: typeof p.meta === 'string' ? p.meta : null,
      show_in_entry: bool(p.showInEntry) ?? 0,
      sort_order: order++,
    })], 'INSERT');
  }
}

async function addRef(db: Sql, entryId: string, kind: string, targetId: string | null, title: string, order: number): Promise<void> {
  await db.execute(
    'INSERT INTO emerald_file_refs (entry_id, kind, target_id, title, sort_order) VALUES ($1,$2,$3,$4,$5)',
    [entryId, kind, targetId, title, order],
  );
}

/** Linked entries as `{ id, title }`; very old files name titles only. */
function linked(meta: Row, key: 'linkedOps' | 'linkedWiki', titlesKey: 'linkedOpsTitles' | 'linkedWikiTitles'): { id: string | null; title: string }[] {
  if (Array.isArray(meta[key])) {
    return list(meta[key]).flatMap((v) => {
      const o = typeof v === 'object' && v !== null ? v as Row : {};
      const title = nonEmpty(o.title) ?? '';
      const id = nonEmpty(o.id);
      return id || title ? [{ id, title }] : [];
    });
  }
  return list(meta[titlesKey]).flatMap((t) => (typeof t === 'string' && t ? [{ id: null, title: t }] : []));
}

async function intakeJournal(db: Sql, file: LegacyEmeraldFile, id: string, tags: string[]): Promise<void> {
  const m = file.meta;
  const ops = linked(m, 'linkedOps', 'linkedOpsTitles');
  const wiki = linked(m, 'linkedWiki', 'linkedWikiTitles');
  await insertLegacyRows(db, 'journal_entries', [defined({
    id,
    title: file.title,
    content: file.content,
    created_at: file.createdAt,
    updated_at: file.createdAt,
    tags: JSON.stringify(tags),
    moon_phase: nonEmpty(m.moonPhase),
    entry_number: 1,
    is_bannung: bool(m.isBannung) ?? 0,
    is_meditation: bool(m.isMeditation) ?? 0,
    meditation_duration: num(m.meditationDuration),
    linked_operation_ids: JSON.stringify(ops.flatMap((o) => (o.id ? [o.id] : []))),
    linked_wiki_ids: JSON.stringify(wiki.flatMap((o) => (o.id ? [o.id] : []))),
  })], 'INSERT');
  let order = 0;
  for (const [kind, key] of [['paradigm', 'paradigmaTitle'], ['bannung', 'bannungTitle'], ['meditation', 'meditationTitle']] as const) {
    const title = nonEmpty(m[key]);
    if (title) await addRef(db, id, kind, null, title, order++);
  }
  for (const o of ops) await addRef(db, id, 'operation', o.id, o.title, order++);
  for (const o of wiki) await addRef(db, id, 'wiki', o.id, o.title, order++);
}

/** The id of a category with this name in `table`, created if the scratch has none. */
async function categoryByName(db: Sql, table: string, name: string, emoji: string): Promise<string> {
  const found = await db.select<{ id: string }[]>(`SELECT id FROM ${table} WHERE name = $1 AND deleted_at IS NULL LIMIT 1`, [name]);
  if (found[0]) return found[0].id;
  const id = crypto.randomUUID();
  const order = await db.select<{ n: number }[]>(`SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM ${table}`);
  await db.execute(
    `INSERT INTO ${table} (id, name, emoji, sort_order, is_builtin) VALUES ($1,$2,$3,$4,0)`,
    [id, name, emoji, order[0]?.n ?? 0],
  );
  return id;
}

async function intakeWiki(db: Sql, file: LegacyEmeraldFile, id: string, tags: string[]): Promise<void> {
  const m = file.meta;
  let category = 'other';
  const fileCategory = nonEmpty(m.wikiCategoryId);
  if (fileCategory && BUILTIN_WIKI_CATEGORY_IDS.includes(fileCategory)) category = fileCategory;
  else if (nonEmpty(m.wikiCategoryName)) category = await categoryByName(db, 'wiki_categories', nonEmpty(m.wikiCategoryName)!, '📄');
  await insertLegacyRows(db, 'wiki_articles', [defined({
    id,
    title: file.title,
    slug: id,
    content: file.content,
    category,
    created_at: file.createdAt,
    updated_at: file.createdAt,
    tags: JSON.stringify(tags),
    icon: nonEmpty(m.icon),
    entry_number: 1,
  })], 'INSERT');
}

async function intakeOperation(db: Sql, file: LegacyEmeraldFile, id: string, tags: string[]): Promise<void> {
  const m = file.meta;
  const name = nonEmpty(m.opCategoryName);
  let category: string;
  if (name) {
    category = await categoryByName(db, 'operation_categories', name, '⚡');
  } else {
    const first = await db.select<{ id: string }[]>('SELECT id FROM operation_categories ORDER BY sort_order LIMIT 1');
    category = first[0]?.id ?? 'sigils';
  }
  await insertLegacyRows(db, 'operations', [defined({
    id,
    title: file.title,
    content: file.content,
    category_id: category,
    created_at: file.createdAt,
    updated_at: file.createdAt,
    tags: JSON.stringify(tags),
    is_active: bool(m.isActive) ?? 1,
    end_date: nonEmpty(m.endDate),
    version: nonEmpty(m.version),
    icon: nonEmpty(m.icon),
    entry_number: 1,
  })], 'INSERT');
}

async function intakeAltar(db: Sql, file: LegacyEmeraldFile, id: string): Promise<void> {
  const m = file.meta;
  await insertLegacyRows(db, 'altars', [defined({
    id,
    title: file.title || 'Untitled Altar',
    intention: file.content || '',
    background_preset: nonEmpty(m.altarBackgroundPreset),
    background_image_data: nonEmpty(m.altarBackgroundImagePath),
    background_overlay: num(m.altarBackgroundOverlay),
    background_overlay_color: nonEmpty(m.altarBackgroundOverlayColor),
    thumbnail_data: nonEmpty(m.altarThumbnailData),
    icon_data: nonEmpty(m.altarIconData),
    grid_enabled: bool(m.altarGridEnabled),
    grid_size: num(m.altarGridSize),
    grid_opacity: num(m.altarGridOpacity),
    grid_color: nonEmpty(m.altarGridColor),
    snap_to_grid: bool(m.altarSnapToGrid),
    rotation_snap_enabled: bool(m.altarRotationSnapEnabled),
    rotation_snap_angle: num(m.altarRotationSnapAngle),
    snap_scale_to_grid: bool(m.altarSnapScaleToGrid),
    resolution: nonEmpty(m.altarResolution),
    created_at: file.createdAt,
    updated_at: file.createdAt,
  })], 'INSERT');

  for (const raw of list(m.altarCategories)) {
    const c = typeof raw === 'object' && raw !== null ? raw as Row : {};
    const name = nonEmpty(c.name);
    if (!name) continue;
    const exists = await db.select<{ n: number }[]>('SELECT COUNT(*) AS n FROM altar_categories WHERE lower(name) = lower($1)', [name]);
    if ((exists[0]?.n ?? 0) > 0) continue;
    const order = await db.select<{ n: number }[]>('SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM altar_categories');
    await db.execute(
      'INSERT INTO altar_categories (id, name, emoji, created_at, sort_order) VALUES ($1,$2,$3,$4,$5)',
      [crypto.randomUUID(), name, nonEmpty(c.emoji) ?? '✨', file.createdAt, order[0]?.n ?? 0],
    );
  }

  const itemIds = new Map<string, string>();
  for (const raw of list(m.altarItems)) {
    const it = typeof raw === 'object' && raw !== null ? raw as Row : {};
    const fileId = nonEmpty(it.id);
    if (!fileId || itemIds.has(fileId)) continue;
    const itemId = crypto.randomUUID();
    itemIds.set(fileId, itemId);
    await insertLegacyRows(db, 'altar_items', [defined({
      id: itemId,
      name: nonEmpty(it.name) ?? '',
      emoji: nonEmpty(it.emoji),
      category: nonEmpty(it.category),
      note: typeof it.note === 'string' ? it.note : '',
      image_data: nonEmpty(it.imageData),
      created_at: file.createdAt,
    })], 'INSERT');
  }

  for (const raw of list(m.altarPlacements)) {
    const p = typeof raw === 'object' && raw !== null ? raw as Row : {};
    const itemId = itemIds.get(String(p.itemId));
    if (!itemId) continue;
    await insertLegacyRows(db, 'altar_placements', [defined({
      id: crypto.randomUUID(),
      altar_id: id,
      item_id: itemId,
      x: num(p.x),
      y: num(p.y),
      z_index: num(p.z_index),
      width: num(p.width),
      height: num(p.height),
      rotation: num(p.rotation),
      opacity: num(p.opacity),
      locked: bool(p.locked) ?? 0,
      hidden: bool(p.hidden) ?? 0,
    })], 'INSERT');
  }
}

/** Fills the empty old scratch `db` from the file; returns its pictures (old path → data URL). */
export async function intakeEmeraldFile(source: unknown, db: Sql): Promise<Map<string, string>> {
  const file = parseLegacyEmerald(source);
  if (!file) throw new LegacyNotice(i18n.t('legacyConverter.notLegacy'));
  await liftToV31(db);
  await db.execute(REFS_DDL);

  const id = crypto.randomUUID();
  const tags = list(file.meta.tags).filter((t): t is string => typeof t === 'string' && t.trim() !== '');
  if (file.type !== 'altar') await ensureTags(db, tags);
  if (file.type === 'journal') await intakeJournal(db, file, id, tags);
  else if (file.type === 'wiki') await intakeWiki(db, file, id, tags);
  else if (file.type === 'operations') await intakeOperation(db, file, id, tags);
  else await intakeAltar(db, file, id);

  if (file.type !== 'altar') {
    await insertCustomProps(db, id, file.type === 'operations' ? 'operation' : file.type, list(file.meta.customProps));
  }

  const images = new Map<string, string>();
  for (const [path, dataUrl] of Object.entries(file.images)) {
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) images.set(path, dataUrl);
  }
  return images;
}
