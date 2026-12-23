/**
 * Checks the converter's translation against the test data of every 0.1.x
 * release (`fixtures/<tag>/`): each vault, backup and `.emerald` file goes the
 * whole way — lifted to v31 by 0.1.3.6's own chain, translated, written as
 * a current vault or items file, and the vault imported into a fresh one as
 * add-vault does — and what arrives is compared with what was there.
 *
 * Runs against `node:sqlite` like `scripts/schema-check.mjs`; the fixtures are
 * only read (a vault is copied first, and its bytes are compared afterwards).
 *
 *   npm run check:legacy
 */
import { build } from 'esbuild';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../..', import.meta.url)).replace(/\\/g, '/').replace(/\/$/, '');
const fixtures = join(here, 'fixtures');
const workDir = mkdtempSync(join(tmpdir(), 'emerald-legacy-'));

/* ------------------------------------------------------------------ *
 * node:sqlite behind the interface of src/lib/sqlite.ts (as schema-check)
 * ------------------------------------------------------------------ */

const toIndexedPlaceholders = (sql) => sql.replace(/\$(\d+)/g, '?$1');

class HarnessDb {
  constructor(path) {
    this.raw = new DatabaseSync(path);
  }
  async execute(sql, params = []) {
    if (!params.length) {
      this.raw.exec(sql);
      return { rowsAffected: 0 };
    }
    const info = this.raw.prepare(toIndexedPlaceholders(sql)).run(...params);
    return { rowsAffected: Number(info.changes ?? 0) };
  }
  async select(sql, params = []) {
    return this.raw.prepare(toIndexedPlaceholders(sql)).all(...params);
  }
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
 * The bundle — Tauri's modules do not exist in node
 * ------------------------------------------------------------------ */

const STUBS = {
  '@tauri-apps/api/core': `
    export async function invoke(cmd) {
      if (String(cmd).startsWith('db_')) throw new Error(cmd + ' is not used in the harness');
      if (cmd === 'read_file') throw new Error('ENOENT (Harness)');
      if (cmd === 'list_image_files' || cmd === 'list_icon_files') return [];
      return undefined;
    }
    export function convertFileSrc(path) { return 'asset://localhost/' + encodeURIComponent(path); }`,
  '@tauri-apps/api/path': `export async function appDataDir() { return process.env.EMERALD_HARNESS_DIR; }`,
};
const stubPlugin = {
  name: 'tauri-stubs',
  setup(b) {
    const filter = new RegExp(`^(${Object.keys(STUBS).map((k) => k.replace(/[/@-]/g, '\\$&')).join('|')})$`);
    b.onResolve({ filter }, (args) => ({ path: args.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: STUBS[args.path], loader: 'js' }));
  },
};

const lc = `${root}/src/legacyConverter`;
const entry = join(workDir, 'entry.ts');
writeFileSync(entry, `
  export { liftToV31 } from '${lc}/oldSchema';
  export { createPictureResolver } from '${lc}/pictures';
  export { translate } from '${lc}/translate';
  export { buildVaultContent } from '${lc}/output/vaultFile';
  export { buildItemsManifest } from '${lc}/output/itemsFile';
  export { intakeBackup } from '${lc}/intake/backup';
  export { LegacyNotice } from '${lc}/notice';
  export { canUse } from '${root}/src/lib/blocks/fields';
  export { intakeEmeraldFile } from '${lc}/intake/emeraldFile';
  export { runMigrations } from '${root}/src/lib/db';
  export { doMerge, doReplace, vaultContentOf, vaultManifestOf } from '${root}/src/lib/dbBackup';
  export { parseManifest } from '${root}/src/lib/emerald/manifest';
  export { fromBlockRow } from '${root}/src/lib/blocks/blockRows';
  export { blockReadState } from '${root}/src/lib/blocks/blockTypes';
  export { parseBlocks } from '${root}/src/lib/blocks/blockHtml';
  export { extractInternalLinks } from '${root}/src/lib/internalLinkHtml';
  export { clearSavedBlocks } from '${root}/src/lib/blockStore';
  export { invalidateVaultCache } from '${root}/src/lib/vaultManager';
  export { BUILTIN_TEMPLATE_IDS } from '${root}/src/lib/blocks/templates';
  export { default as i18n } from '${root}/src/i18n';
`);
const bundlePath = join(workDir, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: bundlePath, plugins: [stubPlugin], logLevel: 'warning' });

// What the bundle touches of a browser: i18n reads the stored language, the
// full-text extraction pulls in DOMParser (never called on this path).
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.DOMParser ??= class {
  parseFromString() {
    throw new Error('DOMParser is not supported in the legacy harness');
  }
};
process.env.EMERALD_HARNESS_DIR = workDir;

const lib = await import(pathToFileURL(bundlePath).href);
const LANGUAGE = 'de';
/** The due date of the fixtures' task (2026-05-12) and the priorities as the converter writes them. */
const DUE_LINE = 'Fällig: 12. Mai 2026'; // lang-ok
const PRIORITY = { high: 'Priorität: Hoch', medium: 'Priorität: Mittel', low: 'Priorität: Niedrig' }; // lang-ok
await lib.i18n.changeLanguage(LANGUAGE);

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

let failures = 0;
const problems = [];
function check(label, ok, detail) {
  if (ok) return true;
  failures++;
  problems.push(`  ✗ ${label}${detail === undefined ? '' : `\n      ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 600)}`}`);
  return false;
}

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
let dbCount = 0;
function freshDb(name) {
  const dir = join(workDir, `${++dbCount}-${name}`);
  mkdirSync(dir, { recursive: true });
  process.env.EMERALD_HARNESS_DIR = dir;
  lib.invalidateVaultCache();
  return new HarnessDb(join(dir, 'db.sqlite'));
}

/** The old pictures through a folder, as `appIo.ts` reaches them through Rust; icons are not shrunk here. */
function folderPictureIO(folder, embedded = new Map()) {
  const files = folder && existsSync(folder) ? new Set(readdirSync(folder)) : new Set();
  return {
    async present(names) {
      return new Set(names.filter((n) => files.has(n)));
    },
    async read(name) {
      if (!files.has(name)) return null;
      const ext = name.split('.').pop();
      const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext === 'svg' ? 'svg+xml' : ext}`;
      return `data:${mime};base64,${readFileSync(join(folder, name)).toString('base64')}`;
    },
    embedded,
    shrinkIcon: async (dataUrl) => dataUrl,
  };
}

const count = async (db, sql, params = []) => Number((await db.select(sql, params))[0]?.n ?? 0);

/**
 * What the lifted old database says should arrive — counted by SQL of its
 * own, not by the translation's code.
 */
async function expectationsOf(old) {
  const ids = new Set();
  for (const table of ['journal_entries', 'wiki_articles', 'operations', 'creations', 'altars']) {
    for (const { id } of await old.select(`SELECT id FROM ${table}`)) ids.add(id);
  }
  const altars = await count(old, 'SELECT COUNT(*) AS n FROM altars');
  const homeless = await count(old, 'SELECT COUNT(*) AS n FROM altar_placements WHERE altar_id IS NULL OR altar_id NOT IN (SELECT id FROM altars)');
  const entries = ids.size + (altars === 0 && homeless > 0 ? 1 : 0);
  const journal = await count(old, "SELECT COUNT(*) AS n FROM journal_entries WHERE COALESCE(TRIM(moon_phase), '') <> ''");
  const status = await count(old, "SELECT COUNT(*) AS n FROM operations WHERE is_active = 0 OR COALESCE(TRIM(end_date), '') <> '' OR COALESCE(TRIM(version), '') <> ''");
  const sigilsAtLeast = await count(old, "SELECT COUNT(*) AS n FROM operations WHERE category_id = 'sigils'")
    + await count(old, 'SELECT COUNT(*) AS n FROM creations WHERE id NOT IN (SELECT id FROM operations)');
  // What the old sidebar showed becomes fields: custom properties, mood, the
  // journal fields and links (to live targets), an operation's or creation's notes.
  const live = (table) => `SELECT id FROM ${table} WHERE deleted_at IS NULL`;
  const withFields = await count(old, `SELECT COUNT(*) AS n FROM (
      SELECT entry_id FROM custom_properties
      UNION SELECT id FROM journal_entries WHERE COALESCE(TRIM(mood), '') <> ''
        OR paradigm_id IN (${live('wiki_articles')})
        OR (COALESCE(is_bannung, 0) <> 0 AND COALESCE(bannung_type_wiki_id, '') = '') OR bannung_type_wiki_id IN (${live('wiki_articles')})
        OR (COALESCE(is_meditation, 0) <> 0 AND COALESCE(meditation_type_wiki_id, '') = '') OR meditation_type_wiki_id IN (${live('wiki_articles')})
        OR ((COALESCE(is_meditation, 0) <> 0 OR COALESCE(meditation_type_wiki_id, '') <> '') AND COALESCE(TRIM(meditation_duration), '') <> '')
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(linked_operation_ids) THEN linked_operation_ids ELSE '[]' END) j WHERE j.value IN (${live('operations')}))
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(linked_wiki_ids) THEN linked_wiki_ids ELSE '[]' END) j
          WHERE j.value IN (SELECT id FROM wiki_articles WHERE deleted_at IS NULL AND COALESCE(category, '') <> 'paradigm'))
      UNION SELECT id FROM operations WHERE COALESCE(TRIM(description), '') <> ''
      UNION SELECT id FROM creations WHERE COALESCE(TRIM(description), '') <> '')`);
  const oldTasks = await old.select('SELECT id, title, parent_task_id, priority, due_date, completed, category_id, deleted_at FROM tasks');
  const taskById = new Map(oldTasks.map((t) => [t.id, t]));
  const parentOf = (t) => (t.parent_task_id !== t.id ? taskById.get(t.parent_task_id) : undefined);
  // A subtask is a row of its task's description (the fixtures have none in the trash without its task).
  const isRow = (t) => !!parentOf(t);
  const homeOf = (t) => (isRow(t) ? homeOf(parentOf(t)) : t);
  const allIds = [...ids];
  const taskLinks = new Set((await old.select('SELECT DISTINCT task_id, target_id FROM task_links WHERE task_id IN (SELECT id FROM tasks)'))
    .filter((l) => ids.has(l.target_id)).map((l) => `${homeOf(taskById.get(l.task_id)).id}>${l.target_id}`)).size;
  const routines = await count(old, 'SELECT COUNT(*) AS n FROM routines');
  // Every old category stays one: only a row whose category is gone arrives without one.
  const uncategorized = await count(old, `SELECT COUNT(*) AS n FROM (
      SELECT id FROM wiki_articles WHERE category IS NULL OR category NOT IN (SELECT id FROM wiki_categories)
      UNION SELECT id FROM operations WHERE category_id IS NULL OR category_id NOT IN (SELECT id FROM operation_categories))`);
  const taskCategories = new Set((await old.select('SELECT id FROM task_categories')).map((c) => c.id));
  const uncategorizedTasks = oldTasks.filter((t) => !isRow(t) && !taskCategories.has(t.category_id)).length;
  const tagNames = (await old.select('SELECT name FROM tags')).map((t) => t.name.trim().toLowerCase());
  // Every old category of its own name, used or empty, with one of the old emoji of that name.
  const ownCategories = new Map();
  for (const table of ['wiki_categories', 'operation_categories', 'task_categories']) {
    const builtin = table === 'task_categories' ? '0' : "COALESCE(is_builtin, 0) OR id = 'other'";
    for (const row of await old.select(`SELECT name, emoji FROM ${table} WHERE NOT (${builtin})`)) {
      const key = String(row.name ?? '').trim().toLowerCase();
      if (!key) continue;
      if (!ownCategories.has(key)) ownCategories.set(key, new Set());
      ownCategories.get(key).add(String(row.emoji ?? '') || '📁');
    }
  }
  return { ownCategories, uncategorized, uncategorizedTasks, entries, journal, altars: altars || (homeless > 0 ? 1 : 0), status, sigilsAtLeast, withFields, tasks: oldTasks.filter((t) => !isRow(t)).length, oldTasks: oldTasks.map((t) => ({ ...t, isRow: isRow(t), home: homeOf(t).id })), taskLinks, routines, tagNames, allIds };
}

/** The blocks of a vault, read back as the app reads them. */
async function blocksOf(db) {
  return (await db.select('SELECT * FROM blocks ORDER BY entry_id, template_id, position')).map((row) => ({ owner: row.entry_id ?? row.template_id, block: lib.fromBlockRow(row) }));
}

/** Checks of one converted vault: `dst` is the vault the converted file was imported into. */
async function checkVault(label, dst, expected, model, resolver, collected) {
  const r = { label };
  r.entries = await count(dst, 'SELECT COUNT(*) AS n FROM entries');
  r.tags = await count(dst, 'SELECT COUNT(*) AS n FROM tags');
  r.tasks = await count(dst, 'SELECT COUNT(*) AS n FROM tasks');
  r.links = await count(dst, 'SELECT COUNT(*) AS n FROM task_links');
  r.templates = await count(dst, 'SELECT COUNT(*) AS n FROM templates');
  r.pictures = resolver.images.size;
  r.icons = resolver.icons.size;
  r.missing = resolver.missing.length;

  check(`${label}: entries`, r.entries === expected.entries, { got: r.entries, expected: expected.entries });
  const noCategory = await count(dst, 'SELECT COUNT(*) AS n FROM entries WHERE category_id IS NULL');
  check(`${label}: only entries whose old category is gone have none`, noCategory === expected.uncategorized, { got: noCategory, expected: expected.uncategorized });
  const noCategoryTasks = await count(dst, 'SELECT COUNT(*) AS n FROM tasks WHERE category_id IS NULL');
  check(`${label}: only tasks whose old category is gone have none`, noCategoryTasks === expected.uncategorizedTasks, { got: noCategoryTasks, expected: expected.uncategorizedTasks });
  check(`${label}: tags`, r.tags === model.tags.length, { got: r.tags, model: model.tags.length });
  const names = new Set((await dst.select('SELECT name FROM tags')).map((t) => t.name.trim().toLowerCase()));
  check(`${label}: every old tag arrives`, expected.tagNames.every((n) => names.has(n)), { missing: expected.tagNames.filter((n) => !names.has(n)) });
  check(`${label}: tasks`, r.tasks === expected.tasks, { got: r.tasks, expected: expected.tasks });
  check(`${label}: task links`, r.links === expected.taskLinks, { got: r.links, expected: expected.taskLinks });
  const descriptions = new Map((await dst.select('SELECT id, description FROM tasks')).map((t) => [t.id, t.description]));
  const lostFields = expected.oldTasks.filter((t) => {
    const text = descriptions.get(t.home) ?? '';
    const says = [...(String(t.due_date ?? '').trim() ? [DUE_LINE] : []), ...(t.priority ? [PRIORITY[t.priority] ?? t.priority] : [])];
    return !(t.isRow
      ? text.includes(`data-checked="${!!t.completed}"`) && text.includes(`<p>${[t.title, says.join(' · ')].filter(Boolean).join(' – ')}</p>`)
      : text.startsWith(says.map((line) => `<p>${line}</p>`).join('')));
  });
  check(`${label}: due date, priority and subtasks of every old task stand in the descriptions`, lostFields.length === 0, JSON.stringify({ lostFields, got: [...descriptions] }));
  const templates = expected.routines + lib.BUILTIN_TEMPLATE_IDS.length;
  check(`${label}: templates (routines + built-ins)`, r.templates === templates, { got: r.templates, expected: templates });

  check(`${label}: no picture missing`, r.missing === 0, resolver.missing);
  const known = new Set([...resolver.images.keys()]);
  check(`${label}: every picture of the file has its bytes`, collected.images.every((n) => known.has(n)), collected.images.filter((n) => !known.has(n)));
  check(`${label}: every icon of the file has its bytes`, collected.icons.every((n) => resolver.icons.has(n)), collected.icons);
  const files = new Set((await dst.select('SELECT file FROM images')).map((i) => i.file));
  check(`${label}: the library's pictures are in "Images"`, model.images.every((i) => files.has(i.file)), { model: model.images.map((i) => i.file), got: [...files] });

  const categoryRows = await dst.select('SELECT name, emoji FROM categories');
  const emojiOf = new Map(categoryRows.map((c) => [c.name.trim().toLowerCase(), c.emoji]));
  const lost = [...expected.ownCategories].filter(([key, emojis]) => !emojis.has(emojiOf.get(key)));
  check(`${label}: every old category arrives, empty or not, with its old emoji`, lost.length === 0,
    lost.map(([key, emojis]) => `${key}: ${emojiOf.get(key) ?? 'missing'} not in ${[...emojis].join(' ')}`));

  const numbers = (await dst.select('SELECT entry_number AS n FROM entries ORDER BY entry_number')).map((row) => row.n);
  check(`${label}: entry numbers 1..n, each once`, numbers.every((n, i) => n === i + 1), numbers);

  const blocks = await blocksOf(dst);
  const unreadable = blocks.filter(({ block }) => lib.blockReadState(block) !== 'readable');
  r.broken = unreadable.length;
  check(`${label}: every block readable`, unreadable.length === 0, unreadable.map(({ block }) => `${block.type} ${lib.blockReadState(block)}`));
  const entryIds = new Set((await dst.select('SELECT id FROM entries')).map((e) => e.id));
  const ofType = (type) => blocks.filter(({ owner, block }) => entryIds.has(owner) && block.type === type);
  check(`${label}: a moon block per journal entry with a moon phase`, ofType('core.moon').length === expected.journal, { got: ofType('core.moon').length, expected: expected.journal });
  check(`${label}: an altar block per altar`, ofType('core.altar').length === expected.altars, { got: ofType('core.altar').length, expected: expected.altars });
  check(`${label}: a status block per operation with a status`,
    blocks.filter(({ block }) => block.type === 'core.fields' && (block.attrs['data-block-config'] ?? '').includes('"definition":"core-status"')).length === expected.status);
  check(`${label}: a sigil block at least per sigil and creation`, ofType('core.sigil').length >= expected.sigilsAtLeast, { got: ofType('core.sigil').length, expected: expected.sigilsAtLeast });
  const fieldOwners = new Set(blocks.filter(({ owner, block }) => entryIds.has(owner) && block.type === 'core.fields' && !(block.attrs['data-block-config'] ?? '').includes('core-status')).map(({ owner }) => owner));
  check(`${label}: a fields block per entry whose old sidebar showed fields`, fieldOwners.size === expected.withFields, { got: fieldOwners.size, expected: expected.withFields });

  // What the old sidebar showed comes first: no other block of a converted entry before a fields block.
  const fieldsAfterOther = [];
  for (const owner of fieldOwners) {
    const own = blocks.filter((b) => b.owner === owner).map(({ block }) => block.type);
    if (own.lastIndexOf('core.fields') >= own.findIndex((t) => t !== 'core.fields') && own.some((t) => t !== 'core.fields')) fieldsAfterOther.push(owner);
  }
  check(`${label}: the old sidebar's blocks first in the entry`, fieldsAfterOther.length === 0, fieldsAfterOther);

  // The old sidebar's fields: in the text only, never in the properties; the kind's value use kept.
  const fieldElements = blocks.filter(({ owner, block }) => entryIds.has(owner) && block.type === 'core.fields')
    .flatMap(({ block }) => JSON.parse(block.attrs['data-block-config'] ?? '{}').elements ?? []);
  check(`${label}: no converted field shows in the properties`, fieldElements.every((e) => e.uses?.panel !== true), fieldElements.filter((e) => e.uses?.panel).map((e) => e.label));
  const valueKinds = fieldElements.filter((e) => lib.canUse(e.kind, 'values'));
  check(`${label}: converted fields keep their value use`, valueKinds.every((e) => e.uses?.values === true),
    valueKinds.filter((e) => e.uses?.values !== true).map((e) => `${e.label} (${e.kind})`));

  const dead = [];
  for (const { owner, block } of blocks) {
    for (const link of lib.extractInternalLinks(block.html)) {
      if (link.targetKind === 'entry' && !entryIds.has(link.id)) dead.push(`${owner} → ${link.id}`);
    }
  }
  check(`${label}: links in the text point at entries`, dead.length === 0, dead);
  check(`${label}: no chip keeps the old entry type`, !blocks.some(({ block }) => block.html.includes('data-entry-type')));
  check(`${label}: no old path left in the content`, !blocks.some(({ block }) => /com\.emerald\.magical-journal/.test(block.html + JSON.stringify(block.attrs))));
  return r;
}

/** Translates a filled old database into a vault, imports it into a fresh one and checks it. */
async function convertVault(label, old, io) {
  const expected = await expectationsOf(old);
  const resolver = lib.createPictureResolver(io);
  const model = await lib.translate(old, resolver, LANGUAGE);
  const target = freshDb('target');
  const collected = await lib.buildVaultContent(model, target, lib.i18n.t);
  // Also as an `.emerald`: the import window would take the same model as items.
  lib.buildItemsManifest(model);
  // Into a fresh vault as add-vault does: the manifest through JSON, the files under their names.
  const dst = freshDb('dst');
  await lib.runMigrations(dst);
  lib.clearSavedBlocks();
  const content = lib.vaultContentOf(JSON.stringify(lib.vaultManifestOf({ ...collected.content, converted: true })));
  await lib.doReplace(dst, content, {
    images: new Map(collected.images.map((n) => [n, n])),
    icons: new Map(collected.icons.map((n) => [n, n])),
  });
  const result = await checkVault(label, dst, expected, model, resolver, collected);

  // Merged into a vault of the user's: the empty old categories come along,
  // a starter the user trashed stays in the trash, local emoji stay.
  const mine = freshDb('mine');
  await lib.runMigrations(mine);
  await mine.execute("UPDATE categories SET deleted_at='2026-01-01T00:00:00.000Z' WHERE id='dreams'");
  await mine.execute("UPDATE categories SET emoji='🧪' WHERE id='ritual'");
  lib.clearSavedBlocks();
  await lib.doMerge(mine, content, {
    images: new Map(collected.images.map((n) => [n, n])),
    icons: new Map(collected.icons.map((n) => [n, n])),
  });
  const [dreams] = await mine.select("SELECT deleted_at FROM categories WHERE id='dreams'");
  check(`${label}: a merge leaves a trashed starter in the trash`, dreams?.deleted_at != null);
  const [ritual] = await mine.select("SELECT emoji FROM categories WHERE id='ritual'");
  check(`${label}: a merge keeps the vault's own emoji`, ritual?.emoji === '🧪', ritual);
  const mineKeys = new Set((await mine.select('SELECT name FROM categories')).map((c) => c.name.trim().toLowerCase()));
  const missing = [...expected.ownCategories.keys()].filter((key) => !mineKeys.has(key));
  check(`${label}: a merge brings every old category, empty or not`, missing.length === 0, missing);
  mine.close();

  target.close();
  dst.close();
  return result;
}

/* ------------------------------------------------------------------ *
 * Per release
 * ------------------------------------------------------------------ */

const manifest = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8'));
const rows = [];

// Named releases only, to split the run: `npm run check:legacy -- v0.1.0 v0.1.1`.
const only = process.argv.slice(2);
for (const tag of Object.keys(manifest).filter((t) => !only.length || only.includes(t))) {
  const dir = join(fixtures, tag);
  const images = join(dir, 'images');
  try {
    // The vault: a copy, lifted; the fixture's bytes stay as they were.
    const vault = join(dir, 'vault.sqlite');
    const before = sha256(vault);
    const copyDir = join(workDir, `${tag}-vault`);
    mkdirSync(copyDir, { recursive: true });
    copyFileSync(vault, join(copyDir, 'vault.sqlite'));
    const old = new HarnessDb(join(copyDir, 'vault.sqlite'));
    await lib.liftToV31(old);
    rows.push(await convertVault(`${tag} vault`, old, folderPictureIO(images)));
    old.close();
    check(`${tag}: the fixture vault is unchanged`, sha256(vault) === before);

    // The backup: its own pictures only — no images folder to fall back on.
    const backupPath = join(dir, 'backup.emeralddb');
    const backupOld = freshDb('backup-old');
    const embedded = await lib.intakeBackup(readFileSync(backupPath, 'utf8'), backupOld);
    rows.push(await convertVault(`${tag} backup`, backupOld, folderPictureIO(null, embedded)));
    backupOld.close();

    // The `.emerald` files: as items, with their own pictures.
    for (const file of manifest[tag].emeraldFiles ?? []) {
      const label = `${tag} ${file}`;
      const fileOld = freshDb('file-old');
      const fileEmbedded = await lib.intakeEmeraldFile(readFileSync(join(dir, file), 'utf8'), fileOld);
      const resolver = lib.createPictureResolver(folderPictureIO(null, fileEmbedded));
      const model = await lib.translate(fileOld, resolver, LANGUAGE);
      const items = lib.buildItemsManifest(model);
      const parsed = lib.parseManifest(JSON.stringify(items));
      const blocks = items.items.flatMap((item) => item.blocks.map(lib.fromBlockRow));
      const unreadable = blocks.filter((b) => lib.blockReadState(b) !== 'readable');
      check(`${label}: the import reads the file`, typeof parsed !== 'string', parsed);
      check(`${label}: one entry`, items.items.length === 1, items.items.map((i) => i.title));
      check(`${label}: every block readable`, unreadable.length === 0, unreadable.map((b) => b.type));
      check(`${label}: no picture missing`, resolver.missing.length === 0, resolver.missing);
      check(`${label}: no chip keeps the old entry type`, !blocks.some((b) => b.html.includes('data-entry-type')));
      rows.push({
        label, entries: items.items.length, tags: model.tags.length, tasks: 0, links: items.links.length, templates: 0,
        pictures: resolver.images.size, icons: resolver.icons.size, missing: resolver.missing.length, broken: unreadable.length,
      });
      fileOld.close();
    }
  } catch (err) {
    check(`${tag}: runs through`, false, err?.stack ?? String(err));
  }
}

/* ------------------------------------------------------------------ *
 * The app's other old test files (`tools/mcp/seed/imports/`)
 * ------------------------------------------------------------------ */

// `altar-v1.emerald` is in 0.1.x's own format (version '1'): converted like
// the release files. The backups "v12"/"v13" and `entry-v2-sigils.emerald`
// carry format versions of unreleased 0.2.0 development builds, which no
// GitHub release ever wrote: the converter refuses them with its notice.
const seedImports = join(root, 'tools', 'mcp', 'seed', 'imports');
{
  const fileOld = freshDb('seed-altar');
  try {
    const embedded = await lib.intakeEmeraldFile(readFileSync(join(seedImports, 'altar-v1.emerald'), 'utf8'), fileOld);
    const resolver = lib.createPictureResolver(folderPictureIO(null, embedded));
    const items = lib.buildItemsManifest(await lib.translate(fileOld, resolver, LANGUAGE));
    const parsed = lib.parseManifest(JSON.stringify(items));
    check('seed altar-v1.emerald: converted and read by the import', typeof parsed !== 'string' && items.items.length === 1, parsed);
    check('seed altar-v1.emerald: no picture missing', resolver.missing.length === 0, resolver.missing);
  } catch (err) {
    check('seed altar-v1.emerald: converted', false, err?.stack ?? String(err));
  }
  fileOld.close();
}
// The backups with the test-build notice; the `.emerald` gets it from the import (Rust's old-format answer).
for (const [file, intake, notice] of [
  ['backup-v12-altars.emeralddb', lib.intakeBackup, 'emeraldImport.oldVersion'],
  ['backup-v13-pre-rebuild.emeralddb', lib.intakeBackup, 'emeraldImport.oldVersion'],
  ['entry-v2-sigils.emerald', lib.intakeEmeraldFile, 'legacyConverter.notLegacy'],
]) {
  const db = freshDb('seed-refused');
  let refused = null;
  try {
    await intake(readFileSync(join(seedImports, file), 'utf8'), db);
  } catch (err) {
    refused = err;
  }
  check(`seed ${file}: refused (not from a release) with ${notice}`, refused instanceof lib.LegacyNotice && refused.message === lib.i18n.t(notice), refused?.message ?? 'accepted');
  db.close();
}

/* ------------------------------------------------------------------ *
 * Report
 * ------------------------------------------------------------------ */

const columns = ['label', 'entries', 'tags', 'tasks', 'links', 'templates', 'pictures', 'icons', 'missing', 'broken'];
const widths = columns.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? '').length)));
const line = (values) => values.map((v, i) => (i === 0 ? String(v).padEnd(widths[i]) : String(v).padStart(widths[i]))).join('  ');
console.log(line(columns));
for (const r of rows) console.log(line(columns.map((c) => r[c] ?? '')));

// On Windows a scratch database can still be held for a moment: the result counts, not the sweep.
try {
  rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
} catch (err) {
  console.warn(`(scratch folder left behind: ${err.code ?? err.message})`);
}
if (failures) {
  console.log(`\n${failures} check(s) failed:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('\nAll legacy conversions pass.');
