#!/usr/bin/env node
/**
 * Builds the converter's test data — one set per GitHub release of Emerald
 * 0.1.x — from each release's OWN code.
 *
 * For every release tag it extracts that release's `src/` into a temp folder
 * outside the repository, bundles a small driver with esbuild against shims
 * for Tauri (SQL over `node:sqlite`, `invoke`, dialogs, paths), and lets the
 * release's own code do the work:
 *
 *   - its `getDb()` creates and migrates the vault database   → vault.sqlite
 *   - sample content goes in as raw SQL, filtered against the release's
 *     columns (`PRAGMA table_info`), images through the release's
 *     `save_image` naming (SHA-256 of the bytes)                → images/
 *   - its `exportDatabase()` writes the backup                 → backup.emeralddb
 *   - its `exportAsEmerald()` writes entry / wiki / operation
 *     and, where the release can, altar files                  → *.emerald
 *
 * Output goes only to `src/legacyConverter/fixtures/<tag>/`. Re-runnable and
 * deterministic: fixed ids, a frozen clock per release, seeded UUIDs.
 *
 *   node src/legacyConverter/fixtures/build.mjs [tag …]
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
import { createRequire } from 'node:module';
const esbuild = createRequire(import.meta.url)(path.join(REPO, 'node_modules/esbuild'));

function pathToUrl(p) {
  return 'file:///' + p.replace(/\\/g, '/').replace(/^\//, '');
}

/**
 * The releases, each with the moment its clock is frozen at (the release day,
 * noon UTC) and the app data folder its paths are written under. The paths
 * vary the operating system the way the release's assets did, so the
 * converter meets Windows, macOS and Linux forms.
 */
const WIN = 'C:\\Users\\tester\\AppData\\Roaming\\com.emerald.magical-journal';
const MAC = '/Users/tester/Library/Application Support/com.emerald.magical-journal';
const LINUX = '/home/tester/.local/share/com.emerald.magical-journal';
export const RELEASES = [
  { tag: 'v0.1.0', date: '2026-05-03', appData: WIN, sep: '\\' },
  { tag: 'v0.1.1', date: '2026-05-09', appData: WIN, sep: '\\' },
  { tag: 'v0.1.2', date: '2026-05-20', appData: MAC, sep: '/' },
  { tag: 'v0.1.3', date: '2026-06-15', appData: WIN, sep: '\\' },
  { tag: 'v0.1.3-fix', date: '2026-06-17', appData: LINUX, sep: '/' },
  { tag: 'v0.1.3.2', date: '2026-06-18', appData: WIN, sep: '\\' },
  { tag: 'v0.1.3.3', date: '2026-06-19', appData: MAC, sep: '/' },
  { tag: 'v0.1.3.4', date: '2026-06-19', appData: WIN, sep: '\\' },
  { tag: 'v0.1.3.5', date: '2026-08-09', appData: WIN, sep: '\\' },
  { tag: 'v0.1.3.6', date: '2026-08-12', appData: MAC, sep: '/' },
];

// ── tiny PNGs ────────────────────────────────────────────────────────────────

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** A solid 8×8 RGB PNG. */
function png([r, g, b]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(8, 0); ihdr.writeUInt32BE(8, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: 8 }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: 8 }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}
const dataUrl = (buf) => `data:image/png;base64,${buf.toString('base64')}`;
export const PICTURES = {
  contentJournal: png([200, 60, 60]),
  contentWiki: png([60, 160, 80]),
  contentOperation: png([60, 80, 200]),
  altarBackground: png([30, 20, 50]),
  cover: png([220, 200, 120]),
  icon: png([130, 70, 160]),
  sigil: png([10, 10, 10]),
  itemImage: png([180, 140, 90]),
  altarThumb: png([90, 90, 90]),
};

// ── shims ────────────────────────────────────────────────────────────────────

const SHIM_SQL = String.raw`
import { DatabaseSync } from 'node:sqlite';
const G = globalThis.__fixture;
function bind(values) {
  return (values ?? []).map((v) => v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
}
// plugin-sql takes "$1"-style parameters; SQLite reads them as named "$1",
// so turn them into numbered "?1", which positional binding fills.
function sql(q) { return q.replace(/\$(\d+)/g, '?$1'); }
export default class Database {
  constructor(conn) { this.conn = conn; }
  static async load(identifier) {
    const conn = new DatabaseSync(G.dbPath);
    return new Database(conn);
  }
  async execute(query, values) {
    const st = this.conn.prepare(sql(query));
    const r = st.run(...bind(values));
    return { rowsAffected: Number(r.changes), lastInsertId: Number(r.lastInsertRowid) };
  }
  async select(query, values) {
    const st = this.conn.prepare(sql(query));
    return st.all(...bind(values)).map((row) => ({ ...row }));
  }
  async close() { this.conn.close(); return true; }
}
`;

const SHIM_CORE = String.raw`
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const G = globalThis.__fixture;
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
function imagePath(name) { return G.appData + G.sep + 'images' + G.sep + name; }
function localFile(p) { return path.join(G.imagesDir, p.split(/[\\/]/).pop()); }
export async function invoke(cmd, args = {}) {
  switch (cmd) {
    case 'save_image': {
      const [head, b64] = args.dataUrl.slice(5).split(',');
      const bytes = Buffer.from(b64, 'base64');
      const name = createHash('sha256').update(bytes).digest('hex') + '.' + (EXT[head.split(';')[0]] ?? 'png');
      fs.mkdirSync(G.imagesDir, { recursive: true });
      fs.writeFileSync(path.join(G.imagesDir, name), bytes);
      return imagePath(name);
    }
    case 'read_image_as_base64': {
      const bytes = fs.readFileSync(localFile(args.path));
      return 'data:image/png;base64,' + bytes.toString('base64');
    }
    case 'read_file': {
      if (G.files.has(args.path)) return G.files.get(args.path);
      throw new Error('No such file: ' + args.path);
    }
    case 'write_file': {
      G.files.set(args.path, args.content);
      G.writes.push(args.path);
      return null;
    }
    case 'ensure_app_storage_dirs':
    case 'set_window_theme':
      return null;
    default:
      throw new Error('fixture shim: unhandled invoke ' + cmd);
  }
}
export function convertFileSrc(p) { return 'asset://localhost/' + encodeURIComponent(p); }
export function isTauri() { return true; }
`;

const SHIM_DIALOG = String.raw`
const G = globalThis.__fixture;
export async function save() { return G.nextSave; }
export async function open() { return null; }
export async function message() { return undefined; }
export async function ask() { return true; }
export async function confirm() { return true; }
`;

const SHIM_PATH = String.raw`
const G = globalThis.__fixture;
export async function appDataDir() { return G.appData; }
export async function appConfigDir() { return G.appData; }
export async function join(...parts) { return parts.join(G.sep); }
export async function homeDir() { return G.appData; }
`;

// Anything the data layer imports but never needs here (components, themes,
// i18n, other Tauri plugins): a CommonJS module that answers every name with
// a harmless function, so esbuild's named-import access is satisfied at runtime.
const SHIM_ANY = String.raw`
const f = function () { return f; };
const handler = { get: (_t, k) => k === '__esModule' ? true : k === 'default' ? proxy : k === Symbol.toPrimitive ? () => '' : proxy,
  apply: () => proxy, construct: () => proxy };
const proxy = new Proxy(f, handler);
module.exports = proxy;
`;

/** Banner: frozen clock, seeded ids, a browser-ish global surface. */
function banner(frozenIso, seed) {
  return String.raw`
const __RealDate = Date;
const __FROZEN = new __RealDate(${JSON.stringify(frozenIso)}).getTime();
globalThis.Date = class extends __RealDate {
  constructor(...a) { if (a.length === 0) super(__FROZEN); else super(...a); }
  static now() { return __FROZEN; }
};
let __seed = ${seed};
Math.random = () => { __seed = (__seed * 1103515245 + 12345) % 2147483648; return __seed / 2147483648; };
let __uuid = 0;
const __crypto = globalThis.crypto;
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {
  getRandomValues: (a) => __crypto.getRandomValues(a), subtle: __crypto.subtle,
  randomUUID: () => { __uuid += 1; return '00000000-0000-4000-8000-' + String(${seed} * 1000 + __uuid).padStart(12, '0'); },
} });
globalThis.window = globalThis;
globalThis.localStorage = { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } };
globalThis.document = { documentElement: { style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {} },
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, createElement: () => ({ style: {}, setAttribute() {}, getContext: () => null }) };
if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { value: { language: 'de-DE' } });
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
`;
}

// ── the driver, run inside each release's code ──────────────────────────────

/**
 * The driver gets the release's modules and the sample set. It is plain JS so
 * the same text bundles against every release.
 */
const DRIVER = String.raw`
import { getDb } from './src/lib/db';
import * as backup from './src/lib/dbBackup';
import * as emerald from './src/lib/emeraldFormat';
import { useUIStore } from './src/store/uiStore';
import { useJournalStore } from './src/store/journalStore';
import { useWikiStore } from './src/store/wikiStore';
import { useOperationStore } from './src/store/operationStore';
import { useAltarStore } from './src/store/altarStore';
import { useTagStore } from './src/store/tagStore';
import { invoke } from '@tauri-apps/api/core';

const G = globalThis.__fixture;

async function columnsOf(db, table) {
  const rows = await db.select('PRAGMA table_info(' + table + ')');
  return new Set(rows.map((r) => r.name));
}

async function insert(db, table, row) {
  const cols = await columnsOf(db, table);
  if (cols.size === 0) return false;
  const keys = Object.keys(row).filter((k) => cols.has(k));
  const values = keys.map((k) => {
    const v = row[k];
    return Array.isArray(v) ? JSON.stringify(v) : v;
  });
  const placeholders = keys.map((_, i) => '$' + (i + 1)).join(', ');
  await db.execute('INSERT OR REPLACE INTO ' + table + ' (' + keys.join(', ') + ') VALUES (' + placeholders + ')', values);
  return true;
}

async function main() {
  const db = await getDb();
  const tables = new Set((await db.select("SELECT name FROM sqlite_master WHERE type='table'")).map((r) => r.name));

  // Pictures go through the release's own save_image naming.
  const pic = {};
  for (const [k, url] of Object.entries(G.pictures)) pic[k] = url;
  const savedJournal = await invoke('save_image', { dataUrl: pic.contentJournal });
  const savedWiki = await invoke('save_image', { dataUrl: pic.contentWiki });
  const savedOp = await invoke('save_image', { dataUrl: pic.contentOperation });
  const savedAltarBg = await invoke('save_image', { dataUrl: pic.altarBackground });

  const firstId = async (table, fallback) => {
    if (!tables.has(table)) return fallback;
    const rows = await db.select('SELECT id FROM ' + table + ' ORDER BY ' + ((await columnsOf(db, table)).has('sort_order') ? 'sort_order' : 'id') + ' LIMIT 1');
    return rows[0]?.id ?? fallback;
  };
  const wikiCats = tables.has('wiki_categories') ? (await db.select('SELECT id FROM wiki_categories')).map((r) => r.id) : [];
  const pickWikiCat = (id) => wikiCats.includes(id) ? id : (wikiCats[0] ?? id);
  const opCats = tables.has('operation_categories') ? (await db.select('SELECT id FROM operation_categories ORDER BY sort_order')).map((r) => r.id) : [];
  const altarCats = tables.has('altar_categories') ? (await db.select('SELECT name FROM altar_categories ORDER BY sort_order')).map((r) => r.name) : [];

  const S = G.sample({ savedJournal, savedWiki, savedOp, savedAltarBg, pic, pickWikiCat, opCats, altarCats,
    taskCategoryId: await firstId('task_categories', null), now: new Date().toISOString() });

  for (const [table, rows] of S.rows) {
    if (!tables.has(table)) { G.skipped.push(table); continue; }
    for (const row of rows) await insert(db, table, row);
  }
  // A default altar some releases seed on their own is left where it is.

  // ── backup.emeralddb through the release's export ─────────────────────────
  const opts = {};
  for (const key of G.backupOptionKeys) opts[key] = key.startsWith('date') ? '' : true;
  // 0.1.3 to 0.1.3.3 create a fresh vault without altar_placements.altar_id
  // (their migration v4 is skipped as "already applied"; 0.1.3.4 repairs it in
  // v30/v31). Their own backup export then fails on the altars, so a user of
  // such a vault could only export with the altars unticked — as done here.
  if (tables.has('altar_placements') && !(await columnsOf(db, 'altar_placements')).has('altar_id')) {
    opts.includeAltars = false;
    G.notes.push('fresh vault without altar_placements.altar_id; backup exported with includeAltars=false');
  }
  G.nextSave = 'OUT:backup.emeralddb';
  await backup.exportDatabase(opts);

  // ── .emerald files through the release's export ──────────────────────────
  await useTagStore.getState().fetchTags?.();
  await useWikiStore.getState().fetchCategories?.();
  await useWikiStore.getState().fetchArticles?.();
  await useJournalStore.getState().fetchEntries?.();
  await useOperationStore.getState().fetchAll?.();
  const exportOne = async (type, id, file) => {
    useUIStore.setState({ activeView: { type, id } });
    G.nextSave = 'OUT:' + file;
    await emerald.exportAsEmerald();
  };
  await exportOne('journal', S.ids.journal, 'entry.emerald');
  await exportOne('wiki', S.ids.wiki, 'wiki.emerald');
  await exportOne('operations', S.ids.operation, 'operation.emerald');
  if (G.altarExport) {
    await useAltarStore.getState().fetchAltars();
    await useAltarStore.getState().setActiveAltar(S.ids.altar);
    useUIStore.setState({ activeView: { type: 'altar' } });
    G.nextSave = 'OUT:altar.emerald';
    await emerald.exportAsEmerald();
  }
  const version = tables.has('schema_version') ? (await db.select('SELECT MAX(version) AS v FROM schema_version'))[0].v : null;
  G.report = { tables: [...tables].sort(), schemaVersion: version };
  await db.execute('VACUUM');
  await db.close?.();
}

G.done = main();
`;

// ── the sample set ───────────────────────────────────────────────────────────

/** Fixed ids, readable in a diff, UUID-shaped like the real ones. */
export const IDS = {
  tagProtection: 'a0000000-0000-4000-8000-000000000001',
  tagMoon: 'a0000000-0000-4000-8000-000000000002',
  tagTrashed: 'a0000000-0000-4000-8000-000000000003',
  wiki: 'b0000000-0000-4000-8000-000000000001',
  wikiBanishing: 'b0000000-0000-4000-8000-000000000002',
  wikiMeditation: 'b0000000-0000-4000-8000-000000000003',
  wikiTrashed: 'b0000000-0000-4000-8000-000000000004',
  wikiCategory: 'b1000000-0000-4000-8000-000000000001',
  wikiCategoryTrashed: 'b1000000-0000-4000-8000-000000000002',
  operation: 'c0000000-0000-4000-8000-000000000001',
  operationServitor: 'c0000000-0000-4000-8000-000000000002',
  operationTrashed: 'c0000000-0000-4000-8000-000000000003',
  operationCategory: 'c1000000-0000-4000-8000-000000000001',
  creation: 'c2000000-0000-4000-8000-000000000001',
  journal: 'd0000000-0000-4000-8000-000000000001',
  journalPlain: 'd0000000-0000-4000-8000-000000000002',
  journalTrashed: 'd0000000-0000-4000-8000-000000000003',
  routine: 'e0000000-0000-4000-8000-000000000001',
  altar: 'f0000000-0000-4000-8000-000000000001',
  altarSecond: 'f0000000-0000-4000-8000-000000000002',
  item: 'f1000000-0000-4000-8000-000000000001',
  itemPicture: 'f1000000-0000-4000-8000-000000000002',
  placement: 'f2000000-0000-4000-8000-000000000001',
  placementPicture: 'f2000000-0000-4000-8000-000000000002',
  altarCategory: 'f3000000-0000-4000-8000-000000000001',
  taskCategory: '90000000-0000-4000-8000-000000000001',
  task: '91000000-0000-4000-8000-000000000001',
  subtask: '91000000-0000-4000-8000-000000000002',
  taskTrashed: '91000000-0000-4000-8000-000000000003',
  taskLinkOp: '92000000-0000-4000-8000-000000000001',
  taskLinkJournal: '92000000-0000-4000-8000-000000000002',
  propText: '93000000-0000-4000-8000-000000000001',
  propCheckbox: '93000000-0000-4000-8000-000000000002',
  propDate: '93000000-0000-4000-8000-000000000003',
  propNumber: '93000000-0000-4000-8000-000000000004',
  propToggle: '93000000-0000-4000-8000-000000000005',
};

function link(id, type, label, number) {
  // TipTap's renderHTML: data-type first, then the class, then the attributes
  // in their declared order; a null attribute (icon) is left out.
  return `<span data-type="internalLink" class="internal-link" data-id="${id}" data-entry-type="${type}" data-label="${label}" data-entry-number="${number}">${label}</span>`;
}
const img = (src, width = '300px') => `<img src="${src}" style="width:${width}">`;

/** Rows by table, in insertion order. Columns a release lacks are dropped. */
function sample(c) {
  const t = (d) => `${d}T10:00:00.000Z`;
  const trashedAt = c.now;
  const rows = [];
  const add = (table, ...r) => rows.push([table, r]);

  add('tags',
    { id: IDS.tagProtection, name: 'Schutz', color: '#e05d5d', deleted_at: null, affected_ids: [] },
    { id: IDS.tagMoon, name: 'Mond', color: '#5d8ee0', deleted_at: null, affected_ids: [] },
    { id: IDS.tagTrashed, name: 'Verworfen', color: '#8347ff', deleted_at: trashedAt, affected_ids: [IDS.journalPlain] },
  );
  add('wiki_categories',
    { id: IDS.wikiCategory, name: 'Eigene Kategorie', emoji: '🗝️', is_builtin: 0, sort_order: 50, deleted_at: null },
    { id: IDS.wikiCategoryTrashed, name: 'Alte Kategorie', emoji: '🗑️', is_builtin: 0, sort_order: 51, deleted_at: trashedAt },
  );
  add('operation_categories',
    { id: IDS.operationCategory, name: 'Rituale', emoji: '🔥', sort_order: 10, is_builtin: 0, deleted_at: null },
  );
  add('altar_categories',
    { id: IDS.altarCategory, name: 'Steine', emoji: '💎', created_at: t('2026-04-01'), sort_order: 20 },
  );

  add('wiki_articles',
    { id: IDS.wiki, title: 'Chaosmagie', slug: 'chaosmagie', category: c.pickWikiCat('paradigm'),
      content: `<h2>Grundlagen</h2><p>Glaube als Werkzeug. Siehe ${link(IDS.operation, 'operation', 'Sigille Mut', 1)}.</p>${img(c.savedWiki, '50%')}<blockquote><p>Nichts ist wahr.</p></blockquote>`,
      created_at: t('2026-04-02'), updated_at: t('2026-04-03'), tags: ['Schutz'], deleted_at: null,
      cover_image: c.pic.cover, icon: c.pic.icon, entry_number: 1 },
    { id: IDS.wikiBanishing, title: 'Kleines Bannungsritual', slug: 'kleines-bannungsritual', category: c.pickWikiCat('bannung'),
      content: '<p>Pentagramm, vier Richtungen.</p>', created_at: t('2026-04-02'), updated_at: t('2026-04-02'),
      tags: [], deleted_at: null, icon: '⛤', entry_number: 2 },
    { id: IDS.wikiMeditation, title: 'Atemmeditation', slug: 'atemmeditation', category: c.pickWikiCat('meditation'),
      content: '<p>Vier ein, vier halten, vier aus.</p>', created_at: t('2026-04-02'), updated_at: t('2026-04-02'),
      tags: ['Mond'], deleted_at: null, entry_number: 3 },
    { id: IDS.wikiTrashed, title: 'Verworfener Artikel', slug: 'verworfener-artikel', category: IDS.wikiCategory,
      content: '<p>Weg damit.</p>', created_at: t('2026-04-04'), updated_at: t('2026-04-04'),
      tags: [], deleted_at: trashedAt, entry_number: 4 },
  );

  const sigil = {
    description: 'Sigille für Mut', target_reveal_date: '2026-12-21', charging_technique_wiki_id: IDS.wikiMeditation,
    is_loaded: 1, intention_text: 'Ich habe Mut', letter_bank: ['I', 'C', 'H', 'A', 'B', 'E', 'M', 'U', 'T'],
    implemented_letters: ['M', 'U', 'T'], show_intention_in_properties: 1, show_letter_bank_in_properties: 0,
    show_sigil: 1, drawing_data: c.pic.sigil, thumbnail_data: c.pic.sigil,
  };
  add('operations',
    { id: IDS.operation, title: 'Sigille Mut', category_id: c.opCats[0] ?? 'sigils',
      content: `<p>Geladen bei Vollmond.</p>${img(c.savedOp)}<ul><li><p>Zeichnen</p></li><li><p>Laden</p></li></ul>`,
      created_at: t('2026-04-05'), updated_at: t('2026-04-06'), tags: ['Schutz', 'Mond'], deleted_at: null,
      ...sigil, is_active: 1, end_date: null, version: '1.0', icon: '🜂', cover_image: c.pic.cover, entry_number: 1 },
    { id: IDS.operationServitor, title: 'Servitor Wächter', category_id: c.opCats[1] ?? c.opCats[0] ?? 'servitors',
      content: '<p>Bewacht die Wohnung.</p>', created_at: t('2026-04-07'), updated_at: t('2026-04-07'),
      tags: [], deleted_at: null, is_active: 0, end_date: '2026-04-30', version: '2', entry_number: 2,
      letter_bank: [], implemented_letters: [] },
    { id: IDS.operationTrashed, title: 'Abgebrochene Operation', category_id: IDS.operationCategory,
      content: '<p>Nicht fertig.</p>', created_at: t('2026-04-08'), updated_at: t('2026-04-08'),
      tags: [], deleted_at: trashedAt, is_active: 1, entry_number: 3, letter_bank: [], implemented_letters: [] },
  );
  add('creations',
    { id: IDS.creation, title: 'Alte Schöpfung', created_at: t('2026-04-05'), updated_at: t('2026-04-05'),
      tool_type: 'sigil', tags: [], deleted_at: null, entry_number: 1, ...sigil, intention_text: 'Ich bin ruhig' },
  );

  add('journal_entries',
    { id: IDS.journal, title: 'Vollmondritual',
      content: `<p>Vollmond-Ritual im Garten.</p><p>Siehe ${link(IDS.wiki, 'wiki', 'Chaosmagie', 1)} für Hintergründe.</p>${img(c.savedJournal, '60%')}<p><strong>Ergebnis:</strong> ruhig.</p>`,
      created_at: t('2026-04-10'), updated_at: t('2026-04-11'), tags: ['Mond'], moon_phase: 'full', mood: '😌',
      deleted_at: null, entry_number: 1, paradigm_id: IDS.wiki, linked_operation_ids: [IDS.operation],
      linked_wiki_ids: [IDS.wikiBanishing], is_bannung: 1, bannung_type_wiki_id: IDS.wikiBanishing,
      is_meditation: 1, meditation_duration: 20, meditation_type_wiki_id: IDS.wikiMeditation },
    { id: IDS.journalPlain, title: 'Kurze Notiz', content: '<p>Nur Text.</p>',
      created_at: t('2026-04-12'), updated_at: t('2026-04-12'), tags: [], moon_phase: 'waning_crescent', mood: null,
      deleted_at: null, entry_number: 2, linked_operation_ids: [], linked_wiki_ids: [], is_bannung: 0, is_meditation: 0 },
    { id: IDS.journalTrashed, title: 'Gelöschter Eintrag', content: '<p>Im Papierkorb.</p>',
      created_at: t('2026-04-13'), updated_at: t('2026-04-13'), tags: [], moon_phase: 'new', mood: null,
      deleted_at: trashedAt, entry_number: 3, linked_operation_ids: [], linked_wiki_ids: [], is_bannung: 0, is_meditation: 0 },
  );
  add('links',
    { source_id: IDS.journal, source_type: 'journal', target_id: IDS.wiki, target_type: 'wiki' },
    { source_id: IDS.wiki, source_type: 'wiki', target_id: IDS.operation, target_type: 'operation' },
  );
  add('custom_properties',
    { id: IDS.propText, entry_id: IDS.journal, entry_type: 'journal', name: 'Ort', type: 'text', value: 'Garten', meta: null, sort_order: 0, show_in_entry: 1 },
    { id: IDS.propCheckbox, entry_id: IDS.operation, entry_type: 'operation', name: 'Vergessen', type: 'checkbox', value: 'true', meta: JSON.stringify({ trueLabel: 'Ja', falseLabel: 'Nein' }), sort_order: 0, show_in_entry: 0 },
    { id: IDS.propDate, entry_id: IDS.operation, entry_type: 'operation', name: 'Geladen am', type: 'date', value: '2026-04-06', meta: null, sort_order: 1, show_in_entry: 1 },
    { id: IDS.propNumber, entry_id: IDS.wiki, entry_type: 'wiki', name: 'Seiten', type: 'number', value: '42', meta: null, sort_order: 0, show_in_entry: 0 },
    { id: IDS.propToggle, entry_id: IDS.wiki, entry_type: 'wiki', name: 'Gelesen', type: 'toggle', value: 'false', meta: null, sort_order: 1, show_in_entry: 0 },
  );
  add('routines',
    { id: IDS.routine, name: 'Morgenroutine', emoji: '🌅', content: 'Kerze anzünden\nBannen\nMeditieren',
      tags: ['Schutz'], created_at: t('2026-04-14'), updated_at: t('2026-04-14'),
      operation_ids: [IDS.operation], wiki_ids: [IDS.wikiBanishing] },
  );

  const candle = c.altarCats.find((n) => /kerze|candle/i.test(n)) ?? c.altarCats[0] ?? 'candle';
  add('altars',
    { id: IDS.altar, title: 'Hausaltar', intention: 'Schutz für das Haus', background_preset: 'midnight',
      background_image_data: c.savedAltarBg, created_at: t('2026-04-15'), updated_at: t('2026-04-16'),
      grid_enabled: 1, grid_size: 24, grid_opacity: 0.1, grid_color: '#dce8e2', snap_to_grid: 1,
      rotation_snap_enabled: 1, rotation_snap_angle: 45, snap_scale_to_grid: 0, aspect_ratio: '16:9',
      resolution: '1920x1080', background_overlay: 0.3, thumbnail_data: c.pic.altarThumb,
      background_overlay_color: 'dark', icon_data: '🕯️' },
    { id: IDS.altarSecond, title: 'Reisealtar', intention: '', background_preset: 'forest',
      background_image_data: null, created_at: t('2026-04-17'), updated_at: t('2026-04-17'),
      icon_data: c.pic.icon },
  );
  add('altar_items',
    { id: IDS.item, name: 'Kerze', emoji: '🕯️', category: candle, note: 'Weiß', created_at: t('2026-04-15') },
    { id: IDS.itemPicture, name: 'Amethyst', emoji: '💎', category: c.altarCats.length ? 'Steine' : 'crystal', note: '', created_at: t('2026-04-15'),
      image_data: c.pic.itemImage },
  );
  add('altar_placements',
    { id: IDS.placement, item_id: IDS.item, x: 30, y: 40, scale: 1, z_index: 1, width: 10, height: 12, rotation: 0,
      opacity: 1, locked: 0, hidden: 0, altar_id: IDS.altar },
    { id: IDS.placementPicture, item_id: IDS.itemPicture, x: 60, y: 55, scale: 1.5, z_index: 2, width: 8, height: 8,
      rotation: 15, opacity: 0.8, locked: 1, hidden: 0, altar_id: IDS.altar },
  );
  add('altar_intentions', { date: '2026-04-15', text: 'Ruhe im Haus' });

  add('task_categories',
    { id: IDS.taskCategory, name: 'Ritualplanung', emoji: '🗓️', sort_order: 5, is_builtin: 0, deleted_at: null },
  );
  add('tasks',
    { id: IDS.task, title: 'Vollmond vorbereiten', description: 'Kerzen und Kräuter besorgen', category_id: IDS.taskCategory,
      priority: 'high', due_date: '2026-05-12', completed: 0, completed_at: null, parent_task_id: null, sort_order: 0,
      created_at: t('2026-04-18'), updated_at: t('2026-04-18'), tags: ['Mond'], deleted_at: null },
    { id: IDS.subtask, title: 'Kerzen kaufen', description: '', category_id: IDS.taskCategory, priority: 'medium',
      due_date: null, completed: 1, completed_at: t('2026-04-19'), parent_task_id: IDS.task, sort_order: 0,
      created_at: t('2026-04-18'), updated_at: t('2026-04-19'), tags: [], deleted_at: null },
    { id: IDS.taskTrashed, title: 'Verworfene Aufgabe', description: '', category_id: c.taskCategoryId ?? IDS.taskCategory,
      priority: 'low', due_date: null, completed: 0, completed_at: null, parent_task_id: null, sort_order: 1,
      created_at: t('2026-04-18'), updated_at: t('2026-04-18'), tags: [], deleted_at: trashedAt },
  );
  add('task_links',
    { id: IDS.taskLinkOp, task_id: IDS.task, target_id: IDS.operation, target_type: 'operation' },
    { id: IDS.taskLinkJournal, task_id: IDS.task, target_id: IDS.journal, target_type: 'journal' },
  );

  return { rows, ids: { journal: IDS.journal, wiki: IDS.wiki, operation: IDS.operation, altar: IDS.altar } };
}

// ── per release ──────────────────────────────────────────────────────────────

function backupOptionKeys(source) {
  const m = source.match(/export interface BackupOptions\s*\{([\s\S]*?)\n\}/);
  if (!m) throw new Error('BackupOptions not found');
  return [...m[1].matchAll(/^\s*(\w+)\s*:/gm)].map((x) => x[1]);
}

async function buildRelease(release, index) {
  const { tag } = release;
  const work = path.join(os.tmpdir(), 'emerald-legacy-fixtures', tag);
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  const archive = execFileSync('git', ['archive', `refs/tags/${tag}`, 'src'], { cwd: REPO, maxBuffer: 1 << 28 });
  fs.writeFileSync(path.join(work, 'src.tar'), archive);
  execFileSync('tar', ['-xf', 'src.tar'], { cwd: work });

  const shims = path.join(work, 'shims');
  fs.mkdirSync(shims);
  fs.writeFileSync(path.join(shims, 'sql.mjs'), SHIM_SQL);
  fs.writeFileSync(path.join(shims, 'core.mjs'), SHIM_CORE);
  fs.writeFileSync(path.join(shims, 'dialog.mjs'), SHIM_DIALOG);
  fs.writeFileSync(path.join(shims, 'path.mjs'), SHIM_PATH);
  fs.writeFileSync(path.join(shims, 'any.cjs'), SHIM_ANY);
  fs.writeFileSync(path.join(work, 'driver.js'), DRIVER);

  const KNOWN = {
    '@tauri-apps/plugin-sql': 'sql.mjs',
    '@tauri-apps/api/core': 'core.mjs',
    '@tauri-apps/plugin-dialog': 'dialog.mjs',
    '@tauri-apps/api/path': 'path.mjs',
  };
  const REAL = new Set(['zustand', 'date-fns', 'marked', 'dompurify']);
  const shimPlugin = {
    name: 'fixture-shims',
    setup(b) {
      b.onResolve({ filter: /.*/ }, (args) => {
        const p = args.path;
        if (KNOWN[p]) return { path: path.join(shims, KNOWN[p]) };
        if (p.startsWith('node:')) return { external: true };
        if (path.isAbsolute(p)) return undefined;
        if (p.startsWith('.')) {
          // Components, themes and i18n are UI; the data layer only touches
          // them in passing.
          if (/\/(components|i18n|hooks)\//.test(p + '/') && !args.importer.includes(`${path.sep}shims${path.sep}`)) {
            return { path: path.join(shims, 'any.cjs') };
          }
          return undefined;
        }
        const pkg = p.startsWith('@') ? p.split('/').slice(0, 2).join('/') : p.split('/')[0];
        if (REAL.has(pkg)) return undefined;
        if (pkg === 'react' || pkg === 'react-dom') return undefined;
        return { path: path.join(shims, 'any.cjs') };
      });
    },
  };

  const frozen = `${release.date}T12:00:00.000Z`;
  const outFile = path.join(work, 'bundle.mjs');
  await esbuild.build({
    entryPoints: [path.join(work, 'driver.js')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
    nodePaths: [path.join(REPO, 'node_modules')],
    banner: { js: `import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);\n${banner(frozen, index + 1)}` },
    plugins: [shimPlugin],
    loader: { '.json': 'json', '.css': 'empty', '.svg': 'empty', '.png': 'empty' },
    logLevel: 'error',
    jsx: 'automatic',
  });

  const out = path.join(HERE, tag);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const dbPath = path.join(out, 'vault.sqlite');
  const dbBackupSource = fs.readFileSync(path.join(work, 'src/lib/dbBackup.ts'), 'utf8');
  const emeraldSource = fs.readFileSync(path.join(work, 'src/lib/emeraldFormat.ts'), 'utf8');

  const G = {
    dbPath,
    appData: release.appData,
    sep: release.sep,
    imagesDir: path.join(out, 'images'),
    files: new Map(),
    writes: [],
    nextSave: null,
    skipped: [],
    notes: [],
    pictures: Object.fromEntries(Object.entries(PICTURES).map(([k, v]) => [k, dataUrl(v)])),
    sample,
    backupOptionKeys: backupOptionKeys(dbBackupSource),
    altarExport: /exportAltarAsEmerald/.test(emeraldSource),
  };
  globalThis.__fixture = G;
  await import(pathToUrl(outFile) + `?t=${Date.now()}`);
  await G.done;

  if (process.env.FX_DEBUG) console.log({ writes: G.writes, skipped: G.skipped, report: G.report });
  for (const p of G.writes) {
    if (!p.startsWith('OUT:')) continue;
    fs.writeFileSync(path.join(out, p.slice(4)), G.files.get(p));
  }
  // `PRAGMA journal_mode = DELETE` leaves no side files; make sure.
  for (const side of ['-journal', '-wal', '-shm']) fs.rmSync(dbPath + side, { force: true });
  if (!process.env.FX_KEEP) fs.rmSync(work, { recursive: true, force: true });

  const backupJson = JSON.parse(fs.readFileSync(path.join(out, 'backup.emeralddb'), 'utf8'));
  return {
    tag,
    schemaVersion: G.report.schemaVersion,
    tables: G.report.tables,
    skipped: [...new Set(G.skipped)],
    notes: G.notes,
    backupVersion: backupJson.version,
    backupKeys: Object.keys(backupJson.data),
    backupOptions: G.backupOptionKeys,
    emeraldFiles: fs.readdirSync(out).filter((f) => f.endsWith('.emerald')),
    images: fs.existsSync(G.imagesDir) ? fs.readdirSync(G.imagesDir).length : 0,
  };
}

// ── main ─────────────────────────────────────────────────────────────────────

const wanted = process.argv.slice(2);
const chosen = wanted.length ? RELEASES.filter((r) => wanted.includes(r.tag)) : RELEASES;
const results = [];
for (const release of chosen) {
  const index = RELEASES.indexOf(release);
  process.stdout.write(`${release.tag} … `);
  const r = await buildRelease(release, index);
  results.push(r);
  console.log(`schema ${r.schemaVersion ?? '—'}, backup v${r.backupVersion}, ${r.emeraldFiles.join(' ')}, ${r.images} images`);
}
fs.writeFileSync(path.join(HERE, 'manifest.json'), JSON.stringify(
  Object.fromEntries((wanted.length && fs.existsSync(path.join(HERE, 'manifest.json'))
    ? Object.entries(JSON.parse(fs.readFileSync(path.join(HERE, 'manifest.json'), 'utf8')))
    : []).concat(results.map((r) => [r.tag, r]))), null, 2) + '\n');
