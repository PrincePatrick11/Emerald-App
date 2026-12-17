/**
 * The converter's own seams. Everything of 0.1.x is read into an "old"
 * scratch database at 0.1.3.6's schema (v31), translated into a model in
 * today's terms, and written out as a current `.vault.emerald` or `.emerald`
 * — which then goes through the ordinary import. The old data is only read.
 *
 * Nothing outside `src/legacyConverter/` imports from here except the entry
 * points in `index.ts`.
 */
import type { BlockInstance } from '../lib/blocks/types';

/** Where a picture's bytes come from when the archive is written. */
export type PictureSource =
  /** A file of the old installation's `images/` folder, by its file name (64 hex + extension). */
  | { kind: 'legacyFile'; file: string }
  /** Bytes held in memory: a backup's embedded picture, an altar item's or a drawing's data URL. */
  | { kind: 'dataUrl'; dataUrl: string };

/**
 * Turns the old references into stored names and remembers where each one's
 * bytes come from. One per conversion.
 */
export interface PictureResolver {
  /**
   * An old picture reference — an absolute path into the old `images/`, an
   * `asset://`/`http://asset.localhost/` URL of one, a bare stored name or a
   * `data:` URL — as a stored name (`{sha256}.{ext}`), its source registered.
   * `null` when its bytes are nowhere (the reference is then counted as missing).
   */
  picture(ref: string): Promise<string | null>;
  /**
   * An icon: an emoji comes back as it is; a picture reference or data URL is
   * shrunk to at most 128 px and comes back as an icon's stored name.
   * `null` for nothing usable.
   */
  icon(ref: string): Promise<string | null>;
  /** Stored name → source, for the archive's `images/`. */
  readonly images: ReadonlyMap<string, PictureSource>;
  /** Stored name → PNG/JPEG data URL (already 128 px), for the archive's `icons/`. */
  readonly icons: ReadonlyMap<string, string>;
  /** Old references whose bytes were not found, in order of first sight. */
  readonly missing: readonly string[];
}

/** A database handle as the app's SQL layer gives it (`lib/sqlite.ts`), or a shim with the same two methods. */
export interface Sql {
  execute(query: string, values?: unknown[]): Promise<unknown>;
  select<T>(query: string, values?: unknown[]): Promise<T>;
}

// ── The model in today's terms ───────────────────────────────────────────────

/** A row of today's `categories`, without `template_id` (0.1.x had no start templates). */
export interface ModelCategory {
  id: string;
  name: string;
  emoji: string;
  sort_order: number;
  is_builtin: 0 | 1;
  deleted_at: string | null;
}

export interface ModelTag {
  id: string;
  name: string;
  color: string;
  deleted_at: string | null;
}

export interface ModelEntry {
  id: string;
  title: string;
  category_id: string | null;
  /** Numbered afresh by creation date, 1… */
  entry_number: number;
  /** Emoji, an icon's stored name, or null. */
  icon: string | null;
  /** A picture's stored name, or null. */
  cover_image: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Tag ids, in order. */
  tags: string[];
  blocks: BlockInstance[];
}

export interface ModelTemplate {
  id: string;
  name: string;
  icon: string;
  title: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
  tags: string[];
  blocks: BlockInstance[];
}

/** A row of today's `tasks` plus its tag ids. */
export interface ModelTask {
  id: string;
  title: string;
  category_id: string | null;
  parent_task_id: string | null;
  priority: string;
  completed: 0 | 1;
  completed_at: string | null;
  sort_order: number;
  description: string;
  due_date: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  tags: string[];
}

export interface ModelTaskLink {
  id: string;
  task_id: string;
  target_id: string;
  target_type: 'entry';
}

/** A picture in "Images" (today's `images` row) plus its tag ids. */
export interface ModelImage {
  id: string;
  file: string;
  name: string;
  note: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  tags: string[];
}

/** A row of today's `block_definitions` (the status block's copy origin). */
export type ModelBlockDefinition = Record<string, unknown> & { id: string };

export interface Model {
  categories: ModelCategory[];
  tags: ModelTag[];
  entries: ModelEntry[];
  templates: ModelTemplate[];
  tasks: ModelTask[];
  taskLinks: ModelTaskLink[];
  images: ModelImage[];
  blockDefinitions: ModelBlockDefinition[];
}
