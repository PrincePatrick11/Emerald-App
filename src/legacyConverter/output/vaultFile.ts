/**
 * The model as the content of a `.vault.emerald`: written into a
 * fresh scratch vault — created exactly as `db.ts` creates a new one, so the
 * built-in categories, templates and views are those of a real vault — and
 * read back with the backup's own `collectVaultContent`. What the import
 * then reads is what any vault's backup would carry; nothing of the format is
 * built by hand.
 */
import type { TFunction } from 'i18next';
import { BASELINE_VERSION, STARTER_CATEGORY_IDS } from '../../lib/schema';
import { createFreshVault } from '../../lib/freshVault';
import { categoryKey } from '../../lib/categories';
import { copyBlockStatements, type Statement } from '../../lib/blockStore';
import { tagInsertStatements } from '../../lib/tagRefs';
import { isImageIcon } from '../../lib/helpers';
import { collectVaultContent, vaultManifestOf, type BackupOptions, type VaultContent } from '../../lib/dbBackup';
import { parseVaultManifest } from '../../lib/emerald/manifest';
import type Database from '../../lib/sqlite';
import type { BlockInstance } from '../../lib/blocks/types';
import type { Model, Sql } from '../types';

/**
 * The whole vault, trash included; no lexicon (0.1.x had none), no settings
 * (0.1.x kept them outside the database). Every kind named on purpose: a new
 * one is a decision for the converter too.
 */
export const CONVERTED_VAULT_OPTIONS: BackupOptions = {
  categoryIds: null,
  includeUncategorized: true,
  includeTasks: true,
  includeCategories: true,
  includeTemplates: true,
  includeViews: true,
  includeBlocks: true,
  includeTags: true,
  includeImages: true,
  includeLexicon: false,
  dateFrom: '',
  dateTo: '',
  includeDeleted: true,
  includeSettings: false,
};

async function run(db: Sql, statements: readonly (Statement | [string, unknown[]])[]): Promise<void> {
  for (const [query, values] of statements) await db.execute(query, [...values]);
}

function insert(table: string, row: Record<string, unknown>): Statement {
  const columns = Object.keys(row);
  return [`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})`, columns.map((c) => row[c])];
}

const blockCopies = (blocks: readonly BlockInstance[]) => blocks.map((block) => ({ block, position: null, updatedAt: null }));

export async function buildVaultContent(
  model: Model,
  target: Sql,
  t: TFunction,
): Promise<{ content: VaultContent; images: string[]; icons: string[] }> {
  const db = target as unknown as Database;
  await createFreshVault(db, t, BASELINE_VERSION);

  // The old modules that are categories today (Journal, Sigils, Altars) go
  // onto their seeded rows, and so does an old category of the same name as a
  // seeded one (`categoryKey`): there is only one. Every other old category
  // stays its own — under a new ID where its old one is taken by a seeded row
  // of another name (the old built-in `ritual` is not today's starter).
  const seededRows = await db.select<{ id: string; name: string; is_builtin: number }[]>('SELECT id, name, is_builtin FROM categories');
  const seeded = new Set(seededRows.map((r) => r.id));
  // A built-in by the name the app shows ("Diario"), not its English seed — as the import compares them.
  const shownName = (r: { id: string; name: string; is_builtin: number }) =>
    (r.is_builtin ? t(`categories.builtin.${r.id}`, { defaultValue: r.name }) : r.name);
  const seededByName = new Map(seededRows.map((r) => [categoryKey(shownName(r)), r.id]));
  const mergedInto = new Map<string, string>();
  const [{ n: categoryBase }] = await db.select<{ n: number }[]>('SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM categories');
  for (const category of model.categories) {
    // Onto a seeded row, with the old emoji where an old category of that name had one (`buildCategories`).
    const onto = category.is_builtin && seeded.has(category.id) ? category.id : seededByName.get(categoryKey(category.name));
    if (onto) {
      if (onto !== category.id) mergedInto.set(category.id, onto);
      await db.execute('UPDATE categories SET emoji=$1 WHERE id=$2', [category.emoji, onto]);
      continue;
    }
    let id = category.id;
    if (seeded.has(id) || STARTER_CATEGORY_IDS.has(id)) {
      id = crypto.randomUUID();
      mergedInto.set(category.id, id);
    }
    await run(db, [insert('categories', {
      id, name: category.name, emoji: category.emoji, sort_order: categoryBase + category.sort_order,
      is_builtin: 0, deleted_at: category.deleted_at,
    })]);
  }
  // A starter the vault was not seeded with (never the case today) would leave its entries uncategorized.
  const categories = new Set((await db.select<{ id: string }[]>('SELECT id FROM categories')).map((r) => r.id));
  const categoryOf = (raw: string | null) => {
    const id = raw && (mergedInto.get(raw) ?? raw);
    return id && categories.has(id) ? id : null;
  };

  for (const tag of model.tags) await run(db, [insert('tags', { ...tag })]);

  for (const definition of model.blockDefinitions) await run(db, [insert('block_definitions', { ...definition })]);

  for (const entry of model.entries) {
    await run(db, [insert('entries', {
      id: entry.id, title: entry.title, category_id: categoryOf(entry.category_id), entry_number: entry.entry_number,
      icon: entry.icon, cover_image: entry.cover_image, created_at: entry.created_at, updated_at: entry.updated_at,
      deleted_at: entry.deleted_at,
    })]);
    await run(db, copyBlockStatements({ kind: 'entry', id: entry.id }, blockCopies(entry.blocks), entry.updated_at));
    await run(db, tagInsertStatements('entry', entry.id, entry.tags));
  }

  const [{ n: templateBase }] = await db.select<{ n: number }[]>('SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM templates');
  for (const template of model.templates) {
    await run(db, [insert('templates', {
      id: template.id, name: template.name, icon: template.icon, title: template.title,
      sort_order: templateBase + template.sort_order, created_at: template.created_at, updated_at: template.updated_at,
    })]);
    await run(db, copyBlockStatements({ kind: 'template', id: template.id }, blockCopies(template.blocks), template.updated_at));
    await run(db, tagInsertStatements('template', template.id, template.tags));
  }

  for (const image of model.images) {
    await run(db, [insert('images', {
      id: image.id, file: image.file, name: image.name, note: image.note, detached: '[]',
      created_at: image.created_at, updated_at: image.updated_at, deleted_at: image.deleted_at,
    })]);
    await run(db, tagInsertStatements('image', image.id, image.tags));
  }

  // Parents after their children are written: every task first without one.
  for (const task of model.tasks) {
    const { tags, ...row } = task;
    await run(db, [insert('tasks', { ...row, category_id: categoryOf(row.category_id), parent_task_id: null })]);
    await run(db, tagInsertStatements('task', task.id, tags));
  }
  for (const task of model.tasks) {
    if (task.parent_task_id) await db.execute('UPDATE tasks SET parent_task_id = $1 WHERE id = $2', [task.parent_task_id, task.id]);
  }
  for (const link of model.taskLinks) await run(db, [insert('task_links', { ...link })]);

  const collected = await collectVaultContent(db, CONVERTED_VAULT_OPTIONS, { settings: undefined });
  const icons = new Set<string>();
  for (const entry of model.entries) if (entry.icon && isImageIcon(entry.icon)) icons.add(entry.icon);
  for (const template of model.templates) if (isImageIcon(template.icon)) icons.add(template.icon);
  // What the import will read first: a file it would refuse is a fault of the conversion.
  const problem = parseVaultManifest(JSON.stringify(vaultManifestOf(collected.content)));
  if (typeof problem === 'string') throw new Error(`converted vault refused by the import: ${problem}`);
  return { ...collected, icons: [...icons] };
}
