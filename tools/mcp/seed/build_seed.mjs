/**
 * Builds an emerald.db pre-filled with test data, headlessly.
 *
 * The schema is not reproduced here. It is taken from the app checkout this is
 * pointed at, by bundling that checkout's own `src/lib/schema.ts` and calling
 * the real `createSchema`, `seedBuiltins` and `seedBuiltinTemplates`. A checkout on a branch that
 * changed the schema therefore gets a seed for *its* schema, which a golden
 * .db committed to this repo could never do.
 *
 * The finished file is stamped at BASELINE_VERSION, so the app treats it as
 * current: no migration runs against it, and a checkout since the fresh start
 * of the schema refuses a vault stamped any lower as one of an older version.

 *
 * The bundling technique (esbuild + Tauri stubs + a node:sqlite adapter behind
 * the app's `Database` interface in src/lib/sqlite.ts) is lifted from the app's own
 * scripts/schema-check.mjs, which runs this way in CI.
 *
 *   node build_seed.mjs --checkout <dir> --out <emerald.db> [--fixture f.json]
 *                       [--locale en] [--verify] [--force]
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, mkdirSync, rmSync, existsSync, writeFileSync, readFileSync, readdirSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FIXTURE = join(HERE, 'fixture.json');
export const SEED_IMAGES = join(HERE, 'images');

/**
 * The pictures in seed/images, each with the name the vault stores it under:
 * the SHA-256 of its content and its extension, as the app names a copied
 * file in a vault without a key (`image_name` in images.rs). The fixture
 * names them as @@file(<file in seed/images>)@@; provision.mjs copies them.
 */
export function seedImageFiles() {
  if (!existsSync(SEED_IMAGES)) return [];
  return readdirSync(SEED_IMAGES).filter((f) => /\.(png|jpe?g|gif|webp|svg)$/i.test(f)).map((f) => {
    const source = join(SEED_IMAGES, f);
    const ext = f.split('.').pop().toLowerCase();
    return { key: f, source, name: `${createHash('sha256').update(readFileSync(source)).digest('hex')}.${ext}` };
  });
}

/* -- args ------------------------------------------------------------- */

export function parseArgs(argv) {
  const out = { fixture: join(HERE, 'fixture.json'), locale: 'en', verify: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--verify') out.verify = true;
    else if (a === '--force') out.force = true;
    else if (a.startsWith('--')) out[a.slice(2)] = argv[++i];
  }
  if (!out.checkout) throw new Error('--checkout <dir> is required');
  if (!out.out) throw new Error('--out <emerald.db> is required');
  out.checkout = resolve(out.checkout);
  out.out = resolve(out.out);
  return out;
}

/* -- node:sqlite behind the app's Database interface ------------------- */

/** The app writes $1 placeholders; node:sqlite binds SQLite's own ?1 form. */
function toIndexedPlaceholders(sql) {
  return sql.replace(/\$(\d+)/g, '?$1');
}

class HarnessDb {
  constructor(path) {
    this.raw = new DatabaseSync(path);
  }
  async execute(sql, params = []) {
    if (!params.length) {
      // exec() copes with PRAGMA and VACUUM; prepare().run() does not.
      this.raw.exec(sql);
      return { rowsAffected: 0 };
    }
    const info = this.raw.prepare(toIndexedPlaceholders(sql)).run(...params);
    return { rowsAffected: Number(info.changes ?? 0) };
  }
  async select(sql, params = []) {
    return this.raw.prepare(toIndexedPlaceholders(sql)).all(...params);
  }
  /** Like the app's `db_batch`: one transaction, all or nothing. */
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

/* -- bundling the checkout's schema ------------------------------------ */

const STUBS = {
  // vaultManager is only pulled in transitively; nothing here writes a vault.
  '@tauri-apps/api/core': `
    export async function invoke(cmd) {
      // The app opens databases through invoke('db_load', ...); here every
      // database is HarnessDb.
      if (String(cmd).startsWith('db_')) throw new Error(cmd + ' is not used in the seed builder');
      if (cmd === 'read_file') throw new Error('ENOENT (seed builder)');
      if (cmd === 'default_vault_dir' || cmd === 'new_vault_base_dir') return process.env.EMERALD_HARNESS_DIR;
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
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: STUBS[args.path], loader: 'js' }));
  },
};

async function loadAppModules(checkout, workDir) {
  // esbuild comes from the checkout's node_modules - the launcher runs
  // `npm install` in a fresh checkout before getting here.
  const require_ = createRequire(join(checkout, 'package.json'));
  const { build } = await import(pathToFileURL(require_.resolve('esbuild')).href);

  const src = checkout.replace(/\\/g, '/') + '/src/lib';
  const entry = join(workDir, 'entry.ts');
  writeFileSync(
    entry,
    `export { BASELINE_VERSION, TABLES, createSchema, seedBuiltins, checkIntegrity } from '${src}/schema';
     export { internalLinkChipHtml } from '${src}/internalLinkHtml';
     export { runMigrations } from '${src}/db';
     export { replaceOwnerBlocks } from '${src}/blockStore';
     export { rebuildLinks } from '${src}/linkDirectory';
     export { seedBuiltinTemplates } from '${src}/templateRows';`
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
  return import(pathToFileURL(bundlePath).href);
}

/* -- fixture ----------------------------------------------------------- */

/** Texts as the app would render them - starter category names, the names of
 *  the built-in templates and their fields - read from the checkout's own
 *  locale file rather than the i18n runtime. Takes a dotted key, as `t` does. */
function localeText(checkout, locale) {
  let messages = {};
  try {
    messages = JSON.parse(
      readFileSync(join(checkout, 'src', 'i18n', 'locales', `${locale}.json`), 'utf-8')
    );
  } catch {
    /* fall through to the key-derived name */
  }
  return (dottedKey) => {
    const value = dottedKey.split('.').reduce((acc, part) => (acc == null ? acc : acc[part]), messages);
    if (typeof value === 'string') return value;
    const leaf = dottedKey.split('.').pop() ?? dottedKey;
    return leaf.charAt(0).toUpperCase() + leaf.slice(1);
  };
}

const CHIP_RE = /@@chip\(([^,]+),([^,]+),([^)]*)\)@@/g;
const FILE_RE = /@@file\(([^)]+)\)@@/g;
let fileNames = null;

/** @@file(moon.png)@@ → the stored name of seed/images/moon.png. */
function expandFiles(value) {
  if (typeof value !== 'string' || !value.includes('@@file(')) return value;
  fileNames ??= new Map(seedImageFiles().map((f) => [f.key, f.name]));
  return value.replace(FILE_RE, (_, key) => {
    const name = fileNames.get(key.trim());
    if (!name) throw new Error(`fixture names a picture seed/images does not have: ${key}`);
    return name;
  });
}

function expandChips(value, chipHtml) {
  if (typeof value !== 'string' || !value.includes('@@chip(')) return value;
  return value.replace(CHIP_RE, (_, id, targetKind, label) =>
    chipHtml({ id: id.trim(), targetKind: targetKind.trim(), label: label.trim() })
  );
}

/** Columns a table actually has. Mirrors dbBackup.insertRows: a fixture key
 *  the schema no longer knows is dropped instead of failing the insert. */
function columnsOf(db, table) {
  return new Set(db.raw.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name));
}

/** Which owner kind a table's rows are, for their block rows. */
const BLOCK_OWNERS = { entries: 'entry', templates: 'template' };

/** Tags are link rows: the table and owner column for a row's `tags` list. */
const TAG_LINKS = {
  entries: ['entry_tags', 'entry_id'],
  templates: ['template_tags', 'template_id'],
  tasks: ['task_tags', 'task_id'],
  images: ['image_tags', 'image_id'],
};

async function insertRows(db, table, rows, chipHtml, report, app) {
  if (!rows?.length) return;
  const known = columnsOf(db, table);
  const dropped = new Set();
  // A block stack is no column but rows of `blocks`.
  const owner = BLOCK_OWNERS[table];
  const [linkTable, linkOwner] = TAG_LINKS[table] ?? [];
  const now = new Date().toISOString();
  for (const row of rows) {
    const cols = [];
    const values = [];
    for (const [key, raw] of Object.entries(row)) {
      if (key.startsWith('_')) continue;
      if (!known.has(key)) {
        dropped.add(key);
        continue;
      }
      cols.push(key);
      values.push(expandFiles(expandChips(raw, chipHtml)));
    }
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
    await db.execute(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`,
      values
    );
    if (owner && typeof row.content === 'string') {
      const content = expandFiles(expandChips(row.content, chipHtml));
      const plan = app.replaceOwnerBlocks({ kind: owner, id: row.id }, content, row.updated_at ?? now, { hasRows: false });
      for (const [query, params] of plan.statements) await db.execute(query, params ?? []);
    }
    if (linkTable && row.tags) {
      const tags = typeof row.tags === 'string' ? JSON.parse(row.tags) : row.tags;
      for (const tag of new Set(tags)) {
        await db.execute(`INSERT OR IGNORE INTO ${linkTable} (${linkOwner}, tag_id) SELECT $1, id FROM tags WHERE id = $2`, [row.id, tag]);
      }
    }
  }
  if (owner) dropped.delete('content');
  if (linkTable) dropped.delete('tags');
  report.counts[table] = (report.counts[table] ?? 0) + rows.length;
  if (dropped.size) report.dropped[table] = [...dropped];
}

/** Two passes: a subtask's parent may sit further down the fixture, and the
 *  self-referencing foreign key is checked at insert time. */
async function insertTasks(db, tasks, chipHtml, report, app) {
  await insertRows(db, 'tasks', tasks.map(({ parent_task_id, ...rest }) => rest), chipHtml, report, app);
  for (const task of tasks) {
    if (!task.parent_task_id) continue;
    await db.execute('UPDATE tasks SET parent_task_id = $1 WHERE id = $2', [
      task.parent_task_id, task.id,
    ]);
  }
}

/* -- readable fixture ids → UUIDs ---------------------------------------- */

const SEED_ID_RE = /seed-[a-z0-9]+(?:-[a-z0-9]+)*/g;

/** A stable UUID for a readable fixture id: SHA-1 of the name, laid out as a
 *  version 5 UUID. Stable, so a repro step that names an id stays valid
 *  across rebuilds. */
export function seedUuid(name) {
  const hex = createHash('sha1').update('emerald-seed:' + name).digest('hex').slice(0, 32).split('');
  hex[12] = '5';
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const h = hex.join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * The fixture names its rows `seed-entry-moon` and so on, which keeps it
 * readable. The app only follows internal links to UUIDs
 * (isValidLinkTarget in src/lib/internalLinkHtml.ts), so every id a fixture
 * row declares is replaced by its UUID here - in its own row and wherever it
 * is referenced: foreign keys, JSON id lists, @@chip() placeholders.
 * `_`-prefixed keys are comments and stay as they are. The
 * regex is greedy, so `seed-task-prep-candles` is never read as
 * `seed-task-prep`; a seed-like token that no row declares is left alone.
 */
export function withUuids(fixture) {
  const ids = new Map();
  for (const [key, rows] of Object.entries(fixture)) {
    if (key.startsWith('_') || !Array.isArray(rows)) continue;
    for (const row of rows) {
      if (typeof row?.id === 'string' && row.id.startsWith('seed-')) ids.set(row.id, seedUuid(row.id));
    }
  }
  const swap = (value) => {
    if (typeof value === 'string') return value.replace(SEED_ID_RE, (token) => ids.get(token) ?? token);
    if (Array.isArray(value)) return value.map(swap);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k.startsWith('_') ? v : swap(v)]));
    }
    return value;
  };
  return swap(fixture);
}

/**
 * Trashed rows are dated relative to the build, a day ago. A fixed date
 * would age past the vault's trash retention (30 days by default), and the
 * app purges such rows the moment it opens the vault - the trash would be
 * empty again. Their order among themselves is kept.
 */
export function withFreshTrash(fixture, now = Date.now()) {
  const dated = [];
  for (const [key, rows] of Object.entries(fixture)) {
    if (key.startsWith('_') || !Array.isArray(rows)) continue;
    for (const row of rows) if (row?.deleted_at) dated.push(row);
  }
  if (!dated.length) return fixture;
  const latest = Math.max(...dated.map((row) => Date.parse(row.deleted_at)));
  const shift = now - 24 * 60 * 60 * 1000 - latest;
  const fresh = (rows) => rows.map((row) =>
    row?.deleted_at ? { ...row, deleted_at: new Date(Date.parse(row.deleted_at) + shift).toISOString() } : row);
  return Object.fromEntries(Object.entries(fixture).map(([key, rows]) =>
    [key, !key.startsWith('_') && Array.isArray(rows) ? fresh(rows) : rows]));
}

/* -- views -------------------------------------------------------- */

/**
 * The views a fresh vault brings have random IDs; the fixture names them by
 * these keys, the app's seed gives each its line symbol.
 */
const SEED_VIEW_ICONS = {
  all: 'symbol:layout-list',
  journal: 'symbol:book-open',
  practice: 'symbol:wand-sparkles',
  knowledge: 'symbol:library',
};

/** Adds the fixture's own categories to the first section's filter of the seeded views (`view_categories`). */
async function fitViews(db, fixture) {
  for (const [savedView, categories] of Object.entries(fixture.view_categories ?? {})) {
    if (!categories.length) continue;
    const icon = SEED_VIEW_ICONS[savedView];
    const rows = icon ? await db.select('SELECT id, sections FROM views WHERE icon = $1', [icon]) : [];
    if (!rows.length) throw new Error(`fixture names a view the app does not seed: ${savedView}`);
    const sections = JSON.parse(rows[0].sections || '[]');
    const filter = sections[0]?.filter;
    if (!filter) throw new Error(`the seeded view ${savedView} has no section`);
    filter.categories = [...new Set([...(filter.categories ?? []), ...categories])];
    await db.execute('UPDATE views SET sections = $1 WHERE id = $2', [JSON.stringify(sections), rows[0].id]);
  }
}

/* -- build ------------------------------------------------------------- */

export async function buildSeed(opts) {
  if (existsSync(opts.out) && !opts.force) {
    throw new Error(`${opts.out} already exists (pass --force to replace it)`);
  }

  const workDir = mkdtempSync(join(tmpdir(), 'emerald-seed-'));
  // The staging database lives next to the output, not in workDir: Windows
  // keeps the file handle for a while after close(), and a workDir holding a
  // SQLite file cannot be removed reliably at the end. workDir therefore only
  // ever contains esbuild artefacts.
  mkdirSync(dirname(opts.out), { recursive: true });
  const stagingPath = join(dirname(opts.out), `.emerald-seed-${process.pid}.db`);
  let db = null;
  try {
    const app = await loadAppModules(opts.checkout, workDir);
    const fixture = withFreshTrash(withUuids(JSON.parse(readFileSync(opts.fixture, 'utf-8'))));

    db = new HarnessDb(stagingPath);
    // Match what the app opens with; a WAL sidecar would be left behind here.
    await db.execute('PRAGMA journal_mode = DELETE');
    await db.execute('PRAGMA foreign_keys = ON');

    await app.createSchema(db);
    // What a fresh vault of the app starts with (`runMigrations` in db.ts): the
    // categories and views, then the built-in templates, each the start
    // template of its category - without them a new sigil would start empty.
    const t = localeText(opts.checkout, opts.locale);
    await app.seedBuiltins(db, t);
    await app.seedBuiltinTemplates(db, t);

    const report = { counts: {}, dropped: {} };
    const chipHtml = app.internalLinkChipHtml;

    // TABLES order is dependency order: parents before children, and it has to
    // be followed exactly - task_links comes after tasks for a reason.
    // schema_version is stamped separately at the end.
    for (const table of app.TABLES) {
      if (table === 'schema_version') continue;
      if (table === 'tasks') {
        await insertTasks(db, fixture.tasks ?? [], chipHtml, report, app);
        continue;
      }
      await insertRows(db, table, fixture[table], chipHtml, report, app);
    }

    await fitViews(db, fixture);
    // The link directory from the rows, as after an import: the tasks and their
    // hand-set links went in as plain rows. A checkout without one has nothing to build.
    if (app.rebuildLinks) await app.rebuildLinks(db);

    await db.execute(
      'INSERT INTO schema_version (version, name, applied_at) VALUES ($1, $2, $3)',
      [app.BASELINE_VERSION, 'baseline', new Date().toISOString()]
    );

    const violations = db.raw.prepare('PRAGMA foreign_key_check').all();
    if (violations.length) {
      throw new Error('seed violates foreign keys: ' + JSON.stringify(violations));
    }
    const orphans = await app.checkIntegrity(db);
    db.close();
    db = null;

    if (opts.verify) await verifyNoMigrations(app, stagingPath);

    rmSync(opts.out, { force: true });
    renameSync(stagingPath, opts.out);

    return {
      out: opts.out,
      baseline_version: app.BASELINE_VERSION,
      counts: report.counts,
      dropped_columns: report.dropped,
      dangling_references: orphans.length,
      verified: opts.verify,
    };
  } finally {
    // Cleanup must never throw: it runs while a real error is unwinding, and
    // an EBUSY here would replace that error with a far less useful one. The
    // close is what makes the staging file removable in the first place.
    if (db) { try { db.close(); } catch { /* already closed */ } }
    discard(workDir, { recursive: true });
    discard(stagingPath); // only present when the build threw before the rename
  }
}

function discard(path, extra = {}) {
  try {
    rmSync(path, { force: true, maxRetries: 10, retryDelay: 100, ...extra });
  } catch (err) {
    console.error(`warning: could not remove ${path}: ${err.code ?? err.message}`);
  }
}

/**
 * The seed claims to be current. Prove it: runMigrations must apply nothing
 * and leave the version untouched. Run against the staging file itself - if a
 * migration did fire it would mutate it, but that is the failure we are
 * looking for and the file is discarded either way.
 */
async function verifyNoMigrations(app, stagingPath) {
  const probe = new HarnessDb(stagingPath);
  let before, after, version;
  try {
    before = probe.raw.prepare('SELECT COUNT(*) AS n FROM schema_version').get().n;
    await app.runMigrations(probe);
    after = probe.raw.prepare('SELECT COUNT(*) AS n FROM schema_version').get().n;
    version = probe.raw.prepare('SELECT MAX(version) AS v FROM schema_version').get().v;
  } finally {
    probe.close();
  }
  if (after !== before) {
    throw new Error(`seed is not at baseline: runMigrations applied ${after - before} migration(s)`);
  }
  if (version !== app.BASELINE_VERSION) {
    throw new Error(`seed stamped v${version}, expected v${app.BASELINE_VERSION}`);
  }
}

// Importable as a module (provision.mjs uses it) and runnable as a CLI.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await buildSeed(parseArgs(process.argv.slice(2)));
  console.log(JSON.stringify(result, null, 2));
}
