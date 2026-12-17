import type Database from './sqlite';
import { definitionToRow, remapDefinitionCategories, type BlockDefinition } from './blocks/definitions';

/**
 * The accesses to `block_definitions` that the store, migrations and imports
 * share. Here instead of in the store, because migrations and `lib/` modules
 * must not import a store.
 */

/** The next free slot at the end of the list — also behind definitions in the trash. */
export async function nextDefinitionSortOrder(db: Database): Promise<number> {
  const rows = await db.select<{ n: number }[]>('SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM block_definitions');
  return rows[0]?.n ?? 0;
}

/**
 * One category merging into another: every definition (the trash included)
 * whose elements' settings name `from` names `to` instead — as each kind
 * reports its categories (`remapDefinitionCategories`), its time kept.
 * Returns the IDs of the definitions that changed. Like `recategorizeBlocks`
 * outside the store's save queue: a definition being edited keeps its draft, and
 * a filter it writes back naming the merged ID is ignored on reading.
 */
export async function recategorizeDefinitionRows(db: Database, from: string, to: string): Promise<string[]> {
  const rows = await db.select<{ id: string; elements: string }[]>(
    'SELECT id, elements FROM block_definitions WHERE instr(elements, $1) > 0', [from],
  );
  const changed: string[] = [];
  for (const row of rows) {
    const elements = remapDefinitionCategories(row.elements, (id) => (id === from ? to : undefined));
    if (elements === row.elements) continue;
    await db.execute('UPDATE block_definitions SET elements=$1 WHERE id=$2', [elements, row.id]);
    changed.push(row.id);
  }
  return changed;
}

export async function insertDefinitionRow(db: Database, def: BlockDefinition): Promise<void> {
  const row = definitionToRow(def);
  await db.execute(
    `INSERT INTO block_definitions
       (id, name, icon, elements, display, sort_order, created_at, updated_at, deleted_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      row.id, row.name, row.icon, row.elements, row.display, row.sort_order,
      row.created_at, row.updated_at, row.deleted_at,
    ]
  );
}
