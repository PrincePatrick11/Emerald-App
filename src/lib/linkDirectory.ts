import type Database from './sqlite';
import type { BlockOwner, Statement } from './blockStore';
import { blockLinksOf, type BlockLink } from './blocks/blockRefs';
import { fromBlockRow, type StoredBlockRow } from './blocks/blockRows';
import type { BlockInstance } from './blocks/types';
import { uniqueLinkTargets } from './internalLinkHtml';
import type { LinkTargetKind } from '../types';

/**
 * The link directory (`links`): every link of the vault, from an entry or a
 * task to an entry or a task, with the kind of both — the one place "Linked
 * from", the entry's "Tasks", the export's link lists and the entry file's
 * linked entries ask who links where.
 *
 * Its rows come from three sources, all of them content:
 * - the links an entry's blocks show — a chip in the text or a link field
 *   (`blockLinksOf`, each block type reporting its own), written with the block
 *   (`blockLinkStatements`) and gone with it;
 * - the chips of a task's description and the task's hand-set links
 *   (`task_links`), written whenever the task or one of those changes
 *   (`taskLinkStatements`). One marked `incoming` starts at the entry the task
 *   was created in.
 *
 * Derived, never edited: `rebuildLinks` makes it anew from the content at any
 * time — after every import, and on the device a sync brings content to (the
 * directory itself does not travel). Templates are no source: nothing links
 * "from" a template. A link of a source to itself is left out.
 *
 * Free of the stores and of the DOM: the migration and the imports run it,
 * and the schema harness under Node.
 */

/** What a link starts from — the same two kinds it can point to. */
export type LinkSourceKind = LinkTargetKind;

/** One end of a link: an entry or a task. */
export interface LinkEnd {
  kind: LinkSourceKind;
  id: string;
}

/** Rows per INSERT statement — at most 5 bound values each, so far below SQLite's limit of bound values. */
const ROW_CHUNK = 100;

/** `($n, …)` rows of `width` bound values each, from `from`. */
function valueRows(count: number, width: number, from = 1): string {
  return Array.from({ length: count }, (_, i) =>
    `(${Array.from({ length: width }, (_, j) => `$${from + i * width + j}`).join(', ')})`).join(', ');
}

/** The links of one block that go into the directory — none of a template's, none to the entry itself. */
function directoryLinksOf(owner: BlockOwner, block: BlockInstance): BlockLink[] {
  if (owner.kind !== 'entry') return [];
  return blockLinksOf(block).filter((l) => !(l.targetKind === 'entry' && l.id === owner.id));
}

/**
 * The directory rows of one block, rewritten: what `blockStore` adds to every
 * block write. The block row must be written before (same batch); a block of
 * a template writes none.
 */
export function blockLinkStatements(owner: BlockOwner, block: BlockInstance): Statement[] {
  if (owner.kind !== 'entry') return [];
  const statements: Statement[] = [[
    'DELETE FROM links WHERE block_row = (SELECT row_id FROM blocks WHERE entry_id = $1 AND id = $2)',
    [owner.id, block.id],
  ]];
  const links = directoryLinksOf(owner, block);
  for (let i = 0; i < links.length; i += ROW_CHUNK) {
    const chunk = links.slice(i, i + ROW_CHUNK);
    const n = 2 * chunk.length;
    statements.push([
      `INSERT INTO links (source_kind, source_id, target_kind, target_id, via, block_row)
       SELECT 'entry', b.entry_id, v.column1, v.column2, 'block', b.row_id
         FROM (VALUES ${valueRows(chunk.length, 2)}) AS v, blocks b
        WHERE b.entry_id = $${n + 1} AND b.id = $${n + 2}`,
      [...chunk.flatMap((l) => [l.targetKind, l.id]), owner.id, block.id],
    ]);
  }
  return statements;
}

/** The link chips of a task's description that go into the directory: valid targets, each once, not the task itself. */
export function descriptionLinksOf(taskId: string, description: string | null | undefined): BlockLink[] {
  return uniqueLinkTargets(description ?? '')
    .filter((l) => !(l.targetKind === 'task' && l.id === taskId))
    .map(({ id, targetKind }) => ({ id, targetKind }));
}

/** Inserts the rows of `task_links` that `where` selects, an `incoming` one with its ends swapped — `where` binds nothing or `$1`. */
function manualLinksInsert(where: string): string {
  return `INSERT INTO links (source_kind, source_id, target_kind, target_id, via, task_link_id)
          SELECT iif(incoming, 'entry', 'task'), iif(incoming, target_id, task_id),
                 iif(incoming, 'task', target_type), iif(incoming, task_id, target_id), 'manual', id FROM task_links
           WHERE ${where} AND NOT (target_type = 'task' AND target_id = task_id)`;
}

/** The directory row of one `task_links` row just written (by its `id`) — none for a link of a task to itself. */
export function manualLinkStatement(taskLinkId: string): Statement {
  return [manualLinksInsert('id = $1'), [taskLinkId]];
}

/**
 * The directory rows starting at one task, rewritten from its description and its
 * hand-set links (not the `incoming` ones, which start at an entry): what the task store adds to every write of the task, its
 * description or its `task_links`. The task row must exist (same batch).
 */
export function taskLinkStatements(taskId: string, description: string | null | undefined): Statement[] {
  const statements: Statement[] = [
    ["DELETE FROM links WHERE source_kind = 'task' AND source_id = $1", [taskId]],
    [manualLinksInsert('task_id = $1 AND incoming = 0'), [taskId]],
  ];
  const links = descriptionLinksOf(taskId, description);
  for (let i = 0; i < links.length; i += ROW_CHUNK) {
    const chunk = links.slice(i, i + ROW_CHUNK);
    const n = 2 * chunk.length;
    statements.push([
      `INSERT INTO links (source_kind, source_id, target_kind, target_id, via, task_id)
       SELECT 'task', t.id, v.column1, v.column2, 'description', t.id
         FROM (VALUES ${valueRows(chunk.length, 2)}) AS v, tasks t
        WHERE t.id = $${n + 1}`,
      [...chunk.flatMap((l) => [l.targetKind, l.id]), taskId],
    ]);
  }
  return statements;
}

/** Blocks read per page while rebuilding — bounds the memory a large vault takes. */
const REBUILD_PAGE = 500;

/**
 * The whole directory anew from the content: every entry's blocks, every
 * task's description and every hand-set link. Runs after every import (the
 * imported rows bring no directory, and a replace or merge can leave links of
 * the old state behind) and in the migration that introduced it. One batch:
 * the directory is never half there.
 */
export async function rebuildLinks(db: Database): Promise<void> {
  const statements: Statement[] = [['DELETE FROM links', []], [manualLinksInsert('1 = 1'), []]];
  const rows: [LinkSourceKind, string, LinkTargetKind, string, number][] = [];

  let after = 0;
  for (;;) {
    const page = await db.select<(StoredBlockRow & { row_id: number; entry_id: string })[]>(
      `SELECT row_id, entry_id, id, type, version, hidden, title, config, data, attrs, html
         FROM blocks WHERE entry_id IS NOT NULL AND row_id > $1 ORDER BY row_id LIMIT ${REBUILD_PAGE}`,
      [after],
    );
    for (const row of page) {
      const owner: BlockOwner = { kind: 'entry', id: row.entry_id };
      for (const link of directoryLinksOf(owner, fromBlockRow(row))) {
        rows.push(['entry', row.entry_id, link.targetKind, link.id, row.row_id]);
      }
    }
    if (page.length < REBUILD_PAGE) break;
    after = page[page.length - 1].row_id;
  }
  for (let i = 0; i < rows.length; i += ROW_CHUNK) {
    const chunk = rows.slice(i, i + ROW_CHUNK);
    statements.push([
      `INSERT INTO links (source_kind, source_id, target_kind, target_id, via, block_row)
       SELECT column1, column2, column3, column4, 'block', column5 FROM (VALUES ${valueRows(chunk.length, 5)})`,
      chunk.flat(),
    ]);
  }

  // Only descriptions with a chip in them: every chip's markup carries `data-type="internalLink"`.
  const tasks = await db.select<{ id: string; description: string | null }[]>(
    "SELECT id, description FROM tasks WHERE description LIKE '%internalLink%'",
  );
  const taskRows = tasks.flatMap((t) => descriptionLinksOf(t.id, t.description).map((l) => [t.id, l.targetKind, l.id] as const));
  for (let i = 0; i < taskRows.length; i += ROW_CHUNK) {
    const chunk = taskRows.slice(i, i + ROW_CHUNK);
    statements.push([
      `INSERT INTO links (source_kind, source_id, target_kind, target_id, via, task_id)
       SELECT 'task', column1, column2, column3, 'description', column1 FROM (VALUES ${valueRows(chunk.length, 3)})`,
      chunk.flat(),
    ]);
  }

  await db.batch(statements);
}

/** A live source (not in the trash): the condition on a `links` row `l`. */
const LIVE_SOURCE = `(
  (l.source_kind = 'entry' AND EXISTS (SELECT 1 FROM entries e WHERE e.id = l.source_id AND e.deleted_at IS NULL))
  OR (l.source_kind = 'task' AND EXISTS (SELECT 1 FROM tasks t WHERE t.id = l.source_id AND t.deleted_at IS NULL))
)`;

/**
 * Who links to `target` ("Linked from"): every entry and task outside the
 * trash with a link to it, each once — whichever way it links (text, field,
 * description, by hand). A source in the trash comes back with it.
 */
export async function linkSourcesOf(db: Database, target: LinkEnd): Promise<LinkEnd[]> {
  return db.select<LinkEnd[]>(
    `SELECT DISTINCT l.source_kind AS kind, l.source_id AS id FROM links l
      WHERE l.target_kind = $1 AND l.target_id = $2 AND ${LIVE_SOURCE}`,
    [target.kind, target.id],
  );
}

/**
 * What the given entries link to, by entry: the entries and tasks their
 * blocks link to and the tasks created in them — the export's "Links to" list. Targets of any state; the
 * caller filters.
 */
export async function entryLinkTargets(db: Database, entryIds: readonly string[]): Promise<Map<string, LinkEnd[]>> {
  const out = new Map<string, LinkEnd[]>();
  if (!entryIds.length) return out;
  const rows = await db.select<{ source: string; kind: LinkTargetKind; id: string }[]>(
    `SELECT DISTINCT source_id AS source, target_kind AS kind, target_id AS id FROM links
      WHERE source_kind = 'entry' AND source_id IN (SELECT value FROM json_each($1))`,
    [JSON.stringify(entryIds)],
  );
  for (const { source, kind, id } of rows) {
    const list = out.get(source);
    if (list) list.push({ kind, id });
    else out.set(source, [{ kind, id }]);
  }
  return out;
}
