import type { TFunction } from 'i18next';
import type Database from './sqlite';
import { createSchema, seedBuiltins } from './schema';
import { seedBuiltinTemplates } from './templateRows';

/**
 * A new vault in the empty database `db`: the schema straight from
 * `schema.ts`, the starter set and the built-in templates in the language of
 * `t`, stamped with `baseline` last — until the stamp it counts as unfinished
 * and is created again on the next open. The one recipe for a new vault:
 * `runMigrations` uses it, and so does the converter of 0.1.x data, whose
 * vaults must come out exactly like one made here.
 */
export async function createFreshVault(db: Database, t: TFunction, baseline: number): Promise<void> {
  await createSchema(db);
  await seedBuiltins(db, (key) => t(key));
  // Not in seedBuiltins: schema.ts imports no block logic.
  await seedBuiltinTemplates(db, t);
  await db.execute(
    'INSERT INTO schema_version (version, name, applied_at) VALUES ($1, $2, $3)',
    [baseline, 'baseline', new Date().toISOString()],
  );
}
