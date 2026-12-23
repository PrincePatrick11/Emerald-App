/**
 * Checks the schema of a fresh vault, and that everything from before the
 * fresh start of the schema is refused without being touched.
 *
 * `schema.ts` is the only record of the schema: `db.ts` creates fresh vaults
 * straight from it, and the old migration chain is gone. What is left to
 * prove is that the fresh vault is what the app and its import expect —
 * foreign keys, the checks no constraint can do, the seeds, the indexes the
 * lists rely on, the readers of the block rows, a backup's round trip — and
 * that a vault, a backup or a file from an older version comes back as a
 * refusal, byte for byte as it was.
 *
 * Runs against `node:sqlite` instead of the app, so the run takes seconds
 * and needs no Tauri environment.
 *
 *   npm run check:schema
 */
import { build } from 'esbuild';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const workDir = mkdtempSync(join(tmpdir(), 'emerald-schema-'));

/* ------------------------------------------------------------------ *
 * Adapter: node:sqlite behind the interface of src/lib/sqlite.ts
 * ------------------------------------------------------------------ */

/**
 * The app uses `$1` placeholders. node:sqlite does not bind those positionally
 * ("column index out of range"), whereas SQLite's own `?1` form does — even
 * when the same placeholder occurs several times, as in `trashStore.emptyTrash`.
 */
function toIndexedPlaceholders(sql) {
  return sql.replace(/\$(\d+)/g, '?$1');
}

class HarnessDb {
  constructor(path) {
    this.raw = new DatabaseSync(path);
  }

  async execute(sql, params = []) {
    if (!params.length) {
      // exec() copes with PRAGMA and VACUUM, prepare().run() does not consistently.
      this.raw.exec(sql);
      return { rowsAffected: 0 };
    }
    const stmt = this.raw.prepare(toIndexedPlaceholders(sql));
    const info = stmt.run(...params);
    return { rowsAffected: Number(info.changes ?? 0) };
  }

  async select(sql, params = []) {
    const stmt = this.raw.prepare(toIndexedPlaceholders(sql));
    return stmt.all(...params);
  }

  /** Like `db_batch`: one transaction, all or nothing. */
  async batch(statements) {
    let affected = 0;
    this.raw.exec('BEGIN');
    try {
      for (const [sql, params = []] of statements) affected += (await this.execute(sql, params)).rowsAffected;
      this.raw.exec('COMMIT');
    } catch (err) {
      this.raw.exec('ROLLBACK');
      throw err;
    }
    return affected;
  }

  close() {
    this.raw.close();
  }
}

/* ------------------------------------------------------------------ *
 * Build the bundle — the Tauri modules do not exist in node
 * ------------------------------------------------------------------ */

const STUBS = {
  '@tauri-apps/api/core': `
    export async function invoke(cmd, args) {
      // The database here is HarnessDb. A path that nevertheless wants to open it
      // through the app layer (src/lib/sqlite.ts) should fail loudly.
      if (String(cmd).startsWith('db_')) throw new Error(cmd + ' is not used in the harness');
      // vaultManager reads vaults.json: none here, a first start.
      if (cmd === 'read_file') throw new Error('ENOENT (Harness)');
      if (cmd === 'save_image') {
        // The backup checks give every picture a name of its own (section 11).
        if (globalThis.harnessSaveImage) return globalThis.harnessSaveImage(String(args?.dataUrl ?? ''));
        return '${'c'.repeat(64)}.png';
      }
      // Icons the same way, in a folder of their own (section 11 lists them).
      if (cmd === 'save_icon') {
        if (globalThis.harnessSaveImage) return globalThis.harnessSaveImage(String(args?.dataUrl ?? ''));
        return '${'f'.repeat(64)}.png';
      }
      // The backup import asks which pictures the vault has: none here.
      if (cmd === 'list_image_files') return [];
      // The icons the backup export may embed: those a check puts here.
      if (cmd === 'list_icon_files') return (globalThis.harnessIconFiles ?? []).map((name) => ({ name, bytes: 1 }));
      // A backup embeds its pictures; the harness has no files, so the name stands in for the bytes.
      // An icon is no file of images/, as in the vault.
      if (cmd === 'read_image_as_base64' && (globalThis.harnessIconFiles ?? []).includes(args?.filename)) throw new Error('file not found');
      if (cmd === 'read_image_as_base64' || cmd === 'read_icon_as_base64') return 'data:image/png;base64,' + Buffer.from(String(args?.filename ?? '')).toString('base64');
      return undefined;
    }`,
  '@tauri-apps/api/path': `
    export async function appDataDir() { return process.env.EMERALD_HARNESS_DIR; }`,
};

const stubPlugin = {
  name: 'tauri-stubs',
  setup(b) {
    const filter = new RegExp(
      `^(${Object.keys(STUBS).map((k) => k.replace(/[/@-]/g, '\\$&')).join('|')})$`
    );
    b.onResolve({ filter }, (args) => ({ path: args.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({
      contents: STUBS[args.path],
      loader: 'js',
    }));
  },
};

const root = process.cwd().replace(/\\/g, '/');
const entry = join(workDir, 'entry.ts');
writeFileSync(
  entry,
  `export { runMigrations, VAULT_OUTDATED, VAULT_TOO_NEW, sweepDanglingTaskLinks } from '${root}/src/lib/db';
   export { TABLES, TABLE_DDL, BASELINE_VERSION, FRESH_START_VERSION, checkIntegrity, reassignCategoryContent, collectUsedImageFilenames, collectUsedIconFilenames, replaceTagsInViews } from '${root}/src/lib/schema';
   export { readTagLinks, replaceTagId, tagStatements } from '${root}/src/lib/tagRefs';
   export { readTemplateTasks, templateTasksFrom, templateTaskStatements } from '${root}/src/lib/templateTasks';
   export { assertPayloadReferencesResolve, collectVaultContent, definitionRows, doMerge, doReplace, FULL_BACKUP_OPTIONS, allKinds, allTypesIncluded, applyTypeFilters, emptyVault, fillVault, insertBlockDefinitions, prepareRawDatabase, resolveImportedCategories, vaultContentOf, vaultManifestOf } from '${root}/src/lib/dbBackup';
   export { categoryRowsOf, contentToBlocks, manifestCategoryOf, parseManifest, parseVaultManifest, usedDefinitionIds, EMERALD_FORMAT_VERSION } from '${root}/src/lib/emerald/manifest';
   export { invalidateVaultCache } from '${root}/src/lib/vaultManager';
   export { useSettingsStore, mergeSettingsGroup } from '${root}/src/store/settingsStore';
   export { rebuildLinks, taskLinkStatements, linkSourcesOf } from '${root}/src/lib/linkDirectory';
   export { clearSavedBlocks, readContents, replaceOwnerBlocks, retagBlocks, recategorizeBlocks, rewriteBlocksOfType, dropBlockTagStatements, placeholders } from '${root}/src/lib/blockStore';
   export { recategorizeDefinitionRows } from '${root}/src/lib/blockDefinitionRows';
   export { withCopyValueUses } from '${root}/src/lib/blocks/definitions';
   export { BUILTIN_TEMPLATE_IDS } from '${root}/src/lib/blocks/templates';
   export { parseBlocks } from '${root}/src/lib/blocks/blockHtml';
   export { parseFields, fieldFallbackText } from '${root}/src/lib/blocks/fields';
   export { registerBlockType } from '${root}/src/lib/blocks/blockTypes';
   export { collectImageUses, filesStillNeeded, placesTouchedByDeleting } from '${root}/src/lib/imageUsage';
   export { imageDetailsOf, importImageDetails } from '${root}/src/lib/emerald/imageDetails';`
);

const bundlePath = join(workDir, 'bundle.mjs');
await build({
  entryPoints: [entry],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundlePath,
  plugins: [stubPlugin],
  logLevel: 'warning',
});

process.env.EMERALD_HARNESS_DIR = workDir;

// `dbBackup` pulls in `DOMParser` via the full-text extraction, which Node
// does not know. The harness never parses HTML — it checks schema and references —,
// so a placeholder is enough for the import to go through.
globalThis.DOMParser ??= class {
  parseFromString() {
    throw new Error('DOMParser is not supported in the schema harness');
  }
};

// Likewise `localStorage`: i18n reads the stored language from it. Empty is
// the right answer — the harness runs in English, and that is exactly what
// the category name checks further down expect.
globalThis.localStorage ??= {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};
const {
  runMigrations, VAULT_OUTDATED, VAULT_TOO_NEW, sweepDanglingTaskLinks,
  TABLES, BASELINE_VERSION, FRESH_START_VERSION, checkIntegrity, reassignCategoryContent, collectUsedImageFilenames,
  collectUsedIconFilenames, replaceTagsInViews, readTagLinks, replaceTagId, tagStatements,
  readTemplateTasks, templateTasksFrom, templateTaskStatements,
  assertPayloadReferencesResolve, collectVaultContent, definitionRows, doMerge, doReplace, insertBlockDefinitions,
  resolveImportedCategories, vaultContentOf, vaultManifestOf, FULL_BACKUP_OPTIONS, allKinds, allTypesIncluded, applyTypeFilters, emptyVault, fillVault, prepareRawDatabase,
  categoryRowsOf, contentToBlocks, manifestCategoryOf, parseManifest, parseVaultManifest, usedDefinitionIds, EMERALD_FORMAT_VERSION,
  rebuildLinks, taskLinkStatements, linkSourcesOf,
  invalidateVaultCache, useSettingsStore, mergeSettingsGroup, clearSavedBlocks, readContents, replaceOwnerBlocks, retagBlocks, recategorizeBlocks, recategorizeDefinitionRows, rewriteBlocksOfType, withCopyValueUses, fieldFallbackText, dropBlockTagStatements, placeholders, BUILTIN_TEMPLATE_IDS, parseBlocks, parseFields, registerBlockType, collectImageUses, filesStillNeeded, placesTouchedByDeleting,
  imageDetailsOf, importImageDetails,
} = await import(pathToFileURL(bundlePath).href);

const now = new Date().toISOString();

/** A view row's `sections` column: one section with this filter. */
const sectionsOf = (filter) => JSON.stringify([{ id: 's0', kind: 'entries', title: '', filter, sort: { by: 'updated', dir: 'desc' }, display: {} }]);
/** A view row's sections column: one tasks collection section with these chips. */
const collectionSectionsOf = (filter) => JSON.stringify([{ id: 's0', kind: 'collection', title: '', collection: 'tasks', view: 'list', openOnly: true, filter }]);
/** The first section's filter of a `sections` column. */
const filterIn = (sections) => JSON.parse(sections ?? '[]')[0]?.filter ?? null;
/** The first section's filter of the live view with this line symbol — the seeded views have random IDs. */
async function seededFilter(db, icon) {
  const [row] = await db.select('SELECT sections FROM views WHERE icon = $1 AND deleted_at IS NULL', [icon]);
  return filterIn(row?.sections);
}

/** A row of entries or templates, with its block stack as block rows — what the stores write. */
async function insertWithStack(db, table, row, content) {
  const columns = Object.keys(row);
  await db.execute(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
    columns.map((c) => row[c]),
  );
  const plan = replaceOwnerBlocks({ kind: table === 'entries' ? 'entry' : 'template', id: row.id }, content, row.updated_at ?? now, { hasRows: false });
  for (const [query, values] of plan.statements) await db.execute(query, values ?? []);
  plan.commit();
}

/** An owner's block stack as the rows give it. */
async function stackOf(db, kind, id) {
  return (await readContents(db, kind, [id])).get(id) ?? '';
}

/* ------------------------------------------------------------------ *
 * Read out the schema
 * ------------------------------------------------------------------ */

/** Whitespace and quoting are no difference between two schemas. */
function normalizeSql(sql) {
  return (sql ?? '')
    .replace(/"([A-Za-z_][A-Za-z0-9_]*)"/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/ ?([,()]) ?/g, '$1')
    .trim();
}

async function readSchema(db) {
  const out = {};
  for (const table of TABLES) {
    const [master] = await db.select(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
      [table]
    );
    out[table] = {
      sql: normalizeSql(master?.sql),
      columns: (await db.select(`PRAGMA table_info(${table})`)).map((c) => ({
        name: c.name,
        type: c.type,
        notnull: c.notnull,
        dflt: c.dflt_value,
        pk: c.pk,
      })),
      foreignKeys: (await db.select(`PRAGMA foreign_key_list(${table})`))
        .map((f) => ({ table: f.table, from: f.from, to: f.to, onDelete: f.on_delete }))
        .sort((a, b) => `${a.from}`.localeCompare(`${b.from}`)),
    };
  }
  out._indexes = (
    await db.select(
      "SELECT name, tbl_name, sql FROM sqlite_master WHERE type='index' ORDER BY name"
    )
  ).filter((i) => TABLES.includes(i.tbl_name)).map((i) => ({ name: i.name, table: i.tbl_name, sql: normalizeSql(i.sql) }));
  return out;
}

/** A database of its own in a directory of its own. */
function freshDb(name) {
  const dir = join(workDir, name.replace(/\.db$/, ''));
  mkdirSync(dir, { recursive: true });
  process.env.EMERALD_HARNESS_DIR = dir;
  invalidateVaultCache();
  return new HarnessDb(join(dir, name));
}

/** A fresh vault, as `getDb()` makes it. */
async function freshVault(name) {
  const db = freshDb(name);
  await runMigrations(db);
  return db;
}

/** Whether `fn` throws an error whose message holds `code`. */
async function throwsCode(fn, code) {
  try {
    await fn();
    return false;
  } catch (err) {
    return String(err?.message ?? err).includes(code);
  }
}

/* ------------------------------------------------------------------ *
 * Execution
 * ------------------------------------------------------------------ */

const failures = [];
function check(label, ok, detail) {
  if (ok) console.log(`  ok    ${label}`);
  else {
    console.log(`  FAIL  ${label}`);
    if (detail) console.log(String(detail).split('\n').map((l) => `        ${l}`).join('\n'));
    failures.push(label);
  }
}

console.log('\n1. The fresh vault\n');

const baseline = await freshVault('baseline.db');
const schemaA = await readSchema(baseline);
{
  const tables = (await baseline.select("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"))
    .map((t) => t.name);
  check('exactly the tables of schema.ts', JSON.stringify(tables) === JSON.stringify([...TABLES].sort()), tables.join(', '));
  check('every table has the DDL of schema.ts', TABLES.every((t) => schemaA[t].sql.startsWith(`CREATE TABLE ${t}(`)));
  const stamps = await baseline.select('SELECT version, name FROM schema_version');
  check(`stamped once, at BASELINE_VERSION (${BASELINE_VERSION})`,
    stamps.length === 1 && stamps[0].version === BASELINE_VERSION && stamps[0].name === 'baseline', JSON.stringify(stamps));
  check('the fresh start is above every version of the old chain (v1–v66)', FRESH_START_VERSION > 66 && BASELINE_VERSION >= FRESH_START_VERSION);
  await runMigrations(baseline);
  check('opening it again changes nothing', JSON.stringify(await readSchema(baseline)) === JSON.stringify(schemaA)
    && (await baseline.select('SELECT COUNT(*) AS n FROM schema_version'))[0].n === 1);
  const violations = await baseline.select('PRAGMA foreign_key_check');
  check('foreign_key_check empty', violations.length === 0, JSON.stringify(violations));
}

console.log('\n2. Vaults from another version are refused and stay as they were\n');

{
  /** A vault file as an older version left it, closed, and its bytes. */
  const prepare = async (name, sql) => {
    const db = freshDb(name);
    db.raw.exec(sql);
    db.close();
    return join(workDir, name.replace(/\.db$/, ''), name);
  };
  const refuses = async (path, code) => {
    const before = readFileSync(path);
    const db = new HarnessDb(path);
    const refused = await throwsCode(() => runMigrations(db), code);
    db.close();
    return refused && Buffer.compare(before, readFileSync(path)) === 0;
  };
  const v66 = await prepare('old-v66.db', `
    CREATE TABLE schema_version (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
    INSERT INTO schema_version VALUES (66, 'drop_content_columns', '2026-10-01');
    CREATE TABLE entries (id TEXT PRIMARY KEY, title TEXT);
    INSERT INTO entries VALUES ('e1', 'Alt');`); // lang-ok
  check('a vault of the old chain (v66) is refused as outdated, byte for byte unchanged', await refuses(v66, VAULT_OUTDATED));
  const unversioned = await prepare('old-unversioned.db', 'CREATE TABLE journal_entries (id TEXT PRIMARY KEY);');
  check('tables without schema_version: outdated, unchanged', await refuses(unversioned, VAULT_OUTDATED));
  const emptyVersion = await prepare('old-empty-version.db', `
    CREATE TABLE schema_version (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
    CREATE TABLE journal_entries (id TEXT PRIMARY KEY);`);
  check('an empty version table next to old tables: outdated, unchanged', await refuses(emptyVersion, VAULT_OUTDATED));
  const withContent = await prepare('old-unstamped-content.db', `
    CREATE TABLE schema_version (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
    CREATE TABLE entries (id TEXT PRIMARY KEY);
    INSERT INTO entries VALUES ('e1');`);
  check('tables of today without a stamp but with entries: outdated, unchanged', await refuses(withContent, VAULT_OUTDATED));

  // A new vault whose creation was cut short before the stamp: created again on the next open.
  {
    const db = freshDb('unfinished.db');
    for (const table of ['schema_version', 'tags', 'templates', 'categories']) db.raw.exec(schemaA[table].sql.replace(/^CREATE TABLE (\w+)\(/, 'CREATE TABLE $1 ('));
    db.raw.exec("INSERT INTO categories (id, name) VALUES ('half', 'Half')");
    await runMigrations(db);
    check('a new vault cut short before its stamp is created again, complete',
      JSON.stringify(await readSchema(db)) === JSON.stringify(schemaA)
        && (await db.select("SELECT COUNT(*) AS n FROM categories WHERE id = 'half'"))[0].n === 0
        && (await db.select('SELECT version FROM schema_version'))[0]?.version === BASELINE_VERSION);
    db.close();
  }
  const newer = await prepare('newer.db', `
    CREATE TABLE schema_version (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
    INSERT INTO schema_version VALUES (${BASELINE_VERSION + 1}, 'future', '2030-01-01');`);
  check('a vault of a newer version is refused as too new, unchanged', await refuses(newer, VAULT_TOO_NEW));
  // The first fresh schema still told entries apart by a type; it was never released.
  const firstFresh = await prepare('first-fresh.db', `
    CREATE TABLE schema_version (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
    INSERT INTO schema_version VALUES (100, 'baseline', '2026-11-01');
    CREATE TABLE entries (id TEXT PRIMARY KEY, type TEXT NOT NULL);`);
  check('a vault of the first fresh schema (v100, entries with a type) is refused as outdated, unchanged', await refuses(firstFresh, VAULT_OUTDATED));
  // v101 kept tags as JSON and icons as data URLs in the rows; it was never released either.
  const jsonTags = await prepare('json-tags.db', `
    CREATE TABLE schema_version (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
    INSERT INTO schema_version VALUES (101, 'baseline', '2026-11-14');
    CREATE TABLE entries (id TEXT PRIMARY KEY, tags TEXT NOT NULL DEFAULT '[]');`);
  check('a vault of v101 (tags as JSON) is refused as outdated, unchanged', await refuses(jsonTags, VAULT_OUTDATED));
  // v102/v103 kept tasks without description, due date and tags; never released, refused as well.
  for (const version of [102, 103]) {
    const plainTasks = await prepare(`plain-tasks-v${version}.db`, `
      CREATE TABLE schema_version (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
      INSERT INTO schema_version VALUES (${version}, 'baseline', '2026-11-20');
      CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL);`);
    check(`a vault of v${version} (tasks without description, due date, tags) is refused as outdated, unchanged`, await refuses(plainTasks, VAULT_OUTDATED));
  }

  // v109/v110 gave tasks a priority, a due date and subtasks; never released, refused as well.
  for (const version of [109, 110]) {
    const nestedTasks = await prepare(`nested-tasks-v${version}.db`, `
      CREATE TABLE schema_version (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
      INSERT INTO schema_version VALUES (${version}, 'baseline', '2026-12-20');
      CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, parent_task_id TEXT, priority TEXT NOT NULL DEFAULT 'medium');`);
    check(`a vault of v${version} (tasks with a priority, a due date and subtasks) is refused as outdated, unchanged`, await refuses(nestedTasks, VAULT_OUTDATED));
  }

  // v111 gave a view a description; its step drops the column, the views stay.
  {
    const old = await freshVault('v111.db');
    await old.execute("ALTER TABLE views ADD COLUMN description TEXT NOT NULL DEFAULT ''");
    await old.execute("UPDATE views SET description = 'Old text'");
    await old.execute('UPDATE schema_version SET version = 111');
    const names = JSON.stringify(await old.select('SELECT id, name, sections FROM views ORDER BY id'));
    await runMigrations(old);
    const columns = async (vault) => JSON.stringify(await vault.select('PRAGMA table_info(views)'));
    check('a vault of v111 loses the description of its views, keeps the views and equals a fresh one',
      await columns(old) === await columns(baseline) && JSON.stringify(await old.select('SELECT id, name, sections FROM views ORDER BY id')) === names
        && (await old.select('SELECT MAX(version) AS v FROM schema_version'))[0].v === BASELINE_VERSION);
    old.close();
  }

  // v111 and v112 knew no `incoming` link; the step builds `task_links` anew, the links and their directory rows stay.
  for (const version of [111, 112]) {
    const old = await freshVault(`links-v${version}.db`);
    if (version === 111) await old.execute("ALTER TABLE views ADD COLUMN description TEXT NOT NULL DEFAULT ''");
    await old.execute(`INSERT INTO entries (id,title,created_at,updated_at) VALUES ('e1','E',$1,$1)`, [now]);
    await old.execute(`INSERT INTO tasks (id,title,created_at,updated_at) VALUES ('t1','T',$1,$1), ('t2','T2',$1,$1)`, [now]);
    old.raw.exec(`DROP TABLE task_links;
      CREATE TABLE task_links (id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, target_id TEXT NOT NULL,
        target_type TEXT NOT NULL CHECK (target_type IN ('entry', 'task')), UNIQUE (task_id, target_id, target_type));
      CREATE INDEX idx_task_links_task ON task_links(task_id);
      CREATE INDEX idx_task_links_target ON task_links(target_id);
      INSERT INTO task_links VALUES ('l1','t1','e1','entry'), ('l2','t2','t1','task');`);
    await old.execute(`INSERT INTO links (source_kind, source_id, target_kind, target_id, via, task_link_id)
      SELECT 'task', task_id, target_type, target_id, 'manual', id FROM task_links`);
    await old.execute('UPDATE schema_version SET version = $1', [version]);
    const directory = async () => JSON.stringify(await old.select('SELECT source_kind, source_id, target_kind, target_id, via, task_link_id FROM links ORDER BY task_link_id'));
    const before = await directory();
    await runMigrations(old);
    check(`a vault of v${version} keeps its task links, as the task's own, and their directory rows`,
      JSON.stringify(await old.select('SELECT id, incoming FROM task_links ORDER BY id')) === '[{"id":"l1","incoming":0},{"id":"l2","incoming":0}]'
        && JSON.parse(before).length === 2 && await directory() === before, await directory());
    check(`a vault of v${version} ends with the schema of a fresh one`, JSON.stringify(await readSchema(old)) === JSON.stringify(schemaA));
    check(`a vault of v${version}: foreign_key_check empty`, (await old.select('PRAGMA foreign_key_check')).length === 0);
    old.close();
  }

  // The mechanism for the steps to come: a vault at the baseline runs a
  // step above it once, stamps it, and keeps the schema otherwise.
  const db = await freshVault('future-step.db');
  let ran = 0;
  const step = { version: BASELINE_VERSION + 1, name: 'harness_step', up: async () => { ran++; return [['CREATE TABLE harness_step (id TEXT)']]; } };
  await runMigrations(db, [step], step.version);
  await runMigrations(db, [step], step.version);
  const stamped = (await db.select('SELECT version FROM schema_version ORDER BY version')).map((r) => r.version).join();
  check('a migration step above the fresh start runs once and is stamped',
    ran === 1 && stamped === `${BASELINE_VERSION},${step.version}`, `${ran} / ${stamped}`);
  // A step whose stamp cannot be written leaves nothing behind, so the next open can run it again.
  const cut = { version: step.version + 1, name: null, up: async () => [['CREATE TABLE harness_cut (id TEXT)']] };
  const failed = await runMigrations(db, [cut], cut.version).then(() => false, () => true);
  await runMigrations(db, [{ ...cut, name: 'harness_cut' }], cut.version);
  check('a step cut short before its stamp leaves nothing behind and runs again',
    failed && (await db.select('SELECT MAX(version) AS v FROM schema_version'))[0].v === cut.version);
  check('the runner refuses steps that do not end at the baseline',
    await throwsCode(() => runMigrations(db, [step]), 'BASELINE_VERSION'));
  db.close();
}

console.log('\n3. checkIntegrity finds what foreign keys do not cover\n');

{
  // The polymorphic tables and the JSON arrays cannot be secured by a
  // constraint. checkIntegrity is the replacement — this test makes
  // sure that it actually triggers and does not merely return empty.
  const db = freshDb('integrity.db');
  await runMigrations(db);
  await db.execute(
    `INSERT INTO entries (id,title,created_at,updated_at)
     VALUES ('e1','Artikel',$1,$1)`,
    [now]
  );
  await db.execute(`INSERT INTO tasks (id,title,created_at,updated_at) VALUES ('t1','Aufgabe',$1,$1)`, [now]);
  await db.execute(
    `INSERT INTO task_links (id,task_id,target_id,target_type)
     VALUES ('tl1','t1','fehlt','entry'), ('tl2','t1','e1','task'), ('tl3','t1','e1','entry')`
  );

  const found = await checkIntegrity(db);
  const hit = (id, type) => found.some((o) => o.table === 'task_links' && o.id === id && o.missingTarget === type);

  check('orphan in task_links detected', hit('fehlt', 'entry'));
  check('a link with the wrong kind counts as an orphan', hit('e1', 'task'));
  check('the correct link to the same entry does not', !hit('e1', 'entry'), JSON.stringify(found));
  let badKind = false;
  try {
    await db.execute("INSERT INTO task_links (id,task_id,target_id,target_type) VALUES ('tl4','t1','e1','note')");
  } catch {
    badKind = true;
  }
  check('a link target kind other than entry/task is refused by the CHECK', badKind);
  let badTurn = false;
  try {
    await db.execute("INSERT INTO task_links (id,task_id,target_id,target_type,incoming) VALUES ('tl5','t1','t1','task',1)");
  } catch {
    badTurn = true;
  }
  check('only an entry links to a task by an incoming row (CHECK)', badTurn);
  await sweepDanglingTaskLinks(db);
  const kept = (await db.select('SELECT id FROM task_links ORDER BY id')).map((r) => r.id);
  check('the sweep removes the same links that checkIntegrity reports', JSON.stringify(kept) === '["tl3"]', JSON.stringify(kept));
  check(
    'PRAGMA foreign_key_check sees none of this',
    (await db.select('PRAGMA foreign_key_check')).length === 0
  );
  // A view filtering by a tag that is gone points nowhere.
  await db.execute("INSERT INTO tags (id,name) VALUES ('tg1','Da')");
  await db.execute(
    `INSERT INTO views (id,name,sections,created_at,updated_at) VALUES ('dt','T',$1,$2,$2)`,
    [sectionsOf({ tags: ['tg1', 'weg'] }), now],
  );
  check('checkIntegrity reports a view filtering by a missing tag',
    (await checkIntegrity(db)).some((o) => o.table === 'views' && o.missingTarget === 'tags.weg'));
  await replaceTagsInViews(db, ['weg']);
  check('replaceTagsInViews drops a tag that is gone from the filters',
    filterIn((await db.select("SELECT sections FROM views WHERE id='dt'"))[0].sections).tags.join() === 'tg1');
  // A collection section names tags as chips (`tag:<id>`) beside chips without an ID.
  await db.execute("INSERT INTO tags (id,name) VALUES ('tg2','Neu')");
  await db.execute(
    `INSERT INTO views (id,name,sections,created_at,updated_at) VALUES ('dc','C',$1,$2,$2)`,
    [collectionSectionsOf(['other:chip', 'tag:tg1', 'tag:weg']), now],
  );
  check('checkIntegrity reports a collection section naming a missing tag',
    (await checkIntegrity(db)).some((o) => o.id === 'dc' && o.missingTarget === 'tags.weg'));
  await replaceTagsInViews(db, ['weg']);
  await replaceTagsInViews(db, ['tg1'], 'tg2');
  const chips = filterIn((await db.select("SELECT sections FROM views WHERE id='dc'"))[0].sections);
  check("replaceTagsInViews drops a gone tag's chip and moves a merged one, the other chips kept",
    JSON.stringify(chips) === '["other:chip","tag:tg2"]', JSON.stringify(chips));
  db.close();
}

console.log('\n3b. Tags are links with foreign keys\n');

{
  const db = await freshVault('tag-links.db');
  await db.execute("INSERT INTO tags (id,name) VALUES ('ta','A'), ('tb','B'), ('tc','C')");
  await db.execute("INSERT INTO entries (id,title,created_at,updated_at) VALUES ('e1','Eins',$1,$1), ('e2','Zwei',$1,$1)", [now]); // lang-ok
  await db.execute("INSERT INTO images (id,file,created_at,updated_at) VALUES ('im','" + 'a'.repeat(64) + ".png',$1,$1)", [now]);
  await db.batch([
    ...tagStatements('entry', 'e1', ['tc', 'ta', 'missing']),
    ...tagStatements('entry', 'e2', ['ta', 'tb']),
    ...tagStatements('image', 'im', ['tb']),
    ...tagStatements('template', 'core-sigil', ['ta']),
  ]);
  await db.execute("INSERT INTO tasks (id,title,created_at,updated_at) VALUES ('k1','Task',$1,$1), ('k2','Task 2',$1,$1)", [now]);
  await db.batch([...tagStatements('task', 'k1', ['tb', 'ta', 'missing']), ...tagStatements('task', 'k2', ['tc'])]);
  const tags = async (owner, id) => ((await readTagLinks(db, owner, [id])).get(id) ?? []).join();
  check('the tags keep the order they were given in; an unknown ID is skipped', (await tags('entry', 'e1')) === 'tc,ta', await tags('entry', 'e1'));
  check('a task keeps its tags in their order too; an unknown ID is skipped', (await tags('task', 'k1')) === 'tb,ta', await tags('task', 'k1'));
  let refusedLink = false;
  try { await db.execute("INSERT INTO entry_tags (entry_id, tag_id) VALUES ('e1','nope')"); } catch { refusedLink = true; }
  check('a link to a tag that does not exist is refused (foreign key)', refusedLink);
  await replaceTagId(db, 'ta', 'tb');
  check('merging tags: the links move over, an owner carrying both keeps one',
    (await tags('entry', 'e1')) === 'tc,tb' && (await tags('entry', 'e2')) === 'tb' && (await tags('template', 'core-sigil')) === 'tb'
      && (await tags('task', 'k1')) === 'tb',
    [await tags('entry', 'e1'), await tags('entry', 'e2')]);
  await db.execute("DELETE FROM tags WHERE id='tb'");
  check('deleting a tag for good takes its links with it (CASCADE)',
    (await tags('entry', 'e1')) === 'tc' && (await tags('entry', 'e2')) === '' && (await tags('image', 'im')) === ''
      && (await tags('task', 'k1')) === '');
  await db.execute("DELETE FROM tasks WHERE id='k2'");
  check('deleting a task for good takes its tag links with it (CASCADE)',
    (await db.select("SELECT COUNT(*) AS n FROM task_tags WHERE task_id='k2'"))[0].n === 0);
  await db.execute("DELETE FROM entries WHERE id='e1'");
  check('deleting an entry for good takes its links with it (CASCADE)',
    (await db.select("SELECT COUNT(*) AS n FROM entry_tags WHERE entry_id='e1'"))[0].n === 0);
  check('tag links: no orphans, foreign keys hold', (await checkIntegrity(db)).length === 0 && (await db.select('PRAGMA foreign_key_check')).length === 0);
  db.close();
}

console.log('\n4. Deleting a category loses no entries\n');

{
  const db = baseline;
  await db.execute(
    `INSERT INTO categories (id,name,emoji,sort_order,is_builtin)
     VALUES ('temporaer','Temporär','🧪',99,0)` // lang-ok
  );
  await db.execute(
    `INSERT INTO entries (id,title,category_id,created_at,updated_at)
     VALUES ('a1','Wichtiger Artikel','temporaer',$1,$1)`,
    [now]
  );
  // The same category also holds content of the other modules.
  await db.execute(
    `INSERT INTO tasks (id,title,category_id,created_at,updated_at)
     VALUES ('a1t','Aufgabe','temporaer',$1,$1)`,
    [now]
  );

  // Without reassigning, ON DELETE RESTRICT has to refuse the deletion — otherwise
  // a category_id without a counterpart would arise again.
  let blocked = false;
  try {
    await db.execute("DELETE FROM categories WHERE id='temporaer'");
  } catch {
    blocked = true;
  }
  check('RESTRICT refuses to delete a category in use', blocked);

  const moved = await reassignCategoryContent(db, 'temporaer');
  check('reassignCategoryContent reassigned article and task', moved === 2);

  await db.execute("DELETE FROM categories WHERE id='temporaer'");

  const [article] = await db.select("SELECT title, category_id FROM entries WHERE id='a1'");
  check('article still exists after the category deletion', article !== undefined);
  // There is no catch-all: the content becomes categoryless.
  check('article is now without a category', article?.category_id === null);
  check('article content unchanged', article?.title === 'Wichtiger Artikel');
}

console.log('\n5. Backup with entries without a category\n');

{
  // The pre-check of the backup import must not read `category_id = NULL` as
  // an unresolvable reference: every new entry starts that way.
  const db = freshDb('nullcat.db');
  await runMigrations(db);

  const payload = {
    categories: [{ id: 'sigils', name: 'Sigils' }],
    entries: [{ id: 'a', title: 'Ohne', category_id: null }, { id: 'o', title: 'Ohne', category_id: null }], // lang-ok
    tasks: [{ id: 't', title: 'Ohne', category_id: null }], // lang-ok
  };

  let accepted = true;
  let message = '';
  try {
    await assertPayloadReferencesResolve(db, payload);
  } catch (err) {
    accepted = false;
    message = String(err?.message ?? err);
  }
  check('entries without a category do not block the import', accepted, message);

  // An empty *string* remains a hit into nothing and must keep being noticed.
  let rejected = false;
  try {
    await assertPayloadReferencesResolve(db, { entries: [{ id: 'b', category_id: '' }] });
  } catch {
    rejected = true;
  }
  check('an empty category ID still counts as a broken reference', rejected);

  // And a real reference into nothing likewise.
  let unknownRejected = false;
  try {
    await assertPayloadReferencesResolve(db, { tasks: [{ id: 'c', category_id: 'gibtsnicht' }] });
  } catch {
    unknownRejected = true;
  }
  check('an unknown category ID still counts as a broken reference', unknownRejected);
  db.close();
}

console.log('\n7. Seeds: built-in categories, starter set, built-in templates and the four views\n');

{
  const cats = await baseline.select('SELECT id, name, is_builtin, sort_order FROM categories ORDER BY sort_order');
  check(
    'three builtins, "journal", "sigils" and "altars", and no "other"',
    cats.filter((c) => c.is_builtin === 1).map((c) => c.id).join() === 'journal,sigils,altars' &&
      cats[0].id === 'journal' && !cats.some((c) => c.id === 'other'),
    JSON.stringify(cats)
  );
  check(
    'exactly the eight start categories, the starter set as normal categories, translated (harness: en)',
    cats.map((c) => c.id).join() === 'journal,dreams,sigils,altars,ritual,bindrunes,deities,crystals'
      && JSON.stringify(cats.filter((c) => c.is_builtin === 0).map((c) => c.name)) === JSON.stringify(['Dream Journal', 'Ritual', 'Bindrunes', 'Deities', 'Crystals']),
    JSON.stringify(cats)
  );
  check(
    'the dream journal comes right after the journal, ahead of sigils and altars',
    cats.slice(0, 4).map((c) => c.id).join() === 'journal,dreams,sigils,altars',
    JSON.stringify(cats)
  );
  const [t] = await baseline.select("SELECT * FROM templates WHERE id='core-sigil'");
  const content = await stackOf(baseline, 'template', 'core-sigil');
  const starts = Object.fromEntries((await baseline.select('SELECT id, template_id FROM categories')).map((c) => [c.id, c.template_id]));
  check(
    'exactly one sigil template, the start template of "sigils"',
    !!t && starts.sigils === 'core-sigil',
    JSON.stringify(starts)
  );
  check(
    'with a sigil block, then a text for notes (harness: English name)',
    t?.name === 'Sigil' && [...content.matchAll(/data-block="([^"]+)"/g)].map((m) => m[1]).join() === 'core.sigil,core.text',
    content
  );
  check('the altar template, the start template of "altars"',
    starts.altars === 'core-altar', JSON.stringify(starts));
  check('every start category starts with its own built-in template',
    Object.keys(starts).length === 8 && Object.entries({
      journal: 'core-journal', dreams: 'core-dreams', sigils: 'core-sigil', altars: 'core-altar',
      ritual: 'core-ritual', bindrunes: 'core-bindrunes', deities: 'core-deities', crystals: 'core-crystals',
    }).every(([id, tpl]) => starts[id] === tpl), JSON.stringify(starts));
  check('the built-in templates are exactly BUILTIN_TEMPLATE_IDS',
    (await baseline.select('SELECT id FROM templates ORDER BY id')).map((r) => r.id).join() === [...BUILTIN_TEMPLATE_IDS].sort().join());
  // What each built-in template starts with: its blocks in order, and the named fields of its field block (harness: English).
  const builtinStacks = {
    'core-journal': ['Journal', 'core.moon,core.text', []],
    'core-dreams': ['Dream Journal', 'core.moon,core.fields', [['text', 'Dream'], ['shorttext', 'Feeling/Mood'], ['text', 'Interpretation']]],
    'core-ritual': ['Ritual', 'core.moon,core.fields', [['shorttext', 'Intention'], ['checklist', 'Materials'], ['text', 'Procedure'], ['text', 'Outcome']]],
    'core-bindrunes': ['Bindrune', 'core.bindrune,core.text', []],
    'core-deities': ['Deity', 'core.fields,core.text', [['image', 'Image'], ['shorttext', 'Pantheon/Tradition'], ['shorttext', 'Domains'], ['shorttext', 'Symbols and offerings']]],
    'core-crystals': ['Crystal', 'core.fields,core.text', [['image', 'Image'], ['shorttext', 'Colour'], ['shorttext', 'Effect'], ['shorttext', 'Element/Chakra']]],
  };
  for (const [id, [name, types, fields]] of Object.entries(builtinStacks)) {
    const [row] = await baseline.select('SELECT name FROM templates WHERE id=$1', [id]);
    const blocks = parseBlocks(await stackOf(baseline, 'template', id));
    const named = blocks.filter((b) => b.type === 'core.fields').flatMap((b) => parseFields(b).elements.map((e) => [e.kind, e.label]));
    check(`${id}: ${types} (harness: English names)`,
      row?.name === name && blocks.map((b) => b.type).join() === types && JSON.stringify(named) === JSON.stringify(fields),
      JSON.stringify({ name: row?.name, types: blocks.map((b) => b.type), named }));
  }
  const savedViews = await baseline.select('SELECT id, name, icon, is_start, in_rail, position, sections FROM views ORDER BY position');
  const filterOf = (icon) => filterIn(savedViews.find((d) => d.icon === icon)?.sections);
  check('four views, "All entries" first, named in the app language, with UUIDs and line symbols, all in the rail',
    savedViews.map((d) => d.name).join() === 'All entries,Journal,Practice,Knowledge'
      && savedViews.map((d) => d.icon).join() === 'symbol:layout-list,symbol:book-open,symbol:wand-sparkles,symbol:library'
      && savedViews.every((d) => /^[0-9a-f-]{36}$/.test(d.id) && d.in_rail === 1), JSON.stringify(savedViews));
  check('exactly one start view: "All entries"',
    savedViews.filter((d) => d.is_start === 1).map((d) => d.name).join() === 'All entries', JSON.stringify(savedViews));
  check('"All entries" has no filter; journal, practice and knowledge filter by their starter categories',
    JSON.stringify(filterOf('symbol:layout-list')) === '{}'
      && JSON.stringify(filterOf('symbol:book-open')) === JSON.stringify({ categories: ['journal', 'dreams'] })
      && JSON.stringify(filterOf('symbol:wand-sparkles')) === JSON.stringify({ categories: ['sigils', 'altars', 'ritual', 'bindrunes'] })
      && JSON.stringify(filterOf('symbol:library')) === JSON.stringify({ categories: ['deities', 'crystals'] }),
    JSON.stringify(savedViews));
  let secondStart = false;
  try {
    await baseline.execute("UPDATE views SET is_start = 1 WHERE icon = 'symbol:library'");
  } catch {
    secondStart = true;
  }
  check('a second start view is refused (unique index)', secondStart);
  check('every category of a view exists', (await checkIntegrity(baseline)).filter((o) => o.table === 'views').length === 0);
}

console.log('\n8. Templates and the lexicon\n');

{
  // View filters: detect orphans, clean them up when a category is permanently deleted.
  const db = await freshVault('templates.db');
  await db.execute(
    `INSERT INTO categories (id,name,emoji,sort_order,is_builtin) VALUES ('weg','Weg','x',99,0)`
  );
  await db.execute(
    `INSERT INTO views (id,name,sections,created_at,updated_at) VALUES ('d1','Eigen',$1,$2,$2)`, // lang-ok
    [sectionsOf({ categories: ['weg', 'crystals', 'fehlt'] }), now],
  );
  await insertWithStack(db, 'templates', { id: 't1', name: 'Vorlage', created_at: now, updated_at: now }, `<p><img src="${'d'.repeat(64)}.png"></p>`);
  const orphans = await checkIntegrity(db);
  check(
    'checkIntegrity reports a view filtering by a missing category',
    orphans.length === 1 && orphans[0].table === 'views' && orphans[0].missingTarget === 'categories.fehlt',
    JSON.stringify(orphans)
  );
  await reassignCategoryContent(db, 'weg');
  const [d1] = await db.select("SELECT sections FROM views WHERE id='d1'");
  check(
    'reassignCategoryContent removes the category from the views\' filters',
    !d1.sections.includes('"weg"') && d1.sections.includes('"crystals"'),
    d1.sections
  );
  // A category's start template: deleting the template for good leaves the category without one.
  await db.execute("UPDATE categories SET template_id='t1' WHERE id='crystals'");
  await db.execute("DELETE FROM templates WHERE id='t1'");
  check('deleting a start template for good clears it on its category (ON DELETE SET NULL)',
    (await db.select("SELECT template_id FROM categories WHERE id='crystals'"))[0].template_id === null);
  await insertWithStack(db, 'templates', { id: 't1', name: 'Vorlage', created_at: now, updated_at: now }, `<p><img src="${'d'.repeat(64)}.png"></p>`);
  check(
    'collectUsedImageFilenames knows images in the block stack of a template',
    (await collectUsedImageFilenames(db)).has(`${'d'.repeat(64)}.png`)
  );
  await db.execute(
    `INSERT INTO images (id, file, created_at, updated_at) VALUES ('im1',$1,$2,$2)`,
    [`${'e'.repeat(64)}.webp`, new Date().toISOString()],
  );
  check(
    'collectUsedImageFilenames keeps a picture of "Images", used anywhere or not',
    (await collectUsedImageFilenames(db)).has(`${'e'.repeat(64)}.webp`)
  );

  // Merging: the views name the surviving category, once.
  await db.execute(`INSERT INTO categories (id,name,emoji,sort_order,is_builtin) VALUES ('alt','Alt','x',100,0), ('neu','Neu','x',101,0)`);
  await db.execute(
    `INSERT INTO views (id,name,sections,created_at,updated_at) VALUES ('d2','A',$1,$3,$3), ('d3','B',$2,$3,$3)`,
    [sectionsOf({ categories: ['alt'] }), sectionsOf({ categories: ['alt', 'neu'] }), now],
  );
  await reassignCategoryContent(db, 'alt', 'neu');
  const merged = Object.fromEntries((await db.select("SELECT id, sections FROM views WHERE id IN ('d2','d3')"))
    .map((r) => [r.id, filterIn(r.sections).categories]));
  check('merging: a view of the old category shows the surviving one',
    JSON.stringify(merged.d2) === '["neu"]', JSON.stringify(merged));
  check('merging: a view with both categories names the survivor once',
    JSON.stringify(merged.d3) === '["neu"]', JSON.stringify(merged));
  check('merging: no orphans', (await checkIntegrity(db)).filter((o) => o.missingTarget !== 'categories.fehlt').length === 0);
  // A collection section's category chips follow too; "No category" is no ID and stays.
  await db.execute(`INSERT INTO categories (id,name,emoji,sort_order,is_builtin) VALUES ('alt2','Alt2','x',102,0)`);
  await db.execute(
    `INSERT INTO views (id,name,sections,created_at,updated_at) VALUES ('d4','C',$1,$2,$2)`,
    [collectionSectionsOf(['cat:alt2', 'cat:__uncategorized__', 'other:chip']), now],
  );
  await reassignCategoryContent(db, 'alt2', 'neu');
  const catChips = filterIn((await db.select("SELECT sections FROM views WHERE id='d4'"))[0].sections);
  check("merging: a collection section's category chip names the survivor",
    JSON.stringify(catChips) === '["cat:__uncategorized__","other:chip","cat:neu"]', JSON.stringify(catChips));
  db.close();
}
{
  const db = await freshVault('lexicon.db');
  await db.execute(
    `INSERT INTO languages (id,name,icon,alphabet,sort_order,created_at,updated_at)
     VALUES ('l1','Enochisch','L','[{"from":"th","to":"T"}]',0,?1,?1)`,
    [now]
  );
  for (const [id, term] of [['w1', 'MADRIAX'], ['w2', 'ZIRDO']]) {
    await db.execute(
      `INSERT INTO lexicon_entries (id,language_id,term,translation,pronunciation,note,sort_order,created_at,updated_at)
       VALUES (?1,'l1',?2,'x','','',0,?3,?3)`,
      [id, term, now]
    );
  }

  // The trash puts the language away, its vocabulary stays attached to it.
  await db.execute(`UPDATE languages SET deleted_at=?1 WHERE id='l1'`, [now]);
  check(
    'the vocabulary survives the trash of its language',
    (await db.select('SELECT COUNT(*) AS n FROM lexicon_entries'))[0].n === 2
  );

  // Permanent deletion takes it along — CLEANUP_TABLES,
  // emptyTrash and permanentlyDeleteLanguage rely on that, none of them cleans up itself.
  await db.execute(`DELETE FROM languages WHERE deleted_at IS NOT NULL`);
  check(
    'ON DELETE CASCADE removes the vocabulary along with the language',
    (await db.select('SELECT COUNT(*) AS n FROM lexicon_entries'))[0].n === 0
  );

  db.close();
}

console.log('\n9. Block rows\n');

{
  const db = await freshVault('blocks.db');
  const [seeded] = await db.select("SELECT COUNT(*) AS n FROM blocks WHERE template_id IN ('core-sigil', 'core-altar')");
  check('the seeded templates have their block rows', seeded.n >= 3, JSON.stringify(seeded));

  const linked = '44444444-4444-4444-4444-444444444444';
  const chip = `<span data-type="internalLink" class="internal-link" data-id="${linked}" data-target-kind="entry" data-label="Ziel">Ziel</span>`;
  await insertWithStack(db, 'entries', { id: 'p1', title: 'Plain', created_at: now, updated_at: now }, `<p>Text ${chip}</p>`);
  const [p1] = await db.select("SELECT type, text FROM blocks WHERE entry_id = 'p1'");
  check('a text entry is one text row with its plain text', p1?.type === 'core.text' && p1.text === 'Text Ziel', p1); // lang-ok
  const linkRows = await db.select('SELECT source_kind, source_id, target_kind, via FROM links WHERE target_id = $1', [linked]);
  check('its chip is a row of the link directory, from the entry, to an entry',
    linkRows.length === 1 && linkRows[0].source_kind === 'entry' && linkRows[0].source_id === 'p1'
      && linkRows[0].target_kind === 'entry' && linkRows[0].via === 'block', JSON.stringify(linkRows));
  check('a link is no row of block_refs', (await db.select('SELECT COUNT(*) AS n FROM block_refs WHERE target = $1', [linked]))[0].n === 0);

  // An entry deleted for good takes its blocks along (CASCADE), and their links.
  await db.execute("DELETE FROM entries WHERE id = 'p1'");
  check('deleting an entry deletes its blocks and links',
    (await db.select("SELECT COUNT(*) AS n FROM blocks WHERE entry_id = 'p1'"))[0].n === 0
      && (await db.select('SELECT COUNT(*) AS n FROM links WHERE target_id = $1', [linked]))[0].n === 0);

  // A row with both owners or none is refused.
  let refused = 0;
  for (const sql of [
    "INSERT INTO blocks (id, entry_id, template_id, position, type, updated_at) VALUES ('x', 'nope', 'core-sigil', 'V', 'core.text', 'now')",
    "INSERT INTO blocks (id, position, type, updated_at) VALUES ('x', 'V', 'core.text', 'now')",
  ]) {
    try { await db.execute(sql); } catch { refused++; }
  }
  check('blocks: exactly one owner (CHECK)', refused === 2);

  // Re-encrypting a vault renames pictures in every table by `rowid` (`rewrite_database` in `reencrypt.rs`).
  const withoutRowid = [];
  for (const table of TABLES) {
    try { await db.select(`SELECT rowid FROM ${table} LIMIT 0`); } catch { withoutRowid.push(table); }
  }
  check('every table has a rowid, which re-encrypting needs', withoutRowid.length === 0, withoutRowid.join(', '));

  // The lists read only the index at startup (`fetchEntries`).
  const plan = async (sql) => (await db.select(`EXPLAIN QUERY PLAN ${sql}`)).map((r) => r.detail).join(' | ');
  const list = await plan('SELECT id, title, category_id, entry_number, icon, created_at, updated_at, deleted_at FROM entries WHERE deleted_at IS NULL');
  check('the list query reads only the index, the icon included', list.includes('COVERING INDEX idx_entries_list'), list);
  const links = await plan('SELECT entry_id AS owner, tag_id AS tag FROM entry_tags ORDER BY rowid');
  check('the tags of the lists come in one scan of entry_tags', links.includes('entry_tags') && !links.includes('TEMP B-TREE'), links);
  const chunk = await plan('SELECT rowid AS rid, id FROM entries WHERE +deleted_at IS NULL AND rowid > 1 ORDER BY rowid LIMIT 1000');
  check('the content chunks run along the rowid, without sorting', !chunk.includes('TEMP B-TREE'), chunk);
  db.close();
}

console.log('\n10. Readers of the block rows: "Images", image cleanup\n');

{
  const db = await freshVault('readers.db');
  clearSavedBlocks();
  const name = (c) => `${c.repeat(64)}.png`;
  const [shown, render, layer, tplPic, trashed] = ['1', '2', '3', '4', '5'].map(name);
  const enc = (value) => JSON.stringify(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  // A sigil with a drawing part (#107): its render and layer are the drawing.
  const part = `<section data-block="core.sigil" data-block-id="sp" data-block-data="${enc({ drawing: { v: 1, layers: [{ id: 'L1', image: true }] } })}">`
    + `<div data-sigil-part="drawing"><img src="${render}" alt="" data-paint="render"><img src="${layer}" alt="" data-paint="L1"></div></section>`;
  const text = `<section data-block="core.text" data-block-id="tx"><p><img src="${shown}"></p></section>`;
  await insertWithStack(db, 'entries', { id: 'u1', title: 'Uses', created_at: now, updated_at: now }, part + text);
  await insertWithStack(db, 'entries', { id: 'u2', title: 'Gone', created_at: now, updated_at: now, deleted_at: now }, `<p><img src="${trashed}"></p>`);
  await insertWithStack(db, 'templates', { id: 'ut', name: 'Tpl', created_at: now, updated_at: now }, `<p><img src="${tplPic}"></p>`);

  const uses = await collectImageUses(db);
  const roles = (file) => (uses.get(file) ?? []).map((u) => `${u.kind}:${u.id}:${u.role}`).join(' ');
  check('Images: a picture in a text is shown by its entry', roles(shown) === 'entry:u1:content', roles(shown));
  check('Images (#107): a drawing part\'s render and layer are the drawing, not pictures of their own',
    roles(render) === 'entry:u1:render' && roles(layer) === 'entry:u1:layer', [roles(render), roles(layer)]);
  check('Images: a template shows its picture; the trash shows nothing', roles(tplPic) === 'template:ut:content' && !uses.has(trashed),
    [roles(tplPic), roles(trashed)]);
  const used = await collectUsedImageFilenames(db);
  check('image cleanup: every picture a block names is in use, the trash included',
    [shown, render, layer, tplPic, trashed].every((f) => used.has(f)), [...used]);
  check('image cleanup: a picture nobody names is not', !used.has(name('6')));
  // A canvas whose JSON cannot be read still names its pictures in its markup: the cleanup keeps them.
  await insertWithStack(db, 'entries', { id: 'u3', title: 'Broken', created_at: now, updated_at: now },
    `<section data-block="core.canvas" data-block-id="cv" data-block-data="{nope"><img src="${name('7')}" data-canvas="image"></section>`);
  check('image cleanup: a block it cannot read keeps the pictures its row names', (await collectUsedImageFilenames(db)).has(name('7')));

  // Icons: the columns, and the copies of a custom block, which all name the same file.
  const icon = (c) => `${c.repeat(64)}.png`;
  await db.execute("UPDATE entries SET icon=$1 WHERE id='u1'", [icon('a')]);
  await db.execute("UPDATE templates SET icon=$1 WHERE id='ut'", [icon('b')]);
  await db.execute(`INSERT INTO languages (id,name,icon,created_at,updated_at) VALUES ('lg','L',$1,$2,$3)`, [icon('c'), now, now]);
  const copy = (id) => `<section data-block="core.fields" data-block-id="${id}" data-block-config="${enc({ elements: [{ id: 'n', kind: 'number', label: 'N' }], name: 'Block', icon: icon('d') })}"><dl></dl></section>`;
  await insertWithStack(db, 'entries', { id: 'u4', title: 'Copy 1', created_at: now, updated_at: now }, copy('k1'));
  await insertWithStack(db, 'entries', { id: 'u5', title: 'Copy 2', created_at: now, updated_at: now, deleted_at: now }, copy('k2'));
  const iconRefs = await db.select("SELECT DISTINCT target FROM block_refs WHERE target_kind='icon' AND role='icon'");
  check('a block copy names its icon in block_refs, both copies the same file',
    iconRefs.length === 1 && iconRefs[0].target === icon('d'), iconRefs);
  const usedIcons = await collectUsedIconFilenames(db);
  check('icon cleanup: the icons of entries, templates, languages and block copies are in use, the trash included',
    ['a', 'b', 'c', 'd'].every((c) => usedIcons.has(icon(c))), [...usedIcons]);
  check('icon cleanup: an icon nobody names is not', !usedIcons.has(icon('e')));
  check('Images: an icon is no use of a picture', ![...uses.keys()].includes(icon('a')) && !(await collectImageUses(db)).has(icon('d')));
  check('entries have no cover image', !(await db.select('PRAGMA table_info(entries)')).some((c) => c.name === 'cover_image'));

  // A picture deleted for good: a text, an image field or a task's description shows "Image no longer available"
  // and does not hold its file; a drawing, a canvas and a block it cannot read do.
  await db.execute(
    `INSERT INTO tasks (id, title, description, created_at, updated_at) VALUES ('tk', 'Task', $1, $2, $2)`,
    [`<p><img src="${name('9')}"></p>`, now],
  );
  const canvasPic = name('c');
  const canvasData = enc({ width: 100, height: 100, elements: [{ id: 'i1', type: 'image', x: 0, y: 0, width: 10, height: 10, ref: canvasPic, props: {} }], background: null });
  await insertWithStack(db, 'entries', { id: 'u6', title: 'Canvas', created_at: now, updated_at: now },
    `<section data-block="core.canvas" data-block-id="cv2" data-block-data="${canvasData}"><img src="${canvasPic}" alt="" data-canvas="image"></section>`);
  const needed = await filesStillNeeded(db, [shown, tplPic, name('9'), render, layer, name('7'), canvasPic, trashed]);
  check("purged pictures: a text, a template's text and a task's description do not keep the file",
    ![shown, tplPic, name('9')].some((f) => needed.has(f)), [...needed]);
  check('purged pictures: a drawing, a canvas and a block it cannot read keep it',
    [render, layer, canvasPic, name('7')].every((f) => needed.has(f)), [...needed]);
  check('purged pictures: a text in the trash does not keep it either', !needed.has(trashed));
  check('Images: the description of a task is a use that shows "Image no longer available"',
    ((await collectImageUses(db)).get(name('9')) ?? []).map((u) => `${u.kind}:${u.id}:${u.role}`).join() === 'task:tk:content');
  // What deleting asks about: the places that will show "Image no longer available".
  const touched = async (file) => (await placesTouchedByDeleting(db, file)).map((u) => `${u.kind}:${u.id}`).sort().join(' ');
  const shownHints = await touched(shown);
  check('deleting: a picture in a text leaves the hint in its entry', shownHints === 'entry:u1', shownHints);
  const canvasHints = await touched(canvasPic);
  check('deleting: a canvas keeps its picture, so it shows no hint', canvasHints === '', canvasHints);
  const renderHints = await touched(render);
  check('deleting: a drawing keeps its render and layers', renderHints === '', renderHints);
  const taskHints = await touched(name('9'));
  check('deleting: a task’s description shows the hint', taskHints === 'task:tk', taskHints);

  check('readers: schema identical to the fresh vault', JSON.stringify(await readSchema(db)) === JSON.stringify(schemaA));
  db.close();
}

console.log('\n11. .vault.emerald: the round trip of a vault content, other versions refused\n');

{
  const { createHash } = await import('node:crypto');
  // Every picture the import stores gets a name of its own here, as Rust gives it.
  const savedName = (name) => `${createHash('sha256').update(name).digest('hex')}.png`;
  const FULL = {
    categoryIds: null, includeUncategorized: true, ...allKinds(),
    dateFrom: '', dateTo: '', includeDeleted: true,
  };
  const ownColumn = { entry: 'entry_id', template: 'template_id' };
  const blockRows = async (db, kind, id) => (await db.select(
    `SELECT id, position, type, version, hidden, title, config, data, attrs, html, updated_at FROM blocks WHERE ${ownColumn[kind]} = $1 ORDER BY position`, [id],
  )).map((r) => ({ ...r }));
  const refRows = async (db, kind, id) => (await db.select(
    `SELECT b.id AS block, r.target_kind, r.target, r.role FROM block_refs r JOIN blocks b ON b.row_id = r.block_row
      WHERE b.${ownColumn[kind]} = $1 ORDER BY b.id, r.target_kind, r.target, r.role`, [id],
  )).map((r) => ({ ...r }));
  /**
   * What writing and opening a `.vault.emerald` does: the manifest through
   * JSON and read back as on opening; the archive's pictures and icons stored
   * under names of this vault (`store_emerald_files`).
   */
  const asFile = (collected) => ({
    content: vaultContentOf(JSON.stringify(vaultManifestOf(collected.content))),
    files: {
      images: new Map(collected.images.map((name) => [name, savedName(name)])),
      icons: new Map(collected.icons.map((name) => [name, savedName(name)])),
    },
  });
  const renamed = (value, names) => {
    let out = JSON.stringify(value);
    for (const [from, to] of names) out = out.split(from).join(to);
    return JSON.parse(out);
  };

  const W = '7b000000-0000-4000-8000-000000000001';
  const J = '7b000000-0000-4000-8000-000000000002';
  const TPL = '7b000000-0000-4000-8000-000000000003';
  const TASK = '7b000000-0000-4000-8000-000000000004';
  const pic = (c) => `${c.repeat(64)}.png`;
  const attr = (value) => JSON.stringify(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const chipTo = (id) => `<span data-type="internalLink" class="internal-link" data-id="${id}" data-target-kind="entry" data-label="Ziel">Ziel</span>`; // lang-ok
  const scene = {
    width: 1600, height: 1000, elements: [], guides: [], guidesLocked: false,
    background: { fill: null, image: { src: pic('4') }, tint: null },
  };
  const fieldsConfig = {
    elements: [
      { id: 'ln', kind: 'link', label: 'L', defaultValue: { id: W, targetKind: 'entry', label: 'Ziel' } }, // lang-ok
      { id: 'im', kind: 'image', label: 'I', defaultValue: pic('5') },
    ],
  };
  const journalStack =
    `<section data-block="core.text" data-block-id="t1"><p>Link ${chipTo(W)}</p><img src="${pic('1')}"></section>`
    + `<section data-block="core.paint" data-block-id="p1" data-block-data="${attr({ v: 1, layers: [{ id: 'L1', image: true, strokes: [] }] })}">`
    + `<img src="${pic('2')}" alt="" data-paint="render"><img src="${pic('3')}" alt="" data-paint="L1"></section>`
    + `<section data-block="core.canvas" data-block-id="c1" data-block-data="${attr(scene)}"><img src="${pic('4')}" alt="" data-canvas="background"></section>`
    + `<section data-block="core.fields" data-block-id="f1" data-block-config="${attr(fieldsConfig)}"></section>`;

  const src = await freshVault('backup-src.db');
  const ico = (c) => `${c.repeat(64)}.webp`;
  const iconCopy = `<section data-block="core.fields" data-block-id="ic" data-block-config="${attr({ elements: [{ id: 'n', kind: 'number', label: 'N' }], name: 'B', icon: ico('a') })}"><dl></dl></section>`;
  await insertWithStack(src, 'entries', { id: W, title: 'Ziel', icon: ico('b'), created_at: now, updated_at: now }, '<p>Ziel</p>' + iconCopy); // lang-ok
  await insertWithStack(src, 'entries', { id: J, title: 'Quelle', created_at: now, updated_at: now }, journalStack); // lang-ok
  await insertWithStack(src, 'templates', { id: TPL, name: 'Vorlage', icon: ico('c'), created_at: now, updated_at: now }, `<p>Bild</p><img src="${pic('6')}">`); // lang-ok
  await src.execute("INSERT INTO tags (id,name) VALUES ('t-a','Alpha'), ('t-b','Beta')");
  await src.execute(`INSERT INTO images (id,file,created_at,updated_at) VALUES ('img1',$1,$2,$2)`, [pic('8'), now]);
  await src.batch([
    ...tagStatements('entry', W, ['t-b', 't-a']),
    ...tagStatements('template', TPL, ['t-a']),
    ...templateTaskStatements(TPL, [{ id: 'tt2', title: 'Second' }, { id: 'tt1', title: 'First' }]),
    ...tagStatements('image', 'img1', ['t-b']),
  ]);
  // 'e' is the picture of a group of the rail: only the settings name it.
  globalThis.harnessIconFiles = [ico('a'), ico('b'), ico('c'), ico('e')];
  // A view's line symbol is neither file nor emoji; one this version does not know is dropped on the way in.
  await src.execute(
    `INSERT INTO views (id,name,icon,created_at,updated_at) VALUES ('dsym','S','symbol:telescope',$1,$1), ('dgone','G','symbol:no-such-symbol',$1,$1)`,
    [now],
  );
  // A symbol only belongs on a view: on an entry a restore drops it.
  await src.execute("UPDATE entries SET icon = 'symbol:moon' WHERE id = $1", [J]);
  await src.execute(`INSERT INTO tasks (id,title,created_at,updated_at) VALUES ($1,'Aufgabe',$2,$2)`, [TASK, now]); // lang-ok
  // A task with all its fields: a description with a picture and a link chip, tags; and a second task linking to it.
  const SECOND = '7b000000-0000-4000-8000-000000000005';
  const taskDescription = `<p>Siehe ${chipTo(W)}</p><img src="${pic('9')}">`; // lang-ok
  await src.execute(
    `UPDATE tasks SET description=$1, completed=1 WHERE id=$2`, [taskDescription, TASK]);
  await src.execute(`INSERT INTO tasks (id,title,created_at,updated_at) VALUES ($1,'Zweite Aufgabe',$2,$2)`, [SECOND, now]); // lang-ok
  await src.batch(tagStatements('task', TASK, ['t-b', 't-a']));
  await src.execute(`INSERT INTO task_links (id,task_id,target_id,target_type) VALUES ('tl1',$1,$2,'entry')`, [TASK, W]);
  await src.execute(`INSERT INTO task_links (id,task_id,target_id,target_type) VALUES ('tl2',$1,$2,'task')`, [SECOND, TASK]);
  // The second task was created in W: the entry links to it.
  await src.execute(`INSERT INTO task_links (id,task_id,target_id,target_type,incoming) VALUES ('tl3',$1,$2,'entry',1)`, [SECOND, W]);
  // A block written at another time than the others keeps that time.
  await src.execute("UPDATE blocks SET updated_at = '2025-05-05T05:05:05.000Z' WHERE entry_id = $1 AND id = 'p1'", [J]);
  const journalBefore = await blockRows(src, 'entry', J);
  const sigilBefore = await blockRows(src, 'template', 'core-sigil');
  const journalTplBefore = await blockRows(src, 'template', 'core-journal');

  const settingsBefore = useSettingsStore.getState().settings;
  useSettingsStore.setState({ settings: mergeSettingsGroup(settingsBefore, 'rail', { layout: { slots: [{ group: 'content', icon: ico('e'), items: [] }], hidden: [] } }) });
  const withSettings = await collectVaultContent(src, { ...FULL, includeSettings: true });
  const collected = await collectVaultContent(src, FULL);
  useSettingsStore.setState({ settings: settingsBefore });
  check("export: the picture of a rail group travels with the settings, and only with them",
    withSettings.icons.includes(ico('e')) && !collected.icons.includes(ico('e')), withSettings.icons);
  const backup = collected.content;
  check('export: a manifest of the kind vault, the blocks as rows, no content on their owners',
    vaultManifestOf(backup).kind === 'vault' && vaultManifestOf(backup).version === EMERALD_FORMAT_VERSION && Array.isArray(backup.data.blocks) && backup.data.blocks.length > 0
      && backup.data.entries.every((r) => !('content' in r)) && backup.data.templates.every((r) => !('content' in r))
      && backup.data.blocks.every((r) => !('row_id' in r) && !('text' in r)), backup.data.blocks?.[0]);
  check("export: every picture of the blocks travels, the one only in a prefill's JSON too",
    ['1', '2', '3', '4', '5', '6'].every((c) => collected.images.includes(pic(c))), collected.images);
  check('export: entries carry no cover image', backup.data.entries.every((r) => !('cover_image' in r)));
  check('export: the manifest carries names only, no picture data', !JSON.stringify(vaultManifestOf(backup)).includes('data:image'));
  check("export: the icons travel as files of their own — the entry's, the template's and a block copy's — the entry's and the template's not among the pictures",
    ['a', 'b', 'c'].every((c) => collected.icons.includes(ico(c))) && !collected.images.includes(ico('b')) && !collected.images.includes(ico('c')), { icons: collected.icons, images: collected.images });
  check('export: rows carry their tags as arrays of IDs, in their order',
    backup.data.entries.find((r) => r.id === W)?.tags.join() === 't-b,t-a'
      && backup.data.templates.find((r) => r.id === TPL)?.tags.join() === 't-a'
      && backup.data.vaultImages.find((r) => r.id === 'img1')?.tags.join() === 't-b'
      && backup.data.tasks.find((r) => r.id === TASK)?.tags.join() === 't-b,t-a');
  check("export: a task carries its description, and the picture in its description travels",
    backup.data.tasks.find((r) => r.id === TASK)?.description === taskDescription
      && collected.images.includes(pic('9')));

  // (a) Replace into an empty vault: the same rows, pictures renamed, references rebuilt.
  // The target vault has none of the source's icon files.
  globalThis.harnessIconFiles = [];
  const restored = asFile(collected);
  // A file that still names a cover image (crafted, or from a test build) restores without it.
  restored.content.data.entries.find((r) => r.id === W).cover_image = pic('7');
  const dst = await freshVault('backup-dst.db');
  clearSavedBlocks();
  await doReplace(dst, restored.content, restored.files);
  const iconNames = restored.files.icons;
  const names = new Map([...restored.files.images, ...iconNames]);
  for (const [kind, id, label] of [['entry', J, 'journal entry'], ['entry', W, 'second entry'], ['template', TPL, 'template']]) {
    const expected = renamed(await blockRows(src, kind, id), names);
    const got = await blockRows(dst, kind, id);
    check(`restore: the ${label} has its blocks unchanged, position and time included`,
      got.length > 0 && JSON.stringify(got) === JSON.stringify(expected), { got, expected });
    // Sorted after renaming: the new names sort differently.
    const sorted = (refs) => refs.map((r) => JSON.stringify(r)).sort().join('\n');
    const refs = await refRows(dst, kind, id);
    check(`restore: the references of the ${label} are rebuilt`,
      sorted(refs) === sorted(renamed(await refRows(src, kind, id), names)), { refs, src: renamed(await refRows(src, kind, id), names) });
  }
  check("restore: the prefill's picture is referenced as a default",
    (await refRows(dst, 'entry', J)).some((r) => r.role === 'default' && r.target === names.get(pic('5'))));
  check("restore: the vault's own templates keep their blocks",
    (await dst.select("SELECT COUNT(*) AS n FROM blocks WHERE template_id = 'core-sigil'"))[0].n > 0);
  const [wRow] = await dst.select('SELECT * FROM entries WHERE id = $1', [W]);
  const [tRow] = await dst.select('SELECT icon FROM templates WHERE id = $1', [TPL]);
  check('restore: icons are stored anew and the rows name them', wRow.icon === iconNames.get(ico('b')) && tRow.icon === iconNames.get(ico('c')), { wRow, tRow });
  const symbolIcons = Object.fromEntries((await dst.select("SELECT id, icon FROM views WHERE id IN ('dsym','dgone')")).map((r) => [r.id, r.icon]));
  const [jRow] = await dst.select('SELECT icon FROM entries WHERE id = $1', [J]);
  check("restore: a view keeps its line symbol, an unknown symbol or one on an entry falls back to the default, and none travels as an icon file",
    symbolIcons.dsym === 'symbol:telescope' && !symbolIcons.dgone && !jRow.icon && !collected.icons.some((n) => n.startsWith('symbol:')), { symbolIcons, jRow, icons: collected.icons });
  check('restore: a cover image in the file is left out', !('cover_image' in wRow), wRow);
  check("restore: the block copy's icon is renamed and referenced as an icon",
    (await refRows(dst, 'entry', W)).some((r) => r.target_kind === 'icon' && r.target === iconNames.get(ico('a'))));
  const tagsOf = async (db, owner, id) => ((await readTagLinks(db, owner, [id])).get(id) ?? []).join();
  check('restore: entries, templates and pictures get their tags back, in their order',
    (await tagsOf(dst, 'entry', W)) === 't-b,t-a' && (await tagsOf(dst, 'template', TPL)) === 't-a' && (await tagsOf(dst, 'image', 'img1')) === 't-b',
    [await tagsOf(dst, 'entry', W), await tagsOf(dst, 'template', TPL), await tagsOf(dst, 'image', 'img1')]);
  const templateTasksOf = async (db, id) => ((await readTemplateTasks(db, id)).get(id) ?? []).map((t) => t.title).join();
  check('export and restore: a template keeps its tasks, in their order, and none becomes a task of the vault',
    backup.data.templates.find((r) => r.id === TPL)?.tasks.map((t) => t.title).join() === 'Second,First'
      && (await templateTasksOf(dst, TPL)) === 'Second,First'
      && (await dst.select("SELECT COUNT(*) AS n FROM tasks WHERE title IN ('First','Second')"))[0].n === 0,
    await templateTasksOf(dst, TPL));
  check('a file\'s template tasks: only those with a title, under IDs of their own',
    templateTasksFrom([{ id: 'tt1', title: ' A ' }, { title: '  ' }, { title: 5 }, null, 'B']).map((t) => `${t.title}:${t.id === 'tt1'}`).join() === 'A:false'
      && templateTasksFrom(undefined).length === 0);
  await dst.execute('DELETE FROM templates WHERE id = $1', [TPL]);
  check('deleting a template for good takes its tasks with it (CASCADE)',
    (await dst.select('SELECT COUNT(*) AS n FROM template_tasks'))[0].n === 0);
  const [restoredTask] = await dst.select('SELECT * FROM tasks WHERE id = $1', [TASK]);
  check('restore: the task has its fields back — description with the picture stored here, done',
    restoredTask?.description === taskDescription.replace(pic('9'), names.get(pic('9')))
      && restoredTask.completed === 1, restoredTask);
  check('restore: the task gets its tags back, in their order, and the second task still links to it',
    (await tagsOf(dst, 'task', TASK)) === 't-b,t-a'
      && (await dst.select('SELECT target_id AS t FROM task_links WHERE incoming = 0 AND task_id = $1', [SECOND])).map((r) => r.t).join() === TASK);
  check('restore: the picture in the description counts as used',
    (await collectUsedImageFilenames(dst)).has(names.get(pic('9'))));
  check('restore: "Images" names the task as a place the picture is used',
    ((await collectImageUses(dst)).get(names.get(pic('9'))) ?? []).some((u) => u.kind === 'task' && u.id === TASK && u.role === 'content'));
  check("restore: schema identical to the fresh vault", JSON.stringify(await readSchema(dst)) === JSON.stringify(schemaA));
  const linksTo = async (db, target) => (await db.select(
    'SELECT source_kind, source_id, target_kind, via FROM links WHERE target_id = $1 ORDER BY source_kind, source_id, via', [target]))
    .map((r) => `${r.source_kind}:${r.source_id}>${r.target_kind}:${r.via}`).join(' ');
  check('restore: the link directory is built anew — the entry\'s chip, the task\'s description and its hand-set link',
    (await linksTo(dst, W)) === `entry:${J}>entry:block task:${TASK}>entry:description task:${TASK}>entry:manual`, await linksTo(dst, W));
  check('restore: the entry a task was created in links to it, not the task to the entry',
    (await linksTo(dst, SECOND)) === `entry:${W}>task:manual`, await linksTo(dst, SECOND));
  dst.close();

  // (b) Merge into the vault it came from: copies under fresh IDs, links pointing at the copies.
  clearSavedBlocks();
  const again = asFile(collected);
  await doMerge(src, again.content, again.files);
  const copyOf = async (id) => (await src.select(
    'SELECT c.id FROM entries c JOIN entries o ON o.id = $1 WHERE c.title = o.title AND c.id <> o.id', [id]))[0] ?? null;
  // By title: J's and W's titles are unique in this fixture.
  const copy = await copyOf(J);
  const copyWId = (await copyOf(W))?.id ?? null;
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  check('merge: the copies carry plain UUIDs, as a .emerald file requires',
    !!copy && uuidRe.test(copy.id) && !!copyWId && uuidRe.test(copyWId), { copy, copyWId });
  const copyStack = copy ? await stackOf(src, 'entry', copy.id) : '';
  check("merge: the copy's chip and link prefill point at the copied target",
    !!copy && copyStack.includes(`data-id="${copyWId}"`) && !copyStack.includes(`data-id="${W}"`)
      && copyStack.includes(`&quot;id&quot;:&quot;${copyWId}&quot;`), copyStack);
  check("merge: the copy's links in the directory point at the copied target",
    !!copy && (await src.select("SELECT target_id FROM links WHERE source_kind = 'entry' AND source_id = $1", [copy.id]))
      .map((r) => r.target_id).join() === copyWId);
  check("merge: the original keeps its blocks", JSON.stringify(await blockRows(src, 'entry', J)) === JSON.stringify(journalBefore));
  check("merge: a template that is already there gets no second set of blocks", (await blockRows(src, 'template', TPL)).length === 1);
  check('merge: the copy carries the tags of its original, the template keeps its own',
    !!copyWId && (await readTagLinks(src, 'entry', [copyWId])).get(copyWId)?.join() === 't-b,t-a' && (await readTagLinks(src, 'template', [TPL])).get(TPL)?.join() === 't-a');
  const [taskCopy] = await src.select("SELECT * FROM tasks WHERE title = 'Aufgabe' AND id <> $1", [TASK]); // lang-ok
  const [secondCopy] = await src.select("SELECT * FROM tasks WHERE title = 'Zweite Aufgabe' AND id <> $1", [SECOND]); // lang-ok
  check('merge: the task copy has a fresh ID, its tags, and the second copy links to it',
    !!taskCopy && uuidRe.test(taskCopy.id)
      && (await readTagLinks(src, 'task', [taskCopy.id])).get(taskCopy.id)?.join() === 't-b,t-a'
      && !!secondCopy && (await src.select('SELECT target_id AS t FROM task_links WHERE incoming = 0 AND task_id = $1', [secondCopy.id])).map((r) => r.t).join() === taskCopy.id, { taskCopy, secondCopy });
  check("merge: the chip in the task copy's description points at the copied entry, its picture at the one stored here",
    !!taskCopy && taskCopy.description.includes(`data-id="${copyWId}"`) && !taskCopy.description.includes(`data-id="${W}"`)
      && taskCopy.description.includes(again.files.images.get(pic('9'))), taskCopy?.description);
  check("merge: the task copy's description and hand-set link are in the directory, pointing at the copy",
    !!taskCopy && (await src.select("SELECT via, target_id FROM links WHERE source_kind = 'task' AND source_id = $1 ORDER BY via", [taskCopy.id]))
      .map((r) => `${r.via}:${r.target_id === copyWId}`).join() === 'description:true,manual:true');
  check('merge: the copied entry links to the copy of the task created in it',
    !!secondCopy && (await linksTo(src, secondCopy.id)) === `entry:${copyWId}>task:manual`, secondCopy && await linksTo(src, secondCopy.id));
  check('merge: the originals keep their rows in the directory',
    (await linksTo(src, W)) === `entry:${J}>entry:block task:${TASK}>entry:description task:${TASK}>entry:manual`, await linksTo(src, W));
  check('merge: the original task keeps its tags and the link of the second one',
    (await readTagLinks(src, 'task', [TASK])).get(TASK)?.join() === 't-b,t-a'
      && (await src.select('SELECT target_id AS t FROM task_links WHERE incoming = 0 AND task_id = $1', [SECOND])).map((r) => r.t).join() === TASK);
  src.close();

  // (c) A partial replace — journal and tasks only: no other owner gets blocks, a link to the missing article goes.
  const partial = asFile(collected);
  partial.content.data.entries = partial.content.data.entries.filter((r) => r.id !== W);
  const dst2 = await freshVault('backup-partial.db');
  clearSavedBlocks();
  await doReplace(dst2, partial.content, partial.files);
  check('partial restore: the journal entry has its blocks, the second entry neither row nor blocks',
    (await blockRows(dst2, 'entry', J)).length === 4 && (await blockRows(dst2, 'entry', W)).length === 0
      && (await dst2.select('SELECT COUNT(*) AS n FROM entries WHERE id = $1', [W]))[0].n === 0);
  check('partial restore: the task link to the article left out is swept, and its row in the directory with it',
    (await dst2.select("SELECT COUNT(*) AS n FROM task_links WHERE target_type = 'entry'"))[0].n === 0
      && (await dst2.select("SELECT COUNT(*) AS n FROM links WHERE via = 'manual' AND target_kind = 'entry'"))[0].n === 0);
  dst2.close();

  // As a new vault (add-vault): the seeded built-in templates go first (as `importDatabase` does), the file's arrive with their own blocks.
  const fresh = await freshVault('backup-add-vault.db');
  clearSavedBlocks();
  check('new vault: the seeded templates are exactly the built-ins a restore replaces',
    JSON.stringify((await fresh.select('SELECT id FROM templates ORDER BY id')).map((r) => r.id)) === JSON.stringify([...BUILTIN_TEMPLATE_IDS].sort()));
  await fresh.execute(`DELETE FROM templates WHERE id IN (${placeholders(BUILTIN_TEMPLATE_IDS.length)})`, [...BUILTIN_TEMPLATE_IDS]);
  const asNew = asFile(collected);
  await doReplace(fresh, asNew.content, asNew.files);
  check('new vault: the sigil template has exactly the blocks of the file',
    JSON.stringify(await blockRows(fresh, 'template', 'core-sigil')) === JSON.stringify(renamed(sigilBefore, asNew.files.images)));
  check('new vault: the journal template has exactly the blocks of the file',
    journalTplBefore.length === 2 && JSON.stringify(await blockRows(fresh, 'template', 'core-journal')) === JSON.stringify(journalTplBefore), journalTplBefore);
  fresh.close();

  // A crafted file with short picture keys: every name is renamed once, nothing grows key by key.
  const crafted = asFile(collected);
  for (const key of ['', '0', 'a']) crafted.files.images.set(key, savedName(key));
  const dst3 = await freshVault('backup-crafted.db');
  clearSavedBlocks();
  await doReplace(dst3, crafted.content, crafted.files);
  const longest = (await dst3.select('SELECT MAX(LENGTH(html) + LENGTH(COALESCE(data, \'\'))) AS n FROM blocks'))[0].n;
  check('crafted picture keys: the import finishes and the blocks keep their size', longest < 5000, longest);
  dst3.close();

  // Foreign task rows: columns the app does not know, a description that is no text,
  // the same ID twice, a row without a description ahead of one with it.
  const oddTasks = asFile(collected);
  oddTasks.content.data.tasks = [
    { id: 'odd-1', title: 'Alt', tags: ['t-a'], created_at: now, updated_at: now }, // lang-ok
    { id: 'odd-2', title: 'Krumm', priority: 'urgent', parent_task_id: 'gone', due_date: '2026-02-30', description: 42, created_at: now, updated_at: now }, // lang-ok
    { id: 'odd-1', title: 'Doppelt', tags: ['t-b'], created_at: now, updated_at: now }, // lang-ok
    { id: 'odd-3', title: 'Voll', description: '<p>x</p>', created_at: now, updated_at: now }, // lang-ok
  ];
  oddTasks.content.data.taskLinks = [];
  const dst4 = await freshVault('backup-odd-tasks.db');
  clearSavedBlocks();
  await doReplace(dst4, oddTasks.content, oddTasks.files);
  const odd = Object.fromEntries((await dst4.select('SELECT id, title, description FROM tasks')).map((r) => [r.id, r]));
  check('foreign task rows: one row per ID, unknown columns are dropped, a non-text description none',
    Object.keys(odd).sort().join() === 'odd-1,odd-2,odd-3' && odd['odd-1'].title === 'Alt'
      && odd['odd-2'].description === ''
      && odd['odd-3'].description === '<p>x</p>', odd);
  check('foreign task rows: an ID twice gets the tags of its first row only',
    ((await readTagLinks(dst4, 'task', ['odd-1'])).get('odd-1') ?? []).join() === 't-a');
  dst4.close();

  // A file of an earlier 0.2.0 build: due date, priority and subtasks go into the description,
  // links to a subtask to the task it is now in; a view's chips by those fields go.
  {
    const MAIN = '7b000000-0000-4000-8000-0000000000a1';
    const SUB = '7b000000-0000-4000-8000-0000000000a2';
    const E = '7b000000-0000-4000-8000-0000000000a3';
    const chipTo = (id) => `<span data-type="internalLink" class="internal-link" data-id="${id}" data-target-kind="task" data-label="Sub">Sub</span>`;
    const earlierSrc = await freshVault('backup-earlier-src.db');
    clearSavedBlocks();
    await insertWithStack(earlierSrc, 'entries', { id: E, title: 'Entry', category_id: 'journal', created_at: now, updated_at: now }, `<p>${chipTo(SUB)}</p>`);
    const earlier = vaultManifestOf((await collectVaultContent(earlierSrc, FULL)).content);
    earlierSrc.close();
    const EARLIER_LINES = '<p>Due: May 12, 2026</p><p>Priority: High</p><p>x</p><p>Subtasks:</p>';
    const row = { category_id: null, completed: 0, sort_order: 0, created_at: now, updated_at: now, tags: [] };
    earlier.data.tasks = [
      { ...row, id: MAIN, title: 'Main', description: '<p>x</p>', priority: 'high', due_date: '2026-05-12', parent_task_id: null },
      { ...row, id: SUB, title: 'Sub', description: '', priority: null, due_date: null, parent_task_id: MAIN, completed: 1 },
    ];
    earlier.data.taskLinks = [{ id: 'l1', task_id: SUB, target_id: E, target_type: 'entry' }, { id: 'l2', task_id: MAIN, target_id: E, target_type: 'entry' }];
    earlier.data.views = [{ id: 'v-old', name: 'Old', icon: '', color: null, description: 'Text', in_rail: 1, is_start: 1, position: 0, created_at: now, updated_at: now,
      sections: JSON.stringify([{ id: 's', kind: 'collection', collection: 'tasks', title: '', filter: ['prio:high', 'due:overdue', 'cat:__uncategorized__'] }]) }];
    for (const [mode, run] of [['replace', doReplace], ['merge', doMerge]]) {
      const db = await freshVault(`backup-earlier-${mode}.db`);
      clearSavedBlocks();
      await run(db, vaultContentOf(JSON.stringify(earlier)), { images: new Map(), icons: new Map() });
      const tasks = await db.select('SELECT id, title, description FROM tasks');
      const text = tasks[0]?.description ?? '';
      check(`a file of an earlier build (${mode}): due date, priority and the ticked subtask stand in the task's description`,
        tasks.length === 1 && tasks[0].title === 'Main' && text.startsWith(EARLIER_LINES)
          && /data-checked="true">.*<p>Sub<\/p>/.test(text), JSON.stringify(tasks));
      const html = (await db.select('SELECT html FROM blocks WHERE html LIKE \'%internalLink%\''))[0]?.html ?? '';
      check(`a file of an earlier build (${mode}): a link to the subtask leads to its task, the shared link stands once`,
        html.includes(`data-id="${tasks[0]?.id}"`) && (await db.select('SELECT COUNT(*) AS n FROM task_links'))[0].n === 1, html);
      const [view] = await db.select("SELECT sections FROM views WHERE id = 'v-old'");
      check(`a file of an earlier build (${mode}): the view keeps only filters there still are`,
        JSON.stringify(JSON.parse(view.sections)[0].filter) === '["cat:__uncategorized__"]', view.sections);
      db.close();
    }
  }

  // A starter category renamed here (or named in another app language there)
  // is still the same category: matched by ID, no duplicate, and the seeded
  // views keep pointing at it.
  const dreamsSrc = await freshVault('backup-starter-src.db');
  clearSavedBlocks();
  await insertWithStack(dreamsSrc, 'entries', { id: 'dream-1', title: 'Tower', category_id: 'dreams', created_at: now, updated_at: now }, '<p>Tower</p>');
  const dreamsBackup = await collectVaultContent(dreamsSrc, FULL);
  dreamsSrc.close();
  const dreamsDst = await freshVault('backup-starter-dst.db');
  await dreamsDst.execute("UPDATE categories SET name = 'Träume' WHERE id = 'dreams'"); // lang-ok
  const categoriesBefore = (await dreamsDst.select('SELECT COUNT(*) AS n FROM categories'))[0].n;
  clearSavedBlocks();
  const dreamsFile = asFile(dreamsBackup);
  await doReplace(dreamsDst, dreamsFile.content, dreamsFile.files);
  const categoriesAfter = (await dreamsDst.select('SELECT COUNT(*) AS n FROM categories'))[0].n;
  const [dreamEntry] = await dreamsDst.select("SELECT category_id FROM entries WHERE id = 'dream-1'");
  const journalFilter = await seededFilter(dreamsDst, 'symbol:book-open');
  check('replace after renaming a starter category: no duplicate category is created',
    categoriesAfter === categoriesBefore, { categoriesBefore, categoriesAfter });
  check('replace after renaming a starter category: its entries stay in it and the Journal view still shows it',
    dreamEntry?.category_id === 'dreams' && journalFilter.categories?.includes('dreams'), { dreamEntry, journalFilter });
  const replacedViews = await dreamsDst.select('SELECT id, is_start FROM views WHERE deleted_at IS NULL');
  const fileViewIds = (dreamsBackup.views ?? dreamsBackup.data?.views ?? []).map((d) => d.id).sort().join();
  check("replace: the file's views take the vault's place — four, one of them start",
    replacedViews.length === 4 && replacedViews.filter((d) => d.is_start === 1).length === 1
      && (!fileViewIds || replacedViews.map((d) => d.id).sort().join() === fileViewIds), { replacedViews, fileViewIds });
  dreamsDst.close();

  // Each kind on its own (#335): the export takes only what is chosen; a
  // merge changes nothing of what is here; "Replace vault" empties the vault
  // and brings back only what is chosen.
  {
    const kindSrc = await freshVault('backup-kinds-src.db');
    clearSavedBlocks();
    await kindSrc.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-file', 'Research', '📚', 50, 0)");
    await insertWithStack(kindSrc, 'entries', { id: 'k-dream', title: 'Dream', category_id: 'dreams', created_at: now, updated_at: now }, `<p>Dream</p><img src="${pic('d')}">`);
    await insertWithStack(kindSrc, 'entries', { id: 'k-research', title: 'Study', category_id: 'c-file', created_at: now, updated_at: now }, '<p>Study</p>');
    await insertWithStack(kindSrc, 'templates', { id: 'k-tpl', name: 'File template', created_at: now, updated_at: now }, '<p>T</p>');
    await kindSrc.execute("INSERT INTO tags (id,name) VALUES ('k-tag','Moon')");
    await kindSrc.batch(tagStatements('entry', 'k-dream', ['k-tag']));
    await kindSrc.execute(`INSERT INTO tasks (id,title,created_at,updated_at) VALUES ('k-task','File task',$1,$1)`, [now]);
    await kindSrc.execute(`INSERT INTO views (id,name,icon,sections,created_at,updated_at) VALUES ('k-view','File view','',$1,$2,$2)`, [sectionsOf({}), now]);
    await kindSrc.execute(`INSERT INTO languages (id,name,created_at,updated_at) VALUES ('k-lang','Enochian',$1,$1)`, [now]);
    await kindSrc.execute(`INSERT INTO images (id,file,created_at,updated_at) VALUES ('k-img',$1,$2,$2)`, [pic('e'), now]);

    // The export: what is left out is not in the file.
    const only = await collectVaultContent(kindSrc, {
      ...FULL, includeViews: false, includeTemplates: false, includeBlocks: false, includeCategories: false, includeImages: false,
    });
    const onlyFile = asFile(only);
    check('export per kind: views, templates, custom blocks, categories and the Images collection left out are not in the file',
      !only.content.data.views && !only.content.data.templates && !only.content.data.blockDefinitions
        && !only.content.data.categories && !only.content.data.vaultImages && only.content.data.tasks?.length === 1, Object.keys(only.content.data));
    check('export per kind: without "Images" no picture file goes along; without categories the entries carry none',
      only.images.length === 0 && onlyFile.content.data.entries.every((r) => r.category_id === null), { images: only.images });
    const full = await collectVaultContent(kindSrc, FULL);
    check('export per kind: with everything chosen, views, templates, categories, pictures are in it',
      full.content.data.views?.some((v) => v.id === 'k-view') && full.content.data.templates?.some((t) => t.id === 'k-tpl')
        && full.content.data.categories?.some((c) => c.id === 'c-file') && full.images.includes(pic('d')) && full.images.includes(pic('e')));
    const noCategories = await collectVaultContent(kindSrc, { ...FULL, includeCategories: false });
    kindSrc.close();

    /** A vault with data of its own, in every kind. */
    const ownVault = async (name) => {
      const db = await freshVault(name);
      await db.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-own', 'Mine', '🌙', 60, 0)");
      await insertWithStack(db, 'entries', { id: 'o-entry', title: 'Own entry', category_id: 'c-own', created_at: now, updated_at: now }, '<p>Own</p>');
      await insertWithStack(db, 'templates', { id: 'o-tpl', name: 'Own template', created_at: now, updated_at: now }, '<p>O</p>');
      await db.execute("INSERT INTO tags (id,name) VALUES ('o-tag','Own tag')");
      await db.execute(`INSERT INTO tasks (id,title,created_at,updated_at) VALUES ('o-task','Own task',$1,$1)`, [now]);
      await db.execute(`INSERT INTO views (id,name,icon,sections,created_at,updated_at) VALUES ('o-view','Own view','',$1,$2,$2)`, [sectionsOf({}), now]);
      await db.execute(`INSERT INTO languages (id,name,created_at,updated_at) VALUES ('o-lang','Own language',$1,$1)`, [now]);
      return db;
    };
    const stateOf = async (db) => {
      const out = {};
      for (const table of ['entries', 'templates', 'tags', 'tasks', 'views', 'languages', 'categories', 'images', 'block_definitions']) {
        out[table] = (await db.select(`SELECT id FROM ${table} ORDER BY id`)).map((r) => r.id).join();
      }
      return out;
    };
    const choose = (kinds) => ({ ...allTypesIncluded(), ...Object.fromEntries(Object.keys(allKinds()).map((k) => [k, false])), includeSettings: false, ...kinds });
    const filtered = (file, types) => ({ ...file.content, data: applyTypeFilters(file.content.data, types) });

    // Merge with a partial choice: the dreams' entries and the templates only.
    const mergeDst = await ownVault('backup-kinds-merge.db');
    const before = await stateOf(mergeDst);
    clearSavedBlocks();
    const mergeTypes = choose({ categoryIds: ['dreams'], includeUncategorized: false, includeTemplates: true });
    const mergeFile = asFile(full);
    await doMerge(mergeDst, filtered(mergeFile, mergeTypes), mergeFile.files, { createCategories: false });
    const after = await stateOf(mergeDst);
    const ownUntouched = ['tags', 'tasks', 'views', 'languages', 'categories', 'images', 'block_definitions'].every((table) => after[table] === before[table]);
    check('merge with a partial choice: the tasks, tags, views, lexicon, categories, pictures and custom blocks here stay exactly as they were',
      ownUntouched, { before, after });
    const mergedEntries = await mergeDst.select('SELECT id, title, category_id FROM entries ORDER BY title');
    check('merge with a partial choice: the own entry stays, the chosen dream comes as a copy in the starter category, the study does not come',
      mergedEntries.length === 2 && mergedEntries.some((r) => r.id === 'o-entry')
        && mergedEntries.some((r) => r.title === 'Dream' && r.id !== 'k-dream' && r.category_id === 'dreams'), mergedEntries);
    check('merge with a partial choice: the chosen templates come in beside the own one',
      after.templates.split(',').includes('k-tpl') && after.templates.split(',').includes('o-tpl'));
    check('merge with tags left out: the copy arrives without the tag the vault does not have',
      (await readTagLinks(mergeDst, 'entry', mergedEntries.map((r) => r.id))).size === 0);
    mergeDst.close();

    // Merge with categories left out: a category of the name in the trash here is no match and stays there.
    const trashDst = await ownVault('backup-kinds-merge-trash.db');
    await trashDst.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin, deleted_at) VALUES ('c-gone', 'Research', '📚', 70, 0, $1)", [now]);
    clearSavedBlocks();
    const trashTypes = choose({ categoryIds: ['c-file'], includeUncategorized: false });
    const trashFile = asFile(full);
    await doMerge(trashDst, filtered(trashFile, trashTypes), trashFile.files, { createCategories: false });
    const gone = (await trashDst.select("SELECT deleted_at FROM categories WHERE id = 'c-gone'"))[0];
    const study = (await trashDst.select("SELECT category_id FROM entries WHERE title = 'Study'"))[0];
    check('merge with categories left out: a category of the name in the trash stays there, the copy lands uncategorized',
      gone?.deleted_at != null && study && study.category_id === null, { gone, study });
    trashDst.close();

    // Replace vault with templates but a file without categories: the fresh categories keep their start templates.
    const startsDst = await ownVault('backup-kinds-starts.db');
    const startsOf = async (db) => JSON.stringify(await db.select('SELECT id, template_id FROM categories WHERE template_id IS NOT NULL ORDER BY id'));
    const freshStartsSeed = await freshVault('backup-kinds-starts-seed.db');
    const freshStarts = await startsOf(freshStartsSeed);
    freshStartsSeed.close();
    clearSavedBlocks();
    const startsFile = asFile(noCategories);
    await emptyVault(startsDst);
    await fillVault(startsDst, filtered(startsFile, allTypesIncluded()), startsFile.files, allTypesIncluded());
    check('replace vault with templates from a file without categories: the built-in and starter categories keep their start templates',
      freshStarts !== '[]' && (await startsOf(startsDst)) === freshStarts, { fresh: freshStarts, after: await startsOf(startsDst) });
    startsDst.close();

    // Replace vault with a partial choice: emptied, only the chosen comes back.
    const replaceDst = await ownVault('backup-kinds-replace.db');
    const seededViews = async (db) => (await db.select('SELECT name FROM views WHERE deleted_at IS NULL ORDER BY position')).map((r) => r.name).join();
    const freshViewsSeed = await freshVault('backup-kinds-seed.db');
    const freshViews = await seededViews(freshViewsSeed);
    freshViewsSeed.close();
    clearSavedBlocks();
    const replaceTypes = choose({ categoryIds: ['dreams'], includeUncategorized: false, includeTags: true, includeImages: true });
    const replaceFile = asFile(full);
    await emptyVault(replaceDst);
    await fillVault(replaceDst, filtered(replaceFile, replaceTypes), replaceFile.files, replaceTypes);
    const replaced = await stateOf(replaceDst);
    check('replace vault with a partial choice: the own entry, task, view, tag, template and language are gone',
      !replaced.entries.includes('o-entry') && !replaced.tasks && !replaced.views.includes('o-view')
        && !replaced.tags.includes('o-tag') && !replaced.templates.includes('o-tpl') && !replaced.languages, replaced);
    check('replace vault with a partial choice: the own category is gone, the built-ins and starters are there as in a fresh vault',
      !replaced.categories.includes('c-own') && replaced.categories.includes('dreams') && replaced.categories.includes('journal'), replaced.categories);
    check('replace vault with a partial choice: the chosen dream is back under its ID, with its tag and its picture; the study and the file task are not',
      replaced.entries === 'k-dream' && !replaced.tasks
        && ((await readTagLinks(replaceDst, 'entry', ['k-dream'])).get('k-dream') ?? []).join() === 'k-tag'
        && (await stackOf(replaceDst, 'entry', 'k-dream')).includes(replaceFile.files.images.get(pic('d'))), replaced);
    check('replace vault with a partial choice: views and templates not chosen are those of a fresh vault, the Images collection is back',
      (await seededViews(replaceDst)) === freshViews
        && JSON.stringify(replaced.templates.split(',').sort()) === JSON.stringify([...BUILTIN_TEMPLATE_IDS].sort())
        && replaced.images.includes('k-img'), { views: await seededViews(replaceDst), freshViews, templates: replaced.templates });
    check('replace vault: schema identical to the fresh vault', JSON.stringify(await readSchema(replaceDst)) === JSON.stringify(schemaA));
    replaceDst.close();

    // Replace vault with everything chosen: the file's views and templates take the place of the fresh ones.
    const wholeDst = await ownVault('backup-kinds-whole.db');
    clearSavedBlocks();
    const wholeFile = asFile(full);
    await emptyVault(wholeDst);
    await fillVault(wholeDst, filtered(wholeFile, allTypesIncluded()), wholeFile.files, allTypesIncluded());
    const whole = await stateOf(wholeDst);
    check('replace vault with everything: the file\'s rows in every kind, nothing of the vault\'s own left',
      whole.entries === 'k-dream,k-research' && whole.tasks === 'k-task' && whole.views.includes('k-view')
        && whole.templates.includes('k-tpl') && whole.languages === 'k-lang' && whole.categories.includes('c-file')
        && !Object.values(whole).some((ids) => /(^|,)o-/.test(ids)) && !whole.categories.includes('c-own'), whole);
    wholeDst.close();
  }

  // The starter renamed in the file and its old name given to a category of
  // its own there: two categories in the file stay two here.
  const swapSrc = await freshVault('backup-starter-swap-src.db');
  clearSavedBlocks();
  const dreamsName = (await swapSrc.select("SELECT name FROM categories WHERE id = 'dreams'"))[0].name;
  await swapSrc.execute("UPDATE categories SET name = 'Visions' WHERE id = 'dreams'");
  await swapSrc.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-own', $1, '🌙', 99, 0)", [dreamsName]);
  await insertWithStack(swapSrc, 'entries', { id: 'vision-1', title: 'Vision', category_id: 'dreams', created_at: now, updated_at: now }, '<p>Vision</p>');
  await insertWithStack(swapSrc, 'entries', { id: 'own-1', title: 'Own', category_id: 'c-own', created_at: now, updated_at: now }, '<p>Own</p>');
  const swapBackup = await collectVaultContent(swapSrc, FULL);
  swapSrc.close();
  const swapDst = await freshVault('backup-starter-swap-dst.db');
  const localDreams = (await swapDst.select("SELECT name FROM categories WHERE id = 'dreams'"))[0].name;
  clearSavedBlocks();
  const swapFile = asFile(swapBackup);
  await doReplace(swapDst, swapFile.content, swapFile.files);
  const swapped = await swapDst.select("SELECT e.id, c.name FROM entries e JOIN categories c ON c.id = e.category_id WHERE e.id IN ('vision-1', 'own-1') ORDER BY e.id");
  const swapJournal = await seededFilter(swapDst, 'symbol:book-open');
  const [visionsRow] = await swapDst.select("SELECT id FROM categories WHERE name = 'Visions'");
  check("replace: a renamed starter and a category with the starter's old name stay two categories",
    localDreams === dreamsName && swapped.map((r) => `${r.id}:${r.name}`).join() === `own-1:${dreamsName},vision-1:Visions`
      && !!visionsRow && swapJournal.categories?.includes(visionsRow.id), JSON.stringify({ localDreams, swapped, swapJournal, visionsRow }));
  swapDst.close();

  // "Replace vault" takes the file's categories as they are: a seeded starter
  // or built-in the file carries gets the file's name, emoji, place and trash
  // state, and a starter the file's vault deleted for good does not come back.
  {
    const asIsSrc = await freshVault('backup-as-is-src.db');
    clearSavedBlocks();
    await asIsSrc.execute("UPDATE categories SET name = 'Night pictures', emoji = '🌙', sort_order = 42 WHERE id = 'dreams'");
    await asIsSrc.execute("UPDATE categories SET deleted_at = $1 WHERE id = 'ritual'", [now]);
    await asIsSrc.execute("UPDATE categories SET emoji = '📔' WHERE id = 'journal'");
    await reassignCategoryContent(asIsSrc, 'crystals');
    await asIsSrc.execute("DELETE FROM categories WHERE id = 'crystals'");
    const namesVault = await freshVault('backup-as-is-names.db');
    const crystalsName = (await namesVault.select("SELECT name FROM categories WHERE id = 'crystals'"))[0].name;
    namesVault.close();
    // A category of its own under the deleted starter's name, and one dragged to the top.
    await asIsSrc.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin, deleted_at) VALUES ('c-namesake', $1, '💎', 30, 0, $2)", [crystalsName, now]);
    await asIsSrc.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-top', 'Tarot', '🃏', -1, 0)");
    // Only a crafted file can have a built-in in the trash.
    const crafted = await collectVaultContent(asIsSrc, FULL);
    const asIsBackup = { ...crafted, content: { ...crafted.content, data: { ...crafted.content.data, categories: crafted.content.data.categories.map((c) => (c.id === 'sigils' ? { ...c, deleted_at: '1970-01-01T00:00:00.000Z' } : c)) } } };
    asIsSrc.close();
    const asIsDst = await freshVault('backup-as-is-dst.db');
    clearSavedBlocks();
    const asIsFile = asFile(asIsBackup);
    await emptyVault(asIsDst);
    await fillVault(asIsDst, { ...asIsFile.content, data: applyTypeFilters(asIsFile.content.data, allTypesIncluded()) }, asIsFile.files, allTypesIncluded());
    const rows = Object.fromEntries((await asIsDst.select("SELECT id, name, emoji, sort_order, deleted_at FROM categories")).map((r) => [r.id, r]));
    check("replace vault: a renamed starter arrives with the file's name, emoji and place",
      rows.dreams?.name === 'Night pictures' && rows.dreams?.emoji === '🌙' && rows.dreams?.sort_order === 42, rows.dreams);
    check('replace vault: a starter in the file\'s trash arrives in the trash',
      rows.ritual != null && rows.ritual.deleted_at === now, rows.ritual);
    check("replace vault: a built-in takes the file's emoji",
      rows.journal?.emoji === '📔', rows.journal);
    check('replace vault: a starter the file\'s vault deleted for good does not come back',
      rows.crystals === undefined, Object.keys(rows));
    check("replace vault: a category of its own under a deleted starter's name stays itself — its ID, emoji and trash state",
      rows['c-namesake']?.emoji === '💎' && rows['c-namesake'].deleted_at === now, rows['c-namesake']);
    check("replace vault: a category of its own keeps the file's place",
      rows['c-top']?.sort_order === -1, rows['c-top']);
    check('replace vault: a built-in never arrives in the trash, even from a crafted file',
      rows.sigils != null && rows.sigils.deleted_at === null, rows.sigils);
    asIsDst.close();
  }

  // Merging keeps the same rule: the renamed starter is the same category.
  const mergeDst = await freshVault('backup-starter-merge-dst.db');
  await mergeDst.execute("UPDATE categories SET name = 'Kräuter und Träume' WHERE id = 'dreams'"); // lang-ok
  const mergeBefore = (await mergeDst.select('SELECT COUNT(*) AS n FROM categories'))[0].n;
  clearSavedBlocks();
  const mergeFile = asFile(dreamsBackup);
  await doMerge(mergeDst, mergeFile.content, mergeFile.files);
  const [merged] = await mergeDst.select("SELECT category_id FROM entries WHERE title = 'Tower'");
  check('merge after renaming a starter category: no duplicate, the entry lands in it',
    (await mergeDst.select('SELECT COUNT(*) AS n FROM categories'))[0].n === mergeBefore && merged?.category_id === 'dreams', merged);
  const mergedViews = await mergeDst.select('SELECT id, is_start FROM views WHERE deleted_at IS NULL');
  check("merge: a view of the same name is not added twice, and the vault's start view stays the only one",
    mergedViews.length === 4 && mergedViews.filter((d) => d.is_start === 1).length === 1, mergedViews);
  mergeDst.close();

  // A view's conditions on block values and its sort by one travel as they are;
  // a merge points a "links to" condition at the copy of its entry.
  {
    const TARGET = '7b000000-0000-4000-8000-0000000000a1';
    const valueSrc = await freshVault('backup-values-src.db');
    clearSavedBlocks();
    await insertWithStack(valueSrc, 'entries', { id: TARGET, title: 'Ziel der Bedingung', created_at: now, updated_at: now }, '<p>Ziel</p>'); // lang-ok
    // "And" over a group ("one is enough") with the link and a plain condition.
    const blocks = {
      mode: 'and',
      items: [
        { mode: 'or', items: [
          { key: 'field:st', op: 'linksTo', arg: { id: TARGET, targetKind: 'entry', label: 'Ziel' } }, // lang-ok
          { key: 'moon.phase', op: 'is', arg: 'full' },
        ] },
        { key: 'sigil.loaded', op: 'is', arg: true },
      ],
    };
    const sort = { by: 'block', key: 'sigil.targetDate', dir: 'asc' };
    await valueSrc.execute(
      `INSERT INTO views (id,name,sections,created_at,updated_at) VALUES ('dval','Werte',$1,$2,$2)`, // lang-ok
      [JSON.stringify([{ id: 's0', kind: 'entries', title: '', filter: { blocks }, sort, display: {} }]), now],
    );
    const valueBackup = await collectVaultContent(valueSrc, FULL);
    valueSrc.close();
    const sectionOf = async (db) => JSON.parse((await db.select("SELECT sections FROM views WHERE id = 'dval'"))[0]?.sections ?? '[]')[0];

    const valueReplace = await freshVault('backup-values-replace.db');
    clearSavedBlocks();
    const valueFile = asFile(valueBackup);
    await doReplace(valueReplace, valueFile.content, valueFile.files);
    const replaced = await sectionOf(valueReplace);
    check('replace: a view keeps its conditions on block values, with their groups and modes, and its sort by one',
      JSON.stringify(replaced?.filter.blocks) === JSON.stringify(blocks) && JSON.stringify(replaced?.sort) === JSON.stringify(sort), replaced);
    valueReplace.close();

    const valueMerge = await freshVault('backup-values-merge.db');
    clearSavedBlocks();
    const valueMergeFile = asFile(valueBackup);
    await doMerge(valueMerge, valueMergeFile.content, valueMergeFile.files);
    const mergedSection = await sectionOf(valueMerge);
    const [copy] = await valueMerge.select("SELECT id FROM entries WHERE title = 'Ziel der Bedingung'"); // lang-ok
    const mergedTree = mergedSection?.filter.blocks;
    const linkArg = mergedTree?.items?.[0]?.items?.[0]?.arg;
    check('merge: a "links to" condition in a group points at the copy of its entry, the rest stays',
      !!copy && copy.id !== TARGET && linkArg?.id === copy.id
        && mergedTree.mode === 'and' && mergedTree.items[0].mode === 'or'
        && JSON.stringify(mergedTree.items[0].items[1]) === JSON.stringify(blocks.items[0].items[1])
        && JSON.stringify(mergedTree.items[1]) === JSON.stringify(blocks.items[1])
        && JSON.stringify(mergedSection.sort) === JSON.stringify(sort), { mergedSection, copy });
    valueMerge.close();
  }

  // A tasks section's chips travel with their tags and categories: a category
  // only a chip names comes along, a tag found here by name is the one pointed
  // at, a chip of a tag that does not come is dropped, "No category" and chips
  // without an ID stay.
  {
    const chipSrc = await freshVault('backup-chips-src.db');
    clearSavedBlocks();
    await chipSrc.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-chip', 'Chip only', '📁', 93, 0)");
    await chipSrc.execute("INSERT INTO tags (id,name) VALUES ('tg-src','Kerze')"); // lang-ok
    await chipSrc.execute(
      `INSERT INTO views (id,name,sections,created_at,updated_at) VALUES ('dchip','Chips',$1,$2,$2)`,
      [collectionSectionsOf(['cat:c-chip', 'cat:__uncategorized__', 'other:chip', 'tag:tg-src', 'tag:gone']), now],
    );
    const chipBackup = await collectVaultContent(chipSrc, FULL);
    chipSrc.close();
    const chipsOf = async (db) => JSON.parse((await db.select("SELECT sections FROM views WHERE id = 'dchip'"))[0]?.sections ?? '[]')[0]?.filter ?? [];
    for (const mode of ['replace', 'merge']) {
      const db = await freshVault(`backup-chips-${mode}.db`);
      clearSavedBlocks();
      if (mode === 'merge') await db.execute("INSERT INTO tags (id,name) VALUES ('tg-here','Kerze')"); // lang-ok
      const file = asFile(chipBackup);
      await (mode === 'replace' ? doReplace : doMerge)(db, file.content, file.files);
      const chips = await chipsOf(db);
      const [category] = await db.select("SELECT id FROM categories WHERE name = 'Chip only'");
      const tagId = mode === 'merge' ? 'tg-here' : 'tg-src';
      check(`${mode}: a tasks section's chips follow their category and tag, the rest stays`,
        !!category && chips.includes(`cat:${category.id}`) && chips.includes('cat:__uncategorized__') && chips.includes('other:chip')
          && chips.includes(`tag:${tagId}`) && !chips.some((c) => c === 'tag:gone') && chips.length === 4, { chips, category });
      db.close();
    }
  }

  // A link field's category filter follows the categories: in a copy and in a
  // custom block, on merge and on replace. A category only the filter names
  // comes along; one found here by name is the one pointed at; a label equal
  // to a category ID the filter does not name stays.
  {
    const filterOf = (ids) => ({ categoryIds: ids, includeUncategorized: true });
    const linkElement = (ids) => ({ id: 'ln', kind: 'link', label: 'L', linkCategories: filterOf(ids) });
    const filterSrc = await freshVault('backup-filter-src.db');
    clearSavedBlocks();
    await filterSrc.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-plants', 'Plants', '🌿', 90, 0), ('c-herbals', 'Herbals', '🍃', 91, 0)");
    await filterSrc.execute(
      "INSERT INTO block_definitions (id, name, icon, elements, display, sort_order, created_at, updated_at) VALUES ('def-filter', 'Pick', '🔗', $1, '{}', 0, $2, $2)",
      [JSON.stringify([linkElement(['c-herbals', 'dreams'])]), now],
    );
    const filtered = `<section data-block="core.fields" data-block-id="lf" data-block-config="${attr({
      elements: [linkElement(['c-plants', 'c-herbals']), { id: 'tx', kind: 'shorttext', label: 'dreams' }],
    })}"></section>`;
    await insertWithStack(filterSrc, 'entries', { id: 'plant-1', title: 'Sage', category_id: 'c-plants', created_at: now, updated_at: now }, filtered);
    // A template whose filter names a category nothing else does — the target has that template already.
    await filterSrc.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-tplonly', 'Template only', '📁', 92, 0)");
    const tplFiltered = filtered.replace('data-block-id="lf"', 'data-block-id="tf"').replace('c-plants&quot;,&quot;c-herbals', 'c-tplonly');
    await insertWithStack(filterSrc, 'templates', { id: 'tpl-filter', name: 'Filtered', created_at: now, updated_at: now }, tplFiltered);
    const filterBackup = await collectVaultContent(filterSrc, FULL);
    filterSrc.close();

    const configOf = async (db, title) => JSON.parse((await db.select(
      "SELECT b.config FROM blocks b JOIN entries e ON e.id = b.entry_id WHERE e.title = $1 AND b.id = 'lf'", [title]))[0]?.config ?? '{}');
    const definitionOf = async (db) => JSON.parse((await db.select("SELECT elements FROM block_definitions WHERE id = 'def-filter'"))[0]?.elements ?? '[]');
    for (const mode of ['merge', 'replace']) {
      const db = await freshVault(`backup-filter-${mode}.db`);
      await db.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-local-plants', 'PLANTS', '🌱', 90, 0)");
      await db.execute("INSERT INTO templates (id, name, created_at, updated_at) VALUES ('tpl-filter', 'Mine', $1, $1)", [now]);
      clearSavedBlocks();
      const file = asFile(filterBackup);
      await (mode === 'merge' ? doMerge : doReplace)(db, file.content, file.files);
      const [herbals] = await db.select("SELECT id FROM categories WHERE name = 'Herbals'");
      const config = await configOf(db, 'Sage');
      const copyFilter = config.elements?.[0]?.linkCategories;
      // A merge finds the vault's own "PLANTS" by name; a replace (into a fresh vault) takes the file's category as it is.
      const plants = mode === 'merge' ? 'c-local-plants' : 'c-plants';
      check(`${mode}: the copy's link filter points at the category ${mode === 'merge' ? 'found by name' : 'of the file'} and at the one only the filter named, brought along`,
        !!herbals && JSON.stringify(copyFilter) === JSON.stringify(filterOf([plants, herbals.id])), { herbals, copyFilter });
      check(`${mode}: a field label equal to a category ID the filter does not name stays`, config.elements?.[1]?.label === 'dreams', config.elements?.[1]);
      const definitionFilter = (await definitionOf(db))[0]?.linkCategories;
      // "Categories" chosen brings every live category of the file, also one nothing that arrives names (#335).
      check(`${mode}: with categories chosen, a category only a template already here names comes along too`,
        (await db.select("SELECT COUNT(*) AS n FROM categories WHERE name = 'Template only'"))[0].n === 1);
      check(`${mode}: the custom block's link filter follows the categories too, a starter by its ID`,
        JSON.stringify(definitionFilter) === JSON.stringify(filterOf([herbals?.id, 'dreams'])), definitionFilter);
      db.close();

      // Categories left out: nothing new is made, only the vault's own are found.
      const without = await freshVault(`backup-filter-${mode}-without.db`);
      await without.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-local-plants', 'PLANTS', '🌱', 90, 0)");
      const before = (await without.select('SELECT id FROM categories ORDER BY id')).map((r) => r.id).join();
      clearSavedBlocks();
      const again = asFile(filterBackup);
      await (mode === 'merge' ? doMerge : doReplace)(without, again.content, again.files, { createCategories: false });
      const [sage] = await without.select("SELECT category_id FROM entries WHERE title = 'Sage'");
      check(`${mode}: with categories left out, no category is made and the entry finds the vault's own of the same name`,
        (await without.select('SELECT id FROM categories ORDER BY id')).map((r) => r.id).join() === before && sage?.category_id === 'c-local-plants', sage);
      without.close();
    }

    // Two categories of one vault merged (#221): the filters that named the one that goes name the one that stays —
    // in a copy in an entry and in a template, and in a custom block; a block whose filter does not name it is left alone, even with a label equal to the ID.
    const db = await freshVault('category-merge-filter.db');
    clearSavedBlocks();
    await db.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-gone', 'Gone', '🍂', 90, 0), ('c-stays', 'Stays', '🌳', 91, 0)");
    await db.execute(
      "INSERT INTO block_definitions (id, name, icon, elements, display, sort_order, created_at, updated_at) VALUES ('def-filter', 'Pick', '🔗', $1, '{}', 0, $2, $2)",
      [JSON.stringify([linkElement(['c-gone'])]), now],
    );
    const named = (id, ids, label) => `<section data-block="core.fields" data-block-id="${id}" data-block-config="${attr({
      elements: [linkElement(ids), { id: 'tx', kind: 'shorttext', label }],
    })}"></section>`;
    await insertWithStack(db, 'entries', { id: 'merge-1', title: 'Merged', created_at: now, updated_at: now },
      named('lf', ['c-gone', 'c-other'], 'x') + named('lo', ['c-other'], 'c-gone'));
    await insertWithStack(db, 'templates', { id: 'tpl-merge', name: 'Merged', created_at: now, updated_at: now }, named('tf', ['c-gone'], 'x'));
    const blockConfig = async (id) => JSON.parse((await db.select('SELECT config FROM blocks WHERE id = $1', [id]))[0]?.config ?? '{}');
    const untouched = (await db.select("SELECT config, updated_at FROM blocks WHERE id = 'lo'"))[0];
    const owners = await recategorizeBlocks(db, 'c-gone', 'c-stays');
    const changedDefinitions = await recategorizeDefinitionRows(db, 'c-gone', 'c-stays');
    const entryConfig = await blockConfig('lf');
    check('category merge: a copy\'s link filter in an entry names the category that stays',
      JSON.stringify(entryConfig.elements?.[0]?.linkCategories) === JSON.stringify(filterOf(['c-stays', 'c-other']))
        && entryConfig.elements?.[1]?.label === 'x', JSON.stringify(entryConfig));
    check('category merge: the copy in a template follows too, the owners named',
      JSON.stringify((await blockConfig('tf')).elements?.[0]?.linkCategories) === JSON.stringify(filterOf(['c-stays']))
        && owners.map((o) => `${o.kind}:${o.id}`).sort().join() === 'entry:merge-1,template:tpl-merge', owners);
    const otherBlock = (await db.select("SELECT config, updated_at FROM blocks WHERE id = 'lo'"))[0];
    check('category merge: a block whose filter does not name it is left alone', JSON.stringify(otherBlock) === JSON.stringify(untouched), otherBlock);
    check('category merge: the custom block\'s link filter names the category that stays',
      JSON.stringify((await definitionOf(db))[0]?.linkCategories) === JSON.stringify(filterOf(['c-stays'])) && changedDefinitions.join() === 'def-filter',
      { changedDefinitions, elements: await definitionOf(db) });
    check('category merge: nothing left to rewrite afterwards',
      (await recategorizeBlocks(db, 'c-gone', 'c-stays')).length === 0 && (await recategorizeDefinitionRows(db, 'c-gone', 'c-stays')).length === 0);
    db.close();
  }

  // ── A .emerald file of entries: the same rule for its categories, its custom blocks along ──
  {
    const itemSrc = await freshVault('items-src.db');
    clearSavedBlocks();
    const DEF = 'def-plant';
    await itemSrc.execute(
      "INSERT INTO block_definitions (id, name, icon, elements, display, sort_order, created_at, updated_at) VALUES ($1, 'Plant', '🌿', '[]', '{}', 0, $2, $2)",
      [DEF, now],
    );
    await itemSrc.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-ritual', 'Night work', '🕯️', 98, 0), ('c-new', 'Only there', '🌙', 99, 0)");
    const copyOf = `<section data-block="core.fields" data-block-id="f1" data-block-config="${attr({ elements: [], name: 'Plant', icon: '🌿', definition: DEF })}"></section>`;
    const source = [
      { id: '7c000000-0000-4000-8000-000000000001', category: 'dreams', content: '<p>Tower</p>' + copyOf },
      { id: '7c000000-0000-4000-8000-000000000002', category: 'c-ritual', content: '<p>Night</p>' },
      { id: '7c000000-0000-4000-8000-000000000003', category: 'c-new', content: '<p>New</p>' },
    ];
    // The exporting app runs in another language: the starter is shown under its name there.
    const shown = { dreams: 'Traumtagebuch' }; // lang-ok
    const categoryRows = new Map((await itemSrc.select('SELECT id, name, emoji, is_builtin FROM categories')).map((c) => [c.id, c]));
    const items = source.map((e) => ({
      kind: 'entry', id: e.id, title: e.id, number: null, createdAt: now, updatedAt: now, icon: '', tags: [],
      category: manifestCategoryOf(categoryRows.get(e.category), shown[e.category] ?? categoryRows.get(e.category).name),
      blocks: contentToBlocks(e.content),
    }));
    const definitionIds = usedDefinitionIds(source.map((e) => e.content));
    const manifest = {
      format: 'emerald', version: EMERALD_FORMAT_VERSION, kind: 'items', exportedAt: now, items, links: [], omittedImages: [],
      blockDefinitions: await definitionRows(itemSrc, definitionIds),
    };
    itemSrc.close();
    check('.emerald: the copy of a custom block names its definition, which goes along',
      definitionIds.join() === DEF && manifest.blockDefinitions.length === 1, definitionIds);
    const parsed = parseManifest(JSON.stringify(manifest));
    check('.emerald: the manifest carries the starter category with its ID', typeof parsed === 'object'
      && parsed.items[0].category?.id === 'dreams' && parsed.items[0].category?.name === 'Traumtagebuch', parsed); // lang-ok

    const itemDst = await freshVault('items-dst.db');
    await itemDst.execute("UPDATE categories SET name = 'Visions' WHERE id = 'dreams'");
    await itemDst.execute("INSERT INTO categories (id, name, emoji, sort_order, is_builtin) VALUES ('c-local', 'night WORK', '🕯️', 98, 0)");
    const before = (await itemDst.select('SELECT COUNT(*) AS n FROM categories'))[0].n;
    const { map } = await resolveImportedCategories(itemDst, categoryRowsOf(parsed.items, (icon) => icon));
    const [created] = await itemDst.select("SELECT id FROM categories WHERE name = 'Only there'");
    check('.emerald: a renamed starter category from another language is found by its ID, no duplicate',
      map.get('dreams') === 'dreams', [...map]);
    check('.emerald: another category goes by the name it had at export', map.get('c-ritual') === 'c-local', [...map]);
    check('.emerald: a category without a namesake here is created, once',
      !!created && map.get('c-new') === created.id && (await itemDst.select('SELECT COUNT(*) AS n FROM categories'))[0].n === before + 1);
    // A starter ID no longer in the starter set (`herbs`, a former starter): an ordinary category, created under its name.
    const old = await resolveImportedCategories(itemDst, [{ id: 'herbs', name: 'Kräuter', emoji: '🌿', is_builtin: 0 }]); // lang-ok
    const [herbs] = await itemDst.select("SELECT id, name, is_builtin FROM categories WHERE name = 'Kräuter'"); // lang-ok
    check('.emerald: a category under a starter ID that no longer exists is created under its name',
      !!herbs && herbs.is_builtin === 0 && old.map.get('herbs') === herbs.id, [...old.map]);
    const again = await resolveImportedCategories(itemDst, [{ id: 'herbs', name: 'Herbs', emoji: '🌿', is_builtin: 0 }]);
    check('.emerald: …and matched by name, not by that ID, the next time',
      again.map.get('herbs') !== herbs.id && (await itemDst.select("SELECT COUNT(*) AS n FROM categories WHERE name = 'Herbs'"))[0].n === 1, [...again.map]);
    // A category only a link filter names travels in `blockCategories`: found by name, or created.
    const named = [{ id: 'c-filter-only', name: 'Filter only', icon: '🔗', builtin: false }, { id: 'c-ritual', name: 'Night work', icon: '🕯️', builtin: false }];
    const withNamed = parseManifest(JSON.stringify({ ...manifest, blockCategories: named }));
    const resolved = await resolveImportedCategories(itemDst, categoryRowsOf(withNamed.items, (icon) => icon, withNamed.blockCategories));
    const [filterOnly] = await itemDst.select("SELECT id FROM categories WHERE name = 'Filter only'");
    check('.emerald: a category only a link filter names is created, one of an existing name found',
      !!filterOnly && resolved.map.get('c-filter-only') === filterOnly.id && resolved.map.get('c-ritual') === 'c-local', [...resolved.map]);
    await insertBlockDefinitions(itemDst, parsed.blockDefinitions);
    await insertBlockDefinitions(itemDst, parsed.blockDefinitions);
    const definitions = await itemDst.select('SELECT id, name FROM block_definitions WHERE id = $1', [DEF]);
    check('.emerald: the custom block is created, and recognised by its ID the second time', definitions.length === 1 && definitions[0].name === 'Plant', definitions);
    itemDst.close();
  }

  // ── A .emerald file of entries: the pictures in "Images" bring name, note and tags ──
  {
    const pic = (c) => `${c.repeat(64)}.png`;
    const src = await freshVault('items-images-src.db');
    await src.execute("INSERT INTO tags (id, name, color) VALUES ('t-night', 'Night', '#111111'), ('t-fresh', 'Fresh', '#222222'), ('t-gone', 'Gone', '#333333')");
    await src.execute("UPDATE tags SET deleted_at = $1 WHERE id = 't-gone'", [now]);
    await src.execute(
      `INSERT INTO images (id, file, name, note, created_at, updated_at) VALUES
         ('img-moon', $1, 'Moon', 'Over the hill', $4, $4),
         ('img-bare', $2, '', '', $4, $4),
         ('img-trash', $3, 'Trashed', '', $4, $4)`,
      [pic('a'), pic('b'), pic('c'), now],
    );
    await src.execute("UPDATE images SET deleted_at = $1 WHERE id = 'img-trash'", [now]);
    await src.batch(tagStatements('image', 'img-moon', ['t-night', 't-fresh', 't-gone']));
    const details = await imageDetailsOf(src, [pic('a'), pic('b'), pic('c'), pic('d')]);
    const moon = details.find((d) => d.file === pic('a'));
    check('.emerald: a picture in "Images" goes with name, note and its live tags in order; one in the trash or not there without',
      details.length === 2 && moon?.name === 'Moon' && moon.note === 'Over the hill' && moon.tags.join() === 'Night,Fresh'
        && !details.some((d) => d.file === pic('c')), details);
    const manifest = {
      format: 'emerald', version: EMERALD_FORMAT_VERSION, kind: 'items', exportedAt: now, links: [], omittedImages: [], blockDefinitions: [],
      items: [{ kind: 'entry', id: '7c000000-0000-4000-8000-0000000000aa', title: 'Pictures', number: null, createdAt: now, updatedAt: now, icon: '', tags: [], category: null, blocks: [] }],
      images: [...details, { file: 'not-a-picture', name: 'x', note: '', tags: [] }],
    };
    const parsed = parseManifest(JSON.stringify(manifest));
    check('.emerald: the manifest reads the pictures\' details, a foreign file name dropped',
      typeof parsed === 'object' && parsed.images.length === 2 && parsed.images[0].tags.join() === 'Night,Fresh', parsed?.images);

    /** Tag names → IDs as the import does: an existing tag by name regardless of case, else a new one. */
    const tagIdsIn = (db) => async (names) => {
      const ids = [];
      for (const name of names) {
        const [hit] = await db.select('SELECT id FROM tags WHERE lower(name) = lower($1)', [name]);
        const id = hit?.id ?? `t-new-${name}`;
        if (!hit) await db.execute("INSERT INTO tags (id, name, color) VALUES ($1, $2, '#00ff00')", [id, name]);
        ids.push(id);
      }
      return ids;
    };
    const storedBy = (pairs) => new Map(pairs.map(([from, to]) => [from.replace(/\.[a-z]+$/, ''), to]));

    // Another vault: "night" is there with its own colour, "Fresh" is not.
    const dst = await freshVault('items-images-dst.db');
    await dst.execute("INSERT INTO tags (id, name, color) VALUES ('t-local', 'night', '#abcdef')");
    // The moon was stored under another name (compressed on export); the bare one did not come.
    const changed = await importImageDetails(dst, parsed.images, storedBy([[pic('a'), pic('e')]]), tagIdsIn(dst));
    const [arrived] = await dst.select('SELECT id, name, note, deleted_at FROM images WHERE file = $1', [pic('e')]);
    const arrivedTags = arrived ? (await readTagLinks(dst, 'image', [arrived.id])).get(arrived.id) ?? [] : [];
    const [local] = await dst.select("SELECT color FROM tags WHERE id = 't-local'");
    check('.emerald into another vault: the picture arrives in "Images" with name, note and both tags',
      changed === 1 && arrived?.name === 'Moon' && arrived.note === 'Over the hill' && arrived.deleted_at === null
        && arrivedTags.join() === 't-local,t-new-Fresh', { changed, arrived, arrivedTags });
    check('.emerald into another vault: an existing tag keeps its colour and gains no namesake',
      local?.color === '#abcdef' && (await dst.select("SELECT COUNT(*) AS n FROM tags WHERE lower(name) = 'night'"))[0].n === 1, local);
    check('.emerald into another vault: a picture the file did not bring gets no details',
      (await dst.select('SELECT COUNT(*) AS n FROM images'))[0].n === 1);
    check('.emerald into another vault: importing again changes nothing',
      await importImageDetails(dst, parsed.images, storedBy([[pic('a'), pic('e')]]), tagIdsIn(dst)) === 0
        && (await dst.select('SELECT COUNT(*) AS n FROM images'))[0].n === 1);
    dst.close();

    // The same vault: one picture per file; a name and note it has stay, an
    // empty one is filled, tags are added; one in the trash comes back.
    await src.execute("UPDATE images SET name = 'Renamed here' WHERE id = 'img-moon'");
    await src.batch(tagStatements('image', 'img-moon', ['t-night']));
    const same = [
      { ...moon, note: 'From the file' },
      { file: pic('b'), name: 'Named in the file', note: 'Note', tags: [] },
      { file: pic('c'), name: 'Other', note: '', tags: ['Night'] },
    ];
    await importImageDetails(src, same, storedBy([[pic('a'), pic('a')], [pic('b'), pic('b')], [pic('c'), pic('c')]]), tagIdsIn(src));
    const rows = new Map((await src.select('SELECT id, name, note, deleted_at FROM images')).map((r) => [r.id, r]));
    const sameTags = await readTagLinks(src, 'image');
    check('.emerald into the same vault: no second picture, its own name and note stay, its tags come back',
      rows.size === 3 && rows.get('img-moon').name === 'Renamed here' && rows.get('img-moon').note === 'Over the hill'
        && sameTags.get('img-moon')?.join() === 't-night,t-fresh', { rows: [...rows.values()], tags: [...sameTags] });
    check('.emerald into the same vault: an unnamed picture takes the name and note of the file',
      rows.get('img-bare').name === 'Named in the file' && rows.get('img-bare').note === 'Note', rows.get('img-bare'));
    check('.emerald into the same vault: a picture in the trash comes back, keeping its name',
      rows.get('img-trash').deleted_at === null && rows.get('img-trash').name === 'Trashed'
        && sameTags.get('img-trash')?.join() === 't-night', rows.get('img-trash'));
    src.close();
  }


  // Files of other versions or kinds: refused when they are read, before anything happens.
  const manifestJson = JSON.parse(JSON.stringify(vaultManifestOf(backup)));
  const problem = (patch) => parseVaultManifest(JSON.stringify({ ...manifestJson, ...patch }));
  check('a manifest of format 6 is refused as old', problem({ version: 6 }) === 'oldVersion');
  check('a manifest of a newer format is refused as too new', problem({ version: EMERALD_FORMAT_VERSION + 1 }) === 'newVersion');
  check('a file of entries is no vault', problem({ kind: 'items' }) === 'unsupported');
  check('a vault manifest without data, or no JSON, is refused',
    problem({ data: [] }) === 'unsupported' && parseVaultManifest('nope') === 'unsupported');
  const strayEntry = { ...manifestJson, data: { ...manifestJson.data, entries: [{ id: 'x', category_id: 'not-in-file' }] } };
  check('an entry is in a category only if the file carries it',
    vaultContentOf(JSON.stringify(strayEntry)).data.entries[0].category_id === null);

  // ── Tags a block gives (block_refs kind `tag`, #186): written only for a tag that exists, carried through every import, moved by a tag merge ──
  {
    // A test type that gives the tags its data names — no built-in block gives any yet.
    registerBlockType({
      id: 'test.tagger', origin: 'plugin', icon: () => null, labelKey: 'x', descriptionKey: 'x', group: 'fields', dataVersion: 1,
      properties: {
        mayContribute: (content) => content.includes('test.tagger'),
        tags: (block) => { try { return JSON.parse(block.attrs['data-block-data']).tags ?? []; } catch { return []; } },
        overridable: { icon: true },
      },
    });
    const tagger = (id, tags) => `<section data-block="test.tagger" data-block-id="${id}" data-block-data="${attr({ tags })}"></section>`;
    const tagRefs = async (db, id) => (await refRows(db, 'entry', id)).filter((r) => r.target_kind === 'tag').map((r) => r.target).join();
    const givenIn = async (db, id) => JSON.parse((await db.select("SELECT data FROM blocks WHERE entry_id = $1 AND type = 'test.tagger'", [id]))[0]?.data ?? '{}').tags?.join();
    const E = '7d000000-0000-4000-8000-000000000001';
    const src = await freshVault('block-tags-src.db');
    clearSavedBlocks();
    await src.execute("INSERT INTO tags (id, name, color) VALUES ('bt-src', 'Ritual', '#00e699')");
    await insertWithStack(src, 'entries', { id: E, title: 'Tagged', created_at: now, updated_at: now }, '<p>a</p>' + tagger('tb', ['bt-src', 'bt-ghost']));
    check('block tags: written as references of kind tag — only for a tag that exists', (await tagRefs(src, E)) === 'bt-src', await tagRefs(src, E));
    check("block tags: never among the entry's own tags", !(await readTagLinks(src, 'entry', [E])).has(E));
    const collectedTags = await collectVaultContent(src, FULL);

    const dst = await freshVault('block-tags-replace.db');
    clearSavedBlocks();
    const replaced = asFile(collectedTags);
    await doReplace(dst, replaced.content, replaced.files);
    check('block tags, replace: the tag keeps its ID, the reference is rebuilt from the block', (await tagRefs(dst, E)) === 'bt-src', await tagRefs(dst, E));
    dst.close();

    const merge = await freshVault('block-tags-merge.db');
    await merge.execute("INSERT INTO tags (id, name, color) VALUES ('bt-here', 'ritual', '#3b82f6')");
    clearSavedBlocks();
    const merged = asFile(collectedTags);
    await doMerge(merge, merged.content, merged.files);
    const [copy] = await merge.select("SELECT id FROM entries WHERE title = 'Tagged'");
    check('block tags, merge: the block names the tag of the same name here, its reference with it; a tag it cannot place gives nothing',
      (await givenIn(merge, copy?.id)) === 'bt-here,bt-ghost' && (await tagRefs(merge, copy?.id)) === 'bt-here',
      [await givenIn(merge, copy?.id), await tagRefs(merge, copy?.id)]);
    check('block tags, merge: no second tag of the same name', (await merge.select("SELECT COUNT(*) AS n FROM tags WHERE lower(name) = 'ritual'"))[0].n === 1);

    await merge.execute("INSERT INTO tags (id, name, color) VALUES ('bt-other', 'Andere', '#f43f5e')"); // lang-ok
    const owners = await retagBlocks(merge, 'bt-here', 'bt-other');
    check('tag merge: the blocks that gave the tag give the other one, data and references alike',
      (await givenIn(merge, copy?.id)) === 'bt-other,bt-ghost' && (await tagRefs(merge, copy?.id)) === 'bt-other'
        && owners.length === 1 && owners[0].kind === 'entry' && owners[0].id === copy?.id, owners);
    await merge.batch([['DELETE FROM tags WHERE id = $1', ['bt-other']], ...dropBlockTagStatements(['bt-other'])]);
    check('a tag deleted for good: the blocks give it no more', (await tagRefs(merge, copy?.id)) === '');
    check('block tags: schema identical to the fresh vault', JSON.stringify(await readSchema(merge)) === JSON.stringify(schemaA));
    merge.close();
    src.close();
  }

  // ── "Filter and sort" taken into the copies of a custom block — only when asked: a count writes nothing ──
  {
    const copyOf = (id, definition) => `<section data-block="core.fields" data-block-id="${id}" data-block-config="${attr({
      elements: [{ id: 'lvl', kind: 'number', label: 'Stufe', uses: { info: true, panel: false, values: false } }], // lang-ok
      display: { readHideEmpty: true, readOnly: false }, definition,
    })}" data-block-data="${attr({ values: { lvl: 4 } })}"></section>`;
    const E = '7e000000-0000-4000-8000-000000000001';
    const db = await freshVault('definition-copies.db');
    clearSavedBlocks();
    await insertWithStack(db, 'entries', { id: E, title: 'Copies', created_at: now, updated_at: now }, '<p>a</p>' + copyOf('fc-a', 'def-x') + copyOf('fc-b', 'def-y'));
    await insertWithStack(db, 'templates', { id: 'tpl-copies', name: 'Copies', created_at: now, updated_at: now }, copyOf('fc-t', 'def-x'));
    const text = fieldFallbackText((key) => key);
    const rewrite = (block) => withCopyValueUses(block, 'def-x', new Map([['lvl', true]]), text);
    const valuesOn = async () => Object.fromEntries((await db.select("SELECT id, config FROM blocks WHERE type = 'core.fields' ORDER BY id"))
      .map((r) => [r.id, JSON.parse(r.config).elements[0].uses.values]));
    const counted = await rewriteBlocksOfType(db, 'core.fields', rewrite, { now, dryRun: true });
    const untouched = await valuesOn();
    check('copies: counting finds the copies of the definition in entries and templates and writes nothing',
      counted.blocks === 2 && untouched['fc-a'] === false && untouched['fc-t'] === false, { counted, untouched });
    const applied = await rewriteBlocksOfType(db, 'core.fields', rewrite, { now });
    const after = await valuesOn();
    check('copies: applied, the copies of the definition switch "Filter and sort" on, a copy of another one stays',
      applied.blocks === 2 && after['fc-a'] === true && after['fc-t'] === true && after['fc-b'] === false
        && applied.owners.map((o) => o.kind).sort().join() === 'entry,template', { applied, after });
    const [data] = await db.select("SELECT data FROM blocks WHERE id = 'fc-a'");
    check('copies: the copy keeps its value', JSON.parse(data.data).values.lvl === 4, data);
    check('copies: nothing left to apply afterwards', (await rewriteBlocksOfType(db, 'core.fields', rewrite, { now, dryRun: true })).blocks === 0);
    // An owner being edited is left alone and counted apart; a copy this version cannot read is never touched.
    const back = (block) => withCopyValueUses(block, 'def-x', new Map([['lvl', false]]), text);
    const skipping = await rewriteBlocksOfType(db, 'core.fields', back, { now, skip: (owner) => owner.kind === 'template' });
    const afterSkip = await valuesOn();
    check('copies: an owner being edited keeps its copy, counted as skipped',
      skipping.blocks === 1 && skipping.skipped === 1 && afterSkip['fc-a'] === false && afterSkip['fc-t'] === true, { skipping, afterSkip });
    await db.execute("UPDATE blocks SET version = 99 WHERE id = 'fc-t'");
    const newer = await rewriteBlocksOfType(db, 'core.fields', back, { now, dryRun: true });
    check('copies: a copy saved by a newer version is never rewritten', newer.blocks === 0 && newer.skipped === 0, newer);
    db.close();
  }
  delete globalThis.harnessIconFiles;
}

console.log('\n12. The raw backup: an open and a closed vault, replaced and merged\n');

{
  const { copyFileSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const savedName = (name) => `${createHash('sha256').update(`raw:${name}`).digest('hex')}.png`;
  const pic = (c) => `${c.repeat(64)}.png`;
  const RAW_SETTINGS = { version: 1, trash: { retentionDays: 7 } };

  /** A vault with an entry, a picture, a tag and a task — the source of both backups. */
  async function sourceVault(name, title) {
    const db = await freshVault(name);
    clearSavedBlocks();
    await insertWithStack(db, 'entries', { id: `${name}-e`, title, category_id: 'dreams', created_at: now, updated_at: now }, `<p>${title}</p><img src="${pic('9')}">`);
    await db.execute("INSERT INTO tags (id,name) VALUES ('raw-tag','Raw')");
    await db.batch(tagStatements('entry', `${name}-e`, ['raw-tag']));
    await db.execute(`INSERT INTO tasks (id,title,created_at,updated_at) VALUES ($1,'Task',$2,$2)`, [`${name}-t`, now]);
    return db;
  }

  /**
   * What importing a raw backup does with its database (`rawBackupContent`):
   * brought to this schema, read whole like a vault with the backup's
   * settings, its pictures stored under names of this vault.
   */
  async function readRaw(copyPath) {
    const copy = new HarnessDb(copyPath);
    try {
      await prepareRawDatabase(copy);
      const collected = await collectVaultContent(copy, FULL_BACKUP_OPTIONS, { settings: RAW_SETTINGS });
      return {
        content: collected.content,
        files: { images: new Map(collected.images.map((n) => [n, savedName(n)])), icons: new Map() },
      };
    } finally {
      copy.close();
    }
  }

  // Open: copied with `VACUUM INTO` while the vault stays open, as `raw_backup.rs` does.
  const open = await sourceVault('raw-open-src.db', 'While open');
  const openCopy = join(workDir, 'raw-open-copy.db');
  await open.execute(`VACUUM INTO '${openCopy.replace(/'/g, "''")}'`);
  // Written after the copy: not in the backup.
  await insertWithStack(open, 'entries', { id: 'later', title: 'Later', created_at: now, updated_at: now }, '<p>Later</p>');
  open.close();
  // Closed: the file as it lies.
  const closed = await sourceVault('raw-closed-src.db', 'While closed');
  const closedPath = join(workDir, 'raw-closed-src', 'raw-closed-src.db');
  closed.close();
  const closedCopy = join(workDir, 'raw-closed-copy.db');
  copyFileSync(closedPath, closedCopy);

  for (const [label, copyPath, id, title] of [
    ['an open vault', openCopy, 'raw-open-src.db-e', 'While open'],
    ['a closed vault', closedCopy, 'raw-closed-src.db-e', 'While closed'],
  ]) {
    const raw = await readRaw(copyPath);
    check(`raw backup of ${label}: read like a vault, with its settings`,
      raw.content.data.entries.some((r) => r.id === id) && raw.content.settings === RAW_SETTINGS
        && !raw.content.data.entries.some((r) => r.id === 'later'), raw.content.data.entries.map((r) => r.id));

    const replaced = await freshVault(`raw-replace-${label.split(' ')[1]}.db`);
    clearSavedBlocks();
    await doReplace(replaced, raw.content, raw.files);
    const [entry] = await replaced.select('SELECT title, category_id FROM entries WHERE id = $1', [id]);
    const stack = await stackOf(replaced, 'entry', id);
    check(`raw backup of ${label}, replaced: entry, category, tag, task and picture are back`,
      entry?.title === title && entry.category_id === 'dreams'
        && ((await readTagLinks(replaced, 'entry', [id])).get(id) ?? []).join() === 'raw-tag'
        && (await replaced.select('SELECT COUNT(*) AS n FROM tasks'))[0].n === 1
        && stack.includes(savedName(pic('9'))), { entry, stack });
    check(`raw backup of ${label}, replaced: schema identical to the fresh vault`,
      JSON.stringify(await readSchema(replaced)) === JSON.stringify(schemaA));
    const categoriesBefore = (await replaced.select('SELECT COUNT(*) AS n FROM categories'))[0].n;

    // Merged into the vault it was just restored to: a copy beside the original, no second category.
    clearSavedBlocks();
    const again = await readRaw(copyPath);
    await doMerge(replaced, again.content, again.files);
    const copies = await replaced.select('SELECT id, category_id FROM entries WHERE title = $1 AND id <> $2', [title, id]);
    check(`raw backup of ${label}, merged: a copy beside the original, in the same starter category`,
      copies.length === 1 && copies[0].category_id === 'dreams'
        && (await replaced.select('SELECT COUNT(*) AS n FROM entries WHERE id = $1', [id]))[0].n === 1
        && (await replaced.select('SELECT COUNT(*) AS n FROM categories'))[0].n === categoriesBefore, copies);
    replaced.close();
  }

  // What is no vault's database is refused before anything is written.
  const emptyPath = join(workDir, 'raw-empty.db');
  new HarnessDb(emptyPath).close();
  const empty = new HarnessDb(emptyPath);
  check('raw backup without a schema: refused, nothing created in it',
    await prepareRawDatabase(empty).then(() => false, () => true)
      && (await empty.select("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'"))[0].n === 0);
  empty.close();
  const newerPath = join(workDir, 'raw-newer.db');
  copyFileSync(closedPath, newerPath);
  const newer = new HarnessDb(newerPath);
  await newer.execute('INSERT INTO schema_version (version, name, applied_at) VALUES ($1, $2, $3)', [BASELINE_VERSION + 1, 'future', now]);
  check('raw backup from a newer app: refused', await prepareRawDatabase(newer).then(() => false, () => true));
  newer.close();
}

console.log('\n13. Mirrored constants\n');

{
  const read = (rel) => readFileSync(join(process.cwd(), rel), 'utf8');
  const imagesRs = read('src-tauri/src/images.rs');
  const imagesTs = read('src/lib/images.ts');
  const schemaTs = read('src/lib/schema.ts');
  const vaultRs = read('src-tauri/src/vault.rs');
  const vaultManagerTs = read('src/lib/vaultManager.ts');
  const tauriConf = read('src-tauri/tauri.conf.json');

  // Deliberately literal comparisons instead of parsed values: whoever changes one of these
  // constants should fail here and be forced to update the other
  // side too. A comment "Mirrors X in Y" does not achieve that.

  // The `.emerald` format: Rust checks the version and item count before any
  // picture is stored, the frontend writes and reads the same.
  const emeraldRs = read('src-tauri/src/emerald_file.rs');
  const manifestTs = read('src/lib/emerald/manifest.ts');
  check(
    '.emerald: Rust and the frontend name the same format version',
    emeraldRs.includes(`const FORMAT_VERSION: u64 = ${EMERALD_FORMAT_VERSION};`),
  );
  const maxItems = /const MAX_ITEMS: usize = (\d+);/.exec(emeraldRs)?.[1];
  const tsItems = /MANIFEST_LIMITS = \{ items: ([\d_]+),/.exec(manifestTs)?.[1]?.replace(/_/g, '');
  check('.emerald: Rust and the frontend allow the same number of items', !!maxItems && maxItems === tsItems, { maxItems, tsItems });
  // The start page offers what Rust accepts for "keep" — plus "all".
  const keepRs = /const KEEP_CHOICES: \[u32; \d+\] = \[([\d, ]+)\];/.exec(read('src-tauri/src/auto_backup.rs'))?.[1];
  const keepTs = /BACKUP_KEEP_OPTIONS = \[([\d, ]+), null\]/.exec(read('src/store/autoBackupStore.ts'))?.[1];
  check('automatic backup: Rust and the start page know the same retention choices', !!keepRs && keepRs === keepTs, { keepRs, keepTs });
  check(
    "automatic backup: the vault's own folder is called backups",
    read('src-tauri/src/vault.rs').includes('pub const BACKUP_SUBDIR: &str = "backups";'),
  );

  // The file name of a stored image is the boundary between the
  // URI scheme and the file system. If the checks drift apart,
  // one side accepts something the other rejects.
  check(
    'image extensions: images.rs knows the same six as schema.ts',
    imagesRs.includes('["png", "jpg", "jpeg", "gif", "webp", "svg"]') &&
      schemaTs.includes('(?:png|jpe?g|gif|webp|svg)')
  );
  check(
    'hash length in the file name is 64 on both sides',
    imagesRs.includes('stem.len() == 64') && schemaTs.includes('[0-9a-f]{64}')
  );

  // The database name builds the connection string on one side, the
  // guard in delete_vault_files on the other.
  check(
    'DB_FILE matches in vault.rs and vaultManager.ts',
    vaultRs.includes('pub const DB_FILE: &str = "emerald.db"') &&
      vaultManagerTs.includes("const DB_FILE = 'emerald.db'")
  );
  check(
    'the image folder is called images (Rust is the only source)',
    vaultRs.includes('pub const IMAGES_SUBDIR: &str = "images"')
  );
  // The icon folder appears as a folder in Rust and as the path under the scheme on both sides.
  const iconsTs = read('src/lib/icons.ts');
  check(
    'the icon folder is called icons, and the scheme serves it under /icons/ on both sides',
    vaultRs.includes('pub const ICONS_SUBDIR: &str = "icons"') && imagesRs.includes('strip_prefix("icons/")')
      && iconsTs.includes('/icons/${icon}')
  );
  check(
    'emerald-img: icons build their URL with the builder of the pictures (schemeUrl)',
    iconsTs.includes('schemeUrl(') && imagesTs.includes('export function schemeUrl')
  );

  // The scheme appears in three places: handler, URL construction and CSP. If one of the
  // two URL forms is missing in the CSP, exactly one platform breaks — and only
  // in the build for it.
  check(
    'emerald-img: handler and URL construction name the same scheme',
    imagesRs.includes('"emerald-img"') &&
      imagesTs.includes('emerald-img://localhost/') &&
      imagesTs.includes('http://emerald-img.localhost/')
  );
  check(
    'img-src allows both URL forms of the scheme',
    tauriConf.includes('emerald-img:') && tauriConf.includes('http://emerald-img.localhost')
  );
}

console.log('\n14. The link directory: every source, the kind of both ends, built anew from the content\n');

{
  const A = '14000000-0000-4000-8000-00000000000a';
  const B = '14000000-0000-4000-8000-00000000000b';
  const T = '14000000-0000-4000-8000-00000000000c';
  const T2 = '14000000-0000-4000-8000-00000000000d';
  const chip = (id, kind) => `<span data-type="internalLink" class="internal-link" data-id="${id}" data-target-kind="${kind}" data-label="X">X</span>`;
  const rowsOf = async (db) => (await db.select(
    'SELECT source_kind, source_id, target_kind, target_id, via FROM links ORDER BY source_id, target_id, via'))
    .map((r) => `${r.source_kind}:${r.source_id.slice(-1)}>${r.target_kind}:${r.target_id.slice(-1)}:${r.via}`).join(' ');
  const sourcesOf = async (db, kind, id) => (await linkSourcesOf(db, { kind, id })).map((s) => `${s.kind}:${s.id.slice(-1)}`).sort().join(' ');

  /** Entries A (text: chips to B and task T, and to itself), B; task T (description: chip to A), T2 (hand-set link to T). */
  const fill = async (db) => {
    await db.batch([
      ["INSERT INTO tasks (id,title,description,created_at,updated_at) VALUES ($1,'T',$2,$3,$3), ($4,'T2','',$3,$3)", [T, `<p>${chip(A, 'entry')} ${chip(T, 'task')}</p>`, now, T2]],
      ["INSERT INTO task_links (id,task_id,target_id,target_type) VALUES ('m1',$1,$2,'task')", [T2, T]],
    ]);
    await insertWithStack(db, 'entries', { id: A, title: 'A', created_at: now, updated_at: now }, `<p>${chip(B, 'entry')} ${chip(T, 'task')} ${chip(A, 'entry')}</p>`);
    // B: a link field of a block, to task T2 — the fourth source, through the field kind's own report.
    const config = JSON.stringify({ elements: [{ id: 'src', kind: 'link', label: 'Quelle' }] }).replace(/"/g, '&quot;'); // lang-ok
    const linkField = `<section data-block="core.fields" data-block-id="f1" data-block-config="${config}"><dl><dt>Quelle</dt><dd data-block-slot="el:src">${chip(T2, 'task')}</dd></dl></section>`; // lang-ok
    await insertWithStack(db, 'entries', { id: B, title: 'B', created_at: now, updated_at: now }, '<p>B</p>' + linkField);
    await db.batch([...taskLinkStatements(T, `<p>${chip(A, 'entry')} ${chip(T, 'task')}</p>`), ...taskLinkStatements(T2, '')]);
  };
  const expected = 'entry:a>entry:b:block entry:a>task:c:block entry:b>task:d:block task:c>entry:a:description task:d>task:c:manual';

  const db = await freshVault('link-directory.db');
  clearSavedBlocks();
  await fill(db);
  check('all sources are in the directory — text, link field, description, hand-set — each end with its kind, no link to itself',
    (await rowsOf(db)) === expected, await rowsOf(db));
  check('"Linked from" of a task: the entry linking to it and the task linking by hand',
    (await sourcesOf(db, 'task', T)) === 'entry:a task:d', await sourcesOf(db, 'task', T));
  check('"Linked from" of an entry: the entry and the task linking to it',
    (await sourcesOf(db, 'entry', A)) === 'task:c' && (await sourcesOf(db, 'entry', B)) === 'entry:a');
  const before = await rowsOf(db);
  await rebuildLinks(db);
  check('rebuilt from the content, the directory is the same', (await rowsOf(db)) === before, await rowsOf(db));
  await db.execute("DELETE FROM links");
  await rebuildLinks(db);
  check('emptied, it is rebuilt from the content alone', (await rowsOf(db)) === expected, await rowsOf(db));

  await db.execute('UPDATE entries SET deleted_at = $1 WHERE id = $2', [now, A]);
  check('a source in the trash links from nowhere', (await sourcesOf(db, 'entry', B)) === '' && (await sourcesOf(db, 'task', T)) === 'task:d');
  await db.execute('UPDATE entries SET deleted_at = NULL WHERE id = $1', [A]);
  check('restored, it links again', (await sourcesOf(db, 'entry', B)) === 'entry:a');
  await db.execute('UPDATE entries SET title = $1 WHERE id = $2', ['A neu', A]);
  check('a rename changes nothing: links go by ID', (await rowsOf(db)) === expected);

  // T2 was created in A: the entry links to it, whatever is written of the task afterwards.
  await db.execute("INSERT INTO task_links (id,task_id,target_id,target_type,incoming) VALUES ('m2',$1,$2,'entry',1)", [T2, A]);
  await rebuildLinks(db);
  await db.batch(taskLinkStatements(T2, ''));
  check('a task created in an entry: the entry links to it, once, and the task not to the entry',
    (await sourcesOf(db, 'task', T2)) === 'entry:a entry:b' && (await sourcesOf(db, 'entry', A)) === 'task:c'
      && (await rowsOf(db)).split(' ').filter((r) => r === 'entry:a>task:d:manual').length === 1, await rowsOf(db));
  await db.execute("DELETE FROM task_links WHERE id = 'm2'");

  await db.execute("DELETE FROM task_links WHERE id = 'm1'");
  check('a hand-set link taken out leaves the directory with it (CASCADE)', !(await rowsOf(db)).includes(':manual'));
  await db.execute('DELETE FROM tasks WHERE id = $1', [T]);
  check('a task deleted for good takes its description\'s links along', !(await rowsOf(db)).includes('task:c>'));
  await db.execute('DELETE FROM entries WHERE id = $1', [A]);
  check('an entry deleted for good takes its links along', !(await rowsOf(db)).includes('entry:a>'), await rowsOf(db));
  check('foreign_key_check empty', (await db.select('PRAGMA foreign_key_check')).length === 0);
  db.close();

  // A vault of an earlier 0.2.0 schema (v105–v107: views with one filter and a
  // fixed "All entries"; v108: entries with a cover image) is below the fresh
  // start now: refused, left as it was.
  for (const version of [105, 107, 108]) {
    const old = await freshVault(`refused-v${version}.db`);
    clearSavedBlocks();
    await fill(old);
    old.raw.exec(`DELETE FROM schema_version; INSERT INTO schema_version VALUES (${version}, 'baseline', '2026-12-01');`);
    const before = JSON.stringify(await readSchema(old));
    let refused = '';
    try { await runMigrations(old); } catch (err) { refused = String(err instanceof Error ? err.message : err); }
    check(`a v${version} vault is refused as outdated and left as it was`,
      refused.includes(VAULT_OUTDATED) && JSON.stringify(await readSchema(old)) === before
        && (await old.select('SELECT MAX(version) AS v FROM schema_version'))[0].v === version, refused);
    old.close();
  }
}

/* ------------------------------------------------------------------ */

baseline.close();

console.log('');

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:`);
  failures.forEach((f) => console.error(`  - ${f}`));
  console.error(`\nWorking directory for inspection: ${workDir}\n`);
  process.exit(1);
}

rmSync(workDir, { recursive: true, force: true });
console.log('All checks passed.\n');
