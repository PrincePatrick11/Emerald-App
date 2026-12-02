import type Database from './sqlite';
import { blockRefs, type BlockRefRole } from './blocks/blockRefs';
import { fromBlockRow, type StoredBlockRow } from './blocks/blockRows';
import { BLOCK_ATTR, type BlockInstance } from './blocks/types';
import { IMAGE_FIELDS, storedImageName } from './schema';

/**
 * Where the vault's pictures are used — for "Images": which entries show a
 * picture, and which pictures are not pictures of their own but the thing
 * itself (a drawing's render or layer, a canvas background), kept out of the
 * grid. Read from `block_refs`, which every save of a block rewrites
 * (`lib/blocks/blockRefs.ts`, each block type reporting its own), so the roles
 * are the ones they give.
 */

/**
 * How a place uses a picture — the roles of `block_refs` (`BlockRefRole`) a
 * picture can have, and `cover`: an entry's cover image (`entries.cover_image`).
 */
export type ImageUseRole = Exclude<BlockRefRole, 'icon' | 'tag' | 'filter'> | 'cover';

export interface ImageUse {
  kind: 'entry' | 'template' | 'blockDefinition' | 'task';
  id: string;
  title: string;
  role: ImageUseRole;
}

const IMAGE_NAME_RE = /[0-9a-f]{64}\.(?:png|jpe?g|gif|webp|svg)/g;

function namesIn(text: string | null | undefined): string[] {
  return [...new Set((text ?? '').match(IMAGE_NAME_RE) ?? [])];
}

/** Which role a place is listed under when it uses a picture in several ways: the one most like a picture of its own. */
const ROLE_RANK: Record<ImageUseRole, number> = { content: 0, cover: 1, default: 2, background: 3, render: 4, layer: 5 };

interface RefRow {
  file: string;
  role: Exclude<ImageUseRole, 'cover'>;
  entry_id: string | null;
  entry_title: string | null;
  template_id: string | null;
  template_name: string | null;
}

/** Every picture in use by a live entry, template, custom block or task, with every place that uses it. */
export async function collectImageUses(db: Database): Promise<Map<string, ImageUse[]>> {
  const byPlace = new Map<string, Map<string, ImageUse>>();
  const add = (file: string, use: ImageUse) => {
    if (!storedImageName(file)) return;
    const places = byPlace.get(file) ?? new Map<string, ImageUse>();
    byPlace.set(file, places);
    const key = `${use.kind}:${use.id}`;
    const seen = places.get(key);
    if (!seen || ROLE_RANK[use.role] < ROLE_RANK[seen.role]) places.set(key, use);
  };

  const refs = await db.select<RefRow[]>(
    `SELECT r.target AS file, r.role,
            e.id AS entry_id, e.title AS entry_title,
            t.id AS template_id, t.name AS template_name
       FROM block_refs r
       JOIN blocks b ON b.row_id = r.block_row
       LEFT JOIN entries e ON e.id = b.entry_id AND e.deleted_at IS NULL
       LEFT JOIN templates t ON t.id = b.template_id AND t.deleted_at IS NULL
      WHERE r.target_kind = 'image' AND (e.id IS NOT NULL OR t.id IS NOT NULL)`
  );
  for (const ref of refs) {
    if (ref.entry_id) {
      add(ref.file, { kind: 'entry', id: ref.entry_id, title: ref.entry_title ?? '', role: ref.role });
    } else if (ref.template_id) {
      add(ref.file, { kind: 'template', id: ref.template_id, title: ref.template_name ?? '', role: ref.role });
    }
  }

  // Covers: the column names the picture.
  const covers = await db.select<{ id: string; title: string; cover_image: string }[]>(
    `SELECT e.id, e.title, e.cover_image
       FROM entries e WHERE e.deleted_at IS NULL AND e.cover_image IS NOT NULL`
  );
  for (const cover of covers) {
    add(cover.cover_image, { kind: 'entry', id: cover.id, title: cover.title, role: 'cover' });
  }

  // A task's description names its pictures in its HTML (`IMAGE_FIELDS`).
  const tasks = await db.select<{ id: string; title: string; description: string }[]>(
    "SELECT id, title, description FROM tasks WHERE deleted_at IS NULL AND description <> ''"
  );
  for (const task of tasks) {
    for (const file of namesIn(task.description)) {
      add(file, { kind: 'task', id: task.id, title: task.title, role: 'content' });
    }
  }

  const definitions = await db.select<{ id: string; name: string; elements: string | null }[]>(
    'SELECT id, name, elements FROM block_definitions WHERE deleted_at IS NULL'
  );
  for (const definition of definitions) {
    for (const file of namesIn(definition.elements)) {
      add(file, { kind: 'blockDefinition', id: definition.id, title: definition.name, role: 'default' });
    }
  }
  return new Map([...byPlace].map(([file, places]) => [file, [...places.values()]]));
}

/** The label key of a role that is not `content`: a drawing's render and layers are both "the drawing". */
export function imageRoleLabelKey(role: ImageUseRole): string {
  return `images.roles.${role === 'render' || role === 'layer' ? 'drawing' : role}`;
}

/** A place that shows the picture as a picture of its own (a text, a field, a canvas, a block default, a cover) — not as a drawing's render or layer, nor as a background. */
export function isShownUse(use: ImageUse): boolean {
  return use.role === 'content' || use.role === 'default' || use.role === 'cover';
}

/* ---------------- Deleted pictures ---------------- */

/**
 * Whether a block shows `file` as part of itself, so that deleting the picture
 * from "Images" leaves it showing there: it names it in its data or its own
 * attributes (a canvas's scene, a drawing, a background, the JSON of a block
 * this version cannot read) or reports it in a role other than `content` (a
 * render, a layer, a background). A block that shows it only as a picture in
 * its markup — a text, an image field, one its prefill filled too — does not:
 * it shows "Image no longer available" in its stead (`VaultPicture`). Reads the block
 * itself, not `block_refs`, so no reference an older version wrote decides it.
 */
function blockHoldsPicture(block: BlockInstance, file: string): boolean {
  const { [BLOCK_ATTR.config]: _config, ...own } = block.attrs;
  return Object.values(own).some((value) => value.includes(file))
    || blockRefs(block).some((ref) => ref.kind === 'image' && ref.target === file && ref.role !== 'content');
}

/**
 * Whether a block needs `file` kept on the disk: it shows it as part of itself
 * (`blockHoldsPicture`) or prefills it (`config` — a copy of a custom block,
 * whose next copy starts with it). The purge and the `.emerald` export ask it.
 */
export function blockKeepsPicture(block: BlockInstance, file: string): boolean {
  return blockHoldsPicture(block, file) || (block.attrs[BLOCK_ATTR.config] ?? '').includes(file);
}

/** The rows of `blocks` that name `file` anywhere, with their owner. A stored name is hex and an ending: nothing in it that `LIKE` reads as a pattern. */
function blocksNaming(db: Database, file: string): Promise<(StoredBlockRow & { entry_id: string | null; template_id: string | null })[]> {
  return db.select(
    'SELECT * FROM blocks WHERE html LIKE $1 OR config LIKE $1 OR data LIKE $1 OR attrs LIKE $1 OR title LIKE $1',
    [`%${file}%`],
  );
}

/**
 * What deleting a picture does to the places that show it, read at that
 * moment: the live entries, templates and tasks that will show "Image no longer available"
 * in its stead (a text, an image field, a task's description — a block that
 * keeps it as part of itself is not one, `blockHoldsPicture`), and the live
 * entries whose cover it is, which it is taken off (`deletePicture`).
 */
export async function placesTouchedByDeleting(db: Database, file: string): Promise<{ hints: ImageUse[]; covers: ImageUse[] }> {
  const uses = (await collectImageUses(db)).get(file) ?? [];
  if (!uses.length) return { hints: [], covers: [] };
  const hintOwners = new Set<string>();
  for (const row of await blocksNaming(db, file)) {
    if (!row.html?.includes(file) || blockHoldsPicture(fromBlockRow(row), file)) continue;
    if (row.entry_id) hintOwners.add(`entry:${row.entry_id}`);
    else if (row.template_id) hintOwners.add(`template:${row.template_id}`);
  }
  const covers = await db.select<{ id: string; title: string }[]>(
    'SELECT id, title FROM entries WHERE cover_image = $1 AND deleted_at IS NULL', [file],
  );
  // One use per place (`collectImageUses`), named by the role it is listed under.
  const byPlace = new Map(uses.map((use) => [`${use.kind}:${use.id}`, use]));
  return {
    hints: [...byPlace.values()].filter((use) => use.kind === 'task' || hintOwners.has(`${use.kind}:${use.id}`)),
    covers: covers.map(({ id, title }) => ({ kind: 'entry', id, title, role: 'cover' })),
  };
}

/**
 * Of these files, whose details were deleted for good, the ones the vault
 * still needs as pictures — the rest may go from the disk. A place that shows
 * "Image no longer available" in their stead does not hold its file: once the picture is
 * gone for good, the hint stays and the file goes. What keeps it: a block that
 * keeps it as part of itself (`blockKeepsPicture`; entries and templates in
 * the trash too), a custom block's defaults, and a column that is the
 * reference itself (`IMAGE_FIELDS` `plain` — an entry's cover, one in the
 * trash too).
 */
export async function filesStillNeeded(db: Database, files: readonly string[]): Promise<Set<string>> {
  const needed = new Set<string>();
  for (const file of files) {
    if (!storedImageName(file)) continue;
    if ((await blocksNaming(db, file)).some((row) => blockKeepsPicture(fromBlockRow(row), file))) {
      needed.add(file);
      continue;
    }
    const [{ n }] = await db.select<{ n: number }[]>(
      'SELECT COUNT(*) AS n FROM block_definitions WHERE elements LIKE $1', [`%${file}%`],
    );
    if (n > 0) {
      needed.add(file);
      continue;
    }
    for (const { table, plain } of IMAGE_FIELDS) {
      for (const column of plain) {
        const [{ n: held }] = await db.select<{ n: number }[]>(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = $1`, [file]);
        if (held > 0) needed.add(file);
      }
    }
  }
  return needed;
}

/**
 * After pictures' details went for good: which of their files may go from
 * the disk (`filesStillNeeded`) — the one rule for emptying the trash
 * (`dropPurgedFiles`) and the purge after the retention period (`db.ts`).
 */
export async function purgeableFiles(db: Database, files: readonly string[]): Promise<string[]> {
  const stored = files.filter((file) => storedImageName(file));
  if (!stored.length) return [];
  const needed = await filesStillNeeded(db, stored);
  return stored.filter((file) => !needed.has(file));
}

