import type Database from './sqlite';
import { blockSectionHtml, isPlainTextBlock, parseBlocks, serializeBlocks } from './blocks/blockHtml';
import { blockRefs, blockTagsOf } from './blocks/blockRefs';
import { fromBlockRow, toBlockRow, type StoredBlockRow } from './blocks/blockRows';
import { remapBlock, type BlockRemap } from './blocks/blockRemap';
import { blockReadState } from './blocks/blockTypes';
import { isPositionKey, positionsFor } from './blocks/position';
import { STORED_REF_KINDS } from './blocks/toolkit';
import type { BlockInstance } from './blocks/types';
import { blockLinkStatements } from './linkDirectory';

/**
 * The blocks of entries and templates as rows (`blocks`, `block_refs`, and an
 * entry's links in `links`, `linkDirectory.ts`) —
 * reading, and writing only what changed. The rows are the
 * only record: there is no `content` column any more. In memory the stores
 * still carry an owner's blocks as one string (`contentOf`, the block HTML of
 * `serializeBlocks`), the form `.emerald`, export and backup files hold too.
 *
 * A write that has a whole block stack as a string and no saved state to
 * compare with (a seed) replaces the owner's rows (`replaceOwnerBlocks`).
 *
 * Free of `db.ts` (which imports this file) and of the DOM (the schema
 * harness runs it under Node).
 */

export type BlockOwnerKind = 'entry' | 'template';

export interface BlockOwner {
  kind: BlockOwnerKind;
  id: string;
}

export type Statement = readonly [query: string, values: readonly unknown[]];

/** Table and owner column per owner kind. */
export const OWNER: Record<BlockOwnerKind, { column: 'entry_id' | 'template_id'; table: 'entries' | 'templates' }> = {
  entry: { column: 'entry_id', table: 'entries' },
  template: { column: 'template_id', table: 'templates' },
};

/** The columns a block is read with. */
const ROW_COLUMNS = 'id, position, type, version, hidden, title, config, data, attrs, html';

/** Bound values per `IN (…)` list — far below SQLite's limit. */
const ID_CHUNK = 500;

/* ---------------- What was last saved ---------------- */

/** Per block: its position and its written form — what the next save compares against. */
type SavedBlocks = Map<string, { position: string; written: string }>;

const savedByOwner = new Map<string, SavedBlocks>();

/**
 * Per owner: how many writes have committed. A write remembers its blocks only
 * if no other write of the owner committed between its plan and its commit.
 * The stores serialize an owner's saves; a write outside that queue
 * (`replaceOwnerBlocks`) is the case this guards against: a save planned
 * against the state before it would otherwise be remembered as what the rows
 * hold, and later saves would never delete the blocks only the other write
 * added. Seeds write that way, for owners nothing has saved yet; a tag merge
 * (`retagBlocks`) and a definition's switch taken into its copies
 * (`rewriteBlocksOfType`) do for any owner and forget its saved state
 * (`forgetSaved`).
 */
const generations = new Map<string, number>();

/** Raised by `clearSavedBlocks`: a write planned before a vault switch never remembers into the new vault. */
let epoch = 0;

const ownerKey = (owner: BlockOwner) => `${owner.kind}:${owner.id}`;

/** Forgets what was saved — a vault switch or a replaced database (`db.ts`). */
export function clearSavedBlocks(): void {
  savedByOwner.clear();
  generations.clear();
  epoch++;
}

function remember(owner: BlockOwner, blocks: readonly BlockInstance[], positions: readonly string[]): void {
  savedByOwner.set(ownerKey(owner), new Map(blocks.map((b, i) => [b.id, { position: positions[i], written: blockSectionHtml(b) }])));
}

/**
 * The `commit` of a write planned now: remembers the blocks if the owner saw
 * no other commit since, and otherwise forgets the owner, so its next save
 * reads the rows again and writes the whole difference.
 */
function committer(owner: BlockOwner, blocks: readonly BlockInstance[], positions: readonly string[]): () => void {
  const key = ownerKey(owner);
  const planned = generations.get(key) ?? 0;
  const plannedEpoch = epoch;
  return () => {
    if (plannedEpoch !== epoch) return;
    const current = generations.get(key) ?? 0;
    generations.set(key, current + 1);
    if (current === planned) remember(owner, blocks, positions);
    else savedByOwner.delete(key);
  };
}

/* ---------------- Reading ---------------- */

type ReadRow = StoredBlockRow & { position: string; owner: string };

/** `$from, $from+1, …` — `count` bound-value placeholders. */
export function placeholders(count: number, from = 1): string {
  return Array.from({ length: count }, (_, i) => `$${i + from}`).join(', ');
}

/** The blocks of these owners and their positions, in order — every owner in the result, one without rows with `[]`. */
async function readBlocks(
  db: Database, kind: BlockOwnerKind, ids: readonly string[],
): Promise<{ blocks: Map<string, BlockInstance[]>; positions: Map<string, string[]> }> {
  const { column } = OWNER[kind];
  const blocks = new Map<string, BlockInstance[]>(ids.map((id) => [id, []]));
  const positions = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const chunk = ids.slice(i, i + ID_CHUNK);
    const rows = await db.select<ReadRow[]>(
      `SELECT ${column} AS owner, ${ROW_COLUMNS} FROM blocks WHERE ${column} IN (${placeholders(chunk.length)}) ORDER BY ${column}, position`,
      [...chunk],
    );
    for (const row of rows) {
      blocks.get(row.owner)?.push(fromBlockRow(row));
      positions.get(row.owner)?.push(row.position);
    }
  }
  return { blocks, positions };
}

/**
 * Like `readBlocks` — what the stores load with — and remembers the blocks as
 * saved where nothing is remembered yet. A load runs outside the owner's write
 * queue: a save that committed while it read is newer than what it read, and
 * must not be overwritten by it.
 */
export async function loadBlocks(db: Database, kind: BlockOwnerKind, ids: readonly string[]): Promise<Map<string, BlockInstance[]>> {
  const { blocks, positions } = await readBlocks(db, kind, ids);
  for (const id of ids) {
    if (!savedByOwner.has(ownerKey({ kind, id }))) remember({ kind, id }, blocks.get(id)!, positions.get(id)!);
  }
  return blocks;
}

/** An owner's blocks as one string — the block HTML the stores and the files carry. */
export function contentOf(blocks: readonly BlockInstance[]): string {
  return serializeBlocks([...blocks]);
}

/** The block HTML of one owner from its rows, or `null` if the owner is gone. Remembers its blocks as saved, like `loadBlocks`. */
export async function readContent(db: Database, owner: BlockOwner): Promise<string | null> {
  const { table } = OWNER[owner.kind];
  const [row] = await db.select<{ id: string }[]>(`SELECT id FROM ${table} WHERE id = $1`, [owner.id]);
  if (!row) return null;
  return contentOf((await loadBlocks(db, owner.kind, [owner.id])).get(owner.id) ?? []);
}

/** The block HTML of many owners from their rows, by ID — every ID in the result, one without rows with `''`. Does not remember. */
export async function readContents(db: Database, kind: BlockOwnerKind, ids: readonly string[]): Promise<Map<string, string>> {
  const { blocks } = await readBlocks(db, kind, ids);
  return new Map([...blocks].map(([id, list]) => [id, contentOf(list)]));
}

/* ---------------- From content to blocks ---------------- */

/**
 * The blocks of a content string. A single plain text block is written
 * without its section, so without its ID (`serializeBlocks`, rule 2); it keeps
 * the ID it was saved under, or every save of a one-text entry would replace its row.
 */
export function blocksOfContent(content: string, previousIds: readonly string[] | null): BlockInstance[] {
  const blocks = parseBlocks(content);
  if (blocks.length === 1 && isPlainTextBlock(blocks[0]) && previousIds?.length === 1) {
    blocks[0] = { ...blocks[0], id: previousIds[0] };
  }
  return blocks;
}

/** The IDs of saved blocks, in order (`remember` keeps them in block order). */
function idsOf(saved: SavedBlocks | undefined): string[] | null {
  return saved ? [...saved.keys()] : null;
}

async function savedBlocksOf(db: Database, owner: BlockOwner): Promise<SavedBlocks> {
  const known = savedByOwner.get(ownerKey(owner));
  if (known) return known;
  await loadBlocks(db, owner.kind, [owner.id]);
  return savedByOwner.get(ownerKey(owner))!;
}

/**
 * `planBlockWrite` for a content string — what every writer of `content`
 * uses: its blocks, a single plain text block under the ID it was saved under.
 */
export async function planContentWrite(db: Database, owner: BlockOwner, content: string, now: string): Promise<BlockWrite> {
  const saved = await savedBlocksOf(db, owner);
  return planBlockWrite(db, owner, blocksOfContent(content, idsOf(saved)), now);
}

/* ---------------- Writing ---------------- */

/** References per INSERT: three bound values each, far below SQLite's limit. */
const REF_CHUNK = 100;

/** Insert or update one block, then rewrite its references. `now` becomes its `updated_at`. */
function blockStatements(owner: BlockOwner, block: BlockInstance, position: string, now: string): Statement[] {
  const { column } = OWNER[owner.kind];
  const row = toBlockRow(block);
  const statements: Statement[] = [[
    `INSERT INTO blocks (id, ${column}, position, type, version, hidden, title, config, data, attrs, html, text, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     ON CONFLICT (${column}, id) DO UPDATE SET
       position = excluded.position, type = excluded.type, version = excluded.version, hidden = excluded.hidden,
       title = excluded.title, config = excluded.config, data = excluded.data,
       attrs = excluded.attrs, html = excluded.html, text = excluded.text, updated_at = excluded.updated_at`,
    [row.id, owner.id, position, row.type, row.version, row.hidden, row.title, row.config, row.data,
      row.attrs, row.html, row.text, now],
  ], [
    `DELETE FROM block_refs WHERE block_row = (SELECT row_id FROM blocks WHERE ${column} = $1 AND id = $2)`,
    [owner.id, block.id],
  ]];
  const refs = blockRefs(block).filter((ref) => STORED_REF_KINDS.has(ref.kind));
  for (let i = 0; i < refs.length; i += REF_CHUNK) {
    const chunk = refs.slice(i, i + REF_CHUNK);
    const values = chunk.map((_, j) => `($${3 * j + 1}, $${3 * j + 2}, $${3 * j + 3})`).join(', ');
    const n = 3 * chunk.length;
    statements.push([
      // A tag the block gives only while the tag exists (in the trash too, like
      // the entry's own): an ID from another vault or of a tag deleted for good is no tag.
      `INSERT OR IGNORE INTO block_refs (block_row, target_kind, target, role)
       SELECT b.row_id, v.column1, v.column2, v.column3 FROM (VALUES ${values}) AS v, blocks b
        WHERE b.${column} = $${n + 1} AND b.id = $${n + 2}
          AND (v.column1 <> 'tag' OR EXISTS (SELECT 1 FROM tags t WHERE t.id = v.column2))`,
      [...chunk.flatMap((r) => [r.kind, r.target, r.role]), owner.id, block.id],
    ]);
  }
  // Its links: the link directory (an entry's blocks only).
  statements.push(...blockLinkStatements(owner, block));
  return statements;
}

function deleteStatements(owner: BlockOwner, ids: readonly string[]): Statement[] {
  const { column } = OWNER[owner.kind];
  const out: Statement[] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const chunk = ids.slice(i, i + ID_CHUNK);
    out.push([`DELETE FROM blocks WHERE ${column} = $1 AND id IN (${placeholders(chunk.length, 2)})`, [owner.id, ...chunk]]);
  }
  return out;
}

interface BlockWrite {
  /** The statements for the rows; the caller adds its own row's and runs them in one batch. */
  statements: Statement[];
  /** The block HTML as it follows from the blocks — what the store keeps in memory. */
  content: string;
  /** How many blocks are written (inserted, changed or moved) or removed. */
  changed: number;
  /** The tags the blocks give their owner (`block_refs`, kind `tag`) — what the store keeps in memory beside its own tags. */
  blockTags: string[];
  /** After the batch went through: remember the blocks as saved — or, if another write of the owner committed meanwhile, forget them (`committer`). */
  commit: () => void;
}

/**
 * What saving `blocks` as the owner's blocks takes: only blocks that are new,
 * changed or moved are written (a move writes the position alone), removed
 * ones are deleted, and each written block's references are rewritten.
 */
export async function planBlockWrite(
  db: Database, owner: BlockOwner, blocks: readonly BlockInstance[], now: string,
): Promise<BlockWrite> {
  const saved = await savedBlocksOf(db, owner);
  const positions = positionsFor(new Map([...saved].map(([id, s]) => [id, s.position])), blocks.map((b) => b.id));
  const { column } = OWNER[owner.kind];
  const statements: Statement[] = [];
  let changed = 0;
  blocks.forEach((block, i) => {
    const before = saved.get(block.id);
    const written = blockSectionHtml(block);
    if (before?.written === written) {
      if (before.position === positions[i]) return;
      statements.push([`UPDATE blocks SET position = $1 WHERE ${column} = $2 AND id = $3`, [positions[i], owner.id, block.id]]);
    } else {
      statements.push(...blockStatements(owner, block, positions[i], now));
    }
    changed++;
  });
  const kept = new Set(blocks.map((b) => b.id));
  const removed = [...saved.keys()].filter((id) => !kept.has(id));
  statements.push(...deleteStatements(owner, removed));
  changed += removed.length;
  return {
    statements,
    content: contentOf(blocks),
    changed,
    blockTags: blockTagsOf(blocks),
    commit: committer(owner, blocks, positions),
  };
}

/**
 * The tags the blocks give each entry (`block_refs`, kind `tag`), read with
 * the list — before any content is loaded. Only `ids` if given.
 */
export async function readBlockTags(db: Database, ids?: readonly string[]): Promise<Map<string, string[]>> {
  const rows = await db.select<{ owner: string; tag: string }[]>(
    `SELECT DISTINCT b.entry_id AS owner, r.target AS tag
       FROM block_refs r JOIN blocks b ON b.row_id = r.block_row
      WHERE r.target_kind = 'tag' AND b.entry_id IS NOT NULL${ids ? ' AND b.entry_id IN (SELECT value FROM json_each($1))' : ''}`,
    ids ? [JSON.stringify(ids)] : [],
  );
  const out = new Map<string, string[]>();
  for (const { owner, tag } of rows) {
    const list = out.get(owner);
    if (list) list.push(tag);
    else out.set(owner, [tag]);
  }
  return out;
}

/**
 * Every row of the owner anew from a block stack given as one string — for
 * seeds, which have no saved state to compare with. The owner row must exist
 * (or be inserted before in the same batch). `hasRows: false` leaves out the
 * delete, for an owner that is new. `content` is the string as the rows give
 * it back.
 */
export function replaceOwnerBlocks(
  owner: BlockOwner, html: string, now: string, { hasRows }: { hasRows: boolean },
): { statements: Statement[]; content: string; commit: () => void } {
  const { column } = OWNER[owner.kind];
  const blocks = blocksOfContent(html, idsOf(savedByOwner.get(ownerKey(owner))));
  const positions = positionsFor(new Map(), blocks.map((b) => b.id));
  const statements: Statement[] = hasRows ? [[`DELETE FROM blocks WHERE ${column} = $1`, [owner.id]]] : [];
  blocks.forEach((block, i) => statements.push(...blockStatements(owner, block, positions[i], now)));
  return { statements, content: contentOf(blocks), commit: committer(owner, blocks, positions) };
}

/** A block as a file brings it along: with the position and the time it was written. */
export interface CopiedBlock {
  block: BlockInstance;
  /** As the file gives it; `null` when it is no string. */
  position: string | null;
  updatedAt: string | null;
}

/**
 * The rows of a new owner as copies of the given blocks — a backup import,
 * which carries the rows of `blocks` themselves. Each block keeps its
 * `updated_at` (else `now`) and, when every position is a valid key and no two
 * are equal, its position, in position order; otherwise the blocks keep the
 * given order under fresh, evenly spread keys. Its references are written anew
 * from the block (`block_refs` does not travel). The first block of an ID
 * wins. The owner row must exist; it has no rows yet.
 */
export function copyBlockStatements(owner: BlockOwner, copies: readonly CopiedBlock[], now: string): Statement[] {
  const byId = new Map<string, CopiedBlock>();
  for (const copy of copies) if (!byId.has(copy.block.id)) byId.set(copy.block.id, copy);
  let ordered = [...byId.values()];
  const keyed = ordered.every((c) => isPositionKey(c.position)) && new Set(ordered.map((c) => c.position)).size === ordered.length;
  if (keyed) ordered = ordered.sort((a, b) => (a.position! < b.position! ? -1 : 1));
  const positions = keyed ? ordered.map((c) => c.position!) : positionsFor(new Map(), ordered.map((c) => c.block.id));
  return ordered.flatMap((c, i) => blockStatements(owner, c.block, positions[i], c.updatedAt ?? now));
}

/* ---------------- Tags the blocks give ---------------- */

/** The owner of a block row. */
const ownerOfRow = (row: { entry_id: string | null; template_id: string | null }): BlockOwner =>
  (row.entry_id ? { kind: 'entry', id: row.entry_id } : { kind: 'template', id: row.template_id! });

/**
 * After a write outside the stores' save queue: a save planned before it must
 * not be remembered as what the rows hold (`committer`), so the owners' next
 * save reads the rows again.
 */
function forgetSaved(owners: Iterable<string>): void {
  for (const key of owners) {
    savedByOwner.delete(key);
    generations.set(key, (generations.get(key) ?? 0) + 1);
  }
}

/**
 * The blocks `where` selects (bound `$1` = `from`) with `from` pointed at `to`
 * by `remapBlock`, written back in place — position and time kept, references
 * rebuilt — and only those that changed. A write outside the stores' save
 * queue: the owners' saved state is forgotten, so their next save reads the
 * rows again. Returns the owners whose blocks changed.
 */
async function remapStoredBlocks(db: Database, where: string, from: string, remap: BlockRemap): Promise<BlockOwner[]> {
  const rows = await db.select<(ReadRow & { entry_id: string | null; template_id: string | null; updated_at: string })[]>(
    `SELECT ${ROW_COLUMNS}, entry_id, template_id, updated_at, '' AS owner FROM blocks WHERE ${where}`,
    [from],
  );
  const owners = new Map<string, BlockOwner>();
  const statements: Statement[] = [];
  for (const row of rows) {
    const block = fromBlockRow(row);
    const next = remapBlock(block, remap);
    if (JSON.stringify(next.attrs) === JSON.stringify(block.attrs)) continue;
    const owner = ownerOfRow(row);
    statements.push(...blockStatements(owner, next, row.position, row.updated_at));
    owners.set(ownerKey(owner), owner);
  }
  if (statements.length) await db.batch(statements);
  forgetSaved(owners.keys());
  return [...owners.values()];
}

const only = (from: string, to: string) => (id: string) => (id === from ? to : undefined);

/**
 * One tag merging into another (`replaceTagId`): every block that gives
 * `from` gives `to` instead — its data rewritten by its type's own account of
 * its tags (`remapBlock`'s `tags`), found through its stored references.
 */
export function retagBlocks(db: Database, from: string, to: string): Promise<BlockOwner[]> {
  return remapStoredBlocks(db, "row_id IN (SELECT block_row FROM block_refs WHERE target_kind = 'tag' AND target = $1)", from, { tags: only(from, to) });
}

/**
 * One category merging into another (`categoryStore`): every block whose
 * settings name `from` names `to` instead — rewritten by its type's own account
 * of the categories it names (`remapBlock`'s `categories`), so no block type is
 * known here. Category references are not stored, so the rows whose config
 * contains the ID at all are read and the type decides.
 */
export function recategorizeBlocks(db: Database, from: string, to: string): Promise<BlockOwner[]> {
  return remapStoredBlocks(db, 'instr(config, $1) > 0', from, { categories: only(from, to) });
}

/**
 * Every readable block of `type` that `rewrite` changes (`null`: leave it),
 * written back in place — position kept, stamped `now` — with its references;
 * with `dryRun` only counted. A block this version cannot read (`newer`,
 * `broken`) is never rewritten: it would lose what it does not know. `skip`
 * leaves an owner's blocks alone (one being edited) and counts them apart.
 * Like `retagBlocks` a write outside the stores' save queue (`forgetSaved`).
 */
export async function rewriteBlocksOfType(
  db: Database,
  type: string,
  rewrite: (block: BlockInstance) => BlockInstance | null,
  { now, dryRun = false, skip }: { now?: string; dryRun?: boolean; skip?: (owner: BlockOwner) => boolean },
): Promise<{ blocks: number; skipped: number; owners: BlockOwner[] }> {
  const rows = await db.select<(ReadRow & { entry_id: string | null; template_id: string | null })[]>(
    `SELECT ${ROW_COLUMNS}, entry_id, template_id, '' AS owner FROM blocks WHERE type = $1`,
    [type],
  );
  const owners = new Map<string, BlockOwner>();
  const statements: Statement[] = [];
  let blocks = 0;
  let skipped = 0;
  for (const row of rows) {
    const block = fromBlockRow(row);
    if (blockReadState(block) !== 'readable') continue;
    const next = rewrite(block);
    if (!next) continue;
    const owner = ownerOfRow(row);
    if (skip?.(owner)) {
      skipped++;
      continue;
    }
    blocks++;
    owners.set(ownerKey(owner), owner);
    if (!dryRun) statements.push(...blockStatements(owner, next, row.position, now ?? new Date().toISOString()));
  }
  if (statements.length) await db.batch(statements);
  if (!dryRun) forgetSaved(owners.keys());
  return { blocks, skipped, owners: [...owners.values()] };
}

/** Tags deleted for good: the blocks that give them give them no more — their references go (the blocks keep the IDs, which name no tag now). */
export function dropBlockTagStatements(ids: readonly string[]): Statement[] {
  const out: Statement[] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const chunk = ids.slice(i, i + ID_CHUNK);
    out.push([`DELETE FROM block_refs WHERE target_kind = 'tag' AND target IN (${placeholders(chunk.length)})`, chunk]);
  }
  return out;
}
