import { create } from 'zustand';
import { getDb } from '../lib/db';
import { fromRow, type DbRow } from '../lib/row';
import { generateId, nowIso } from '../lib/helpers';
import { deleteImageFiles, listImageFiles, type StoredImage } from '../lib/images';
import { collectUsedImageFilenames, storedImageName } from '../lib/schema';
import type Database from '../lib/sqlite';
import { collectImageUses, purgeableFiles, type ImageUse } from '../lib/imageUsage';
import { serialKey, serialized } from '../lib/serialize';
import { readTagLinks, readTags, tagStatements } from '../lib/tagRefs';
import type { VaultImage } from '../types';

/** What a row lets one change; the file stays what it is. */
type ImagePatch = Partial<Pick<VaultImage, 'name' | 'tags' | 'note'>>;

const byName = (a: VaultImage, b: VaultImage) =>
  (a.name || a.file).localeCompare(b.name || b.file) || a.created_at.localeCompare(b.created_at);

interface ImageState {
  /** The images taken into "Images", live ones only, by name. */
  images: VaultImage[];
  /** Every stored file of the vault, from the folder — also those without a row. */
  files: StoredImage[];
  /** Where each picture is used (`collectImageUses`), refreshed when the view opens. */
  uses: ReadonlyMap<string, ImageUse[]>;
  /** `uses` has been read once: before, a file without a row cannot be told shown from left over. */
  usesLoaded: boolean;
  refreshUses: () => Promise<void>;
  /**
   * The files whose details are in the trash: hidden from the grid until
   * restored, and shown as "Image no longer available" wherever a text or a field keeps
   * them (`VaultPicture`).
   */
  trashedFiles: ReadonlySet<string>;
  /**
   * The files this session removed from the disk with their details
   * (`dropPurgedFiles`): "Image no longer available" at once, never a picture the WebView
   * still holds from before. Stored anew, a file leaves it (`storedAnew`).
   */
  purgedFiles: ReadonlySet<string>;
  /**
   * A file stored again from a paste, a drop or a picker (the same picture is
   * the same file): its details come back from the trash, as `takeIn` brings
   * them, and a file removed this session is a picture again.
   */
  storedAnew: (file: string) => Promise<void>;
  loaded: boolean;
  fetchImages: () => Promise<void>;
  /** The folder again, after something else stored or removed files. */
  refreshFiles: () => Promise<void>;
  /**
   * Details for a file the vault stores: a new row, the live one changed, or
   * the one in the trash back and changed. A row also keeps the file from the
   * cleanup, so every picture added through "Images" gets one, named or not.
   */
  saveDetails: (file: string, patch?: ImagePatch) => Promise<VaultImage | null>;
  /**
   * A file from the disk taken into "Images" (the add dialog, the picker, a
   * drop on a canvas): a new picture under `name` with `tags`. One already
   * there — the same content is the same file — keeps its name and gains the
   * tags; from the trash it comes back.
   */
  takeIn: (file: string, details: { name: string; tags?: string[] }) => Promise<VaultImage | null>;
  updateImage: (id: string, patch: ImagePatch) => Promise<void>;
  /** Into the trash; the file stays until the details are deleted for good (`dropPurgedFiles`, the retention purge). */
  deleteImage: (id: string) => Promise<void>;
  restoreImage: (id: string) => Promise<void>;
  /** The row for good, and its file where nothing but "Image no longer available" hints still names it (`dropPurgedFiles`). */
  permanentlyDeleteImage: (id: string) => Promise<void>;
}

export const useImageStore = create<ImageState>((set, get) => ({
  images: [],
  files: [],
  trashedFiles: new Set(),
  purgedFiles: new Set(),
  uses: new Map(),
  usesLoaded: false,
  loaded: false,

  fetchImages: async () => {
    const db = await getDb();
    const [rows, tags] = await Promise.all([db.select<DbRow[]>('SELECT * FROM images'), readTagLinks(db, 'image')]);
    const live = rows.filter((r) => r.deleted_at == null)
      .map((r) => fromRow.image({ ...r, tags: tags.get(String(r.id)) ?? [] })).sort(byName);
    const trashedFiles = new Set(rows.filter((r) => r.deleted_at != null).map((r) => String(r.file)));
    set({ images: live, trashedFiles, loaded: true });
    await get().refreshFiles();
    // After an import or in another vault: a removed file that is in the folder again is a picture again.
    const present = new Set(get().files.map((f) => f.name));
    set((s) => ({ purgedFiles: new Set([...s.purgedFiles].filter((f) => !present.has(f))) }));
  },

  refreshUses: async () => {
    set({ uses: await collectImageUses(await getDb()), usesLoaded: true });
  },

  refreshFiles: async () => {
    try {
      set({ files: await listImageFiles() });
    } catch (e) {
      // Without the folder the rows still show; nothing to lose.
      console.error('[images] listing the folder failed:', e);
    }
  },

  saveDetails: async (file, patch = {}) => {
    if (!storedImageName(file)) return null;
    const existing = async () => get().images.find((image) => image.file === file);
    let live = await existing();
    if (!live) {
      const db = await getDb();
      const [row] = await db.select<DbRow[]>('SELECT id FROM images WHERE file=$1', [file]);
      // In the trash: back first, then changed like a live one. Taken in anew,
      // not restored as a cover: the covers it was taken off (`detached`) stay as they are.
      if (row) {
        await db.execute("UPDATE images SET detached='[]' WHERE id=$1", [row.id]);
        await get().restoreImage(String(row.id));
      }
      live = await existing();
    }
    if (live) {
      if (Object.keys(patch).length) await get().updateImage(live.id, patch);
      return get().images.find((image) => image.id === live!.id) ?? null;
    }
    const db = await getDb();
    const at = nowIso();
    const image: VaultImage = {
      id: generateId(),
      file,
      name: patch.name ?? '',
      tags: patch.tags ?? [],
      note: patch.note ?? '',
      created_at: at,
      updated_at: at,
    };
    await db.batch([
      [
        'INSERT INTO images (id, file, name, note, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)',
        [image.id, image.file, image.name, image.note, at, at],
      ],
      ...tagStatements('image', image.id, image.tags),
    ]);
    // Stored anew after its details went for good (the same picture is the same file): live again.
    set((s) => ({ images: [...s.images, image].sort(byName), purgedFiles: withoutFile(s.purgedFiles, file) }));
    return image;
  },

  storedAnew: async (file) => {
    if (!storedImageName(file)) return;
    if (get().trashedFiles.has(file)) await get().saveDetails(file);
    set((s) => ({ purgedFiles: withoutFile(s.purgedFiles, file) }));
    await get().refreshFiles();
  },

  takeIn: async (file, { name, tags = [] }) => {
    const row = await get().saveDetails(file);
    if (!row) return null;
    const patch: ImagePatch = {};
    if (!row.name && name.trim()) patch.name = name.trim();
    const merged = [...new Set([...row.tags, ...tags])];
    if (merged.length !== row.tags.length) patch.tags = merged;
    if (Object.keys(patch).length) await get().updateImage(row.id, patch);
    return get().images.find((image) => image.id === row.id) ?? row;
  },

  // serialized: see lib/serialize.ts.
  updateImage: (id, patch) => serialized(serialKey('image', id), async () => {
    const image = get().images.find((i) => i.id === id);
    if (!image) return;
    const updated: VaultImage = { ...image, ...patch, updated_at: nowIso() };
    const db = await getDb();
    await db.batch([
      [
        'UPDATE images SET name=$1, note=$2, updated_at=$3 WHERE id=$4',
        [updated.name, updated.note, updated.updated_at, id],
      ],
      ...(patch.tags !== undefined ? tagStatements('image', id, updated.tags) : []),
    ]);
    set((s) => ({ images: s.images.map((i) => (i.id === id ? updated : i)).sort(byName) }));
  }),

  deleteImage: async (id) => {
    const db = await getDb();
    await db.execute('UPDATE images SET deleted_at=$1 WHERE id=$2', [nowIso(), id]);
    const file = get().images.find((i) => i.id === id)?.file;
    set((s) => ({
      images: s.images.filter((i) => i.id !== id),
      trashedFiles: file ? new Set([...s.trashedFiles, file]) : s.trashedFiles,
    }));
  },

  restoreImage: async (id) => {
    // Already back (undo and trash one after the other).
    if (get().images.some((i) => i.id === id)) return;
    const db = await getDb();
    await db.execute('UPDATE images SET deleted_at=NULL WHERE id=$1', [id]);
    const [row] = await db.select<DbRow[]>('SELECT * FROM images WHERE id=$1', [id]);
    if (!row) return;
    const image = fromRow.image({ ...row, tags: await readTags(db, 'image', id) });
    set((s) => ({
      images: [...s.images.filter((i) => i.id !== id), image].sort(byName),
      trashedFiles: withoutFile(s.trashedFiles, image.file),
    }));
  },

  permanentlyDeleteImage: async (id) => {
    const db = await getDb();
    const [row] = await db.select<{ file: string }[]>('SELECT file FROM images WHERE id=$1', [id]);
    await db.execute('DELETE FROM images WHERE id=$1', [id]);
    if (row) await dropPurgedFiles(db, [row.file]);
    set((s) => ({ images: s.images.filter((i) => i.id !== id) }));
    await get().refreshFiles();
  },
}));

function withoutFile(files: ReadonlySet<string>, file: string): ReadonlySet<string> {
  return files.has(file) ? new Set([...files].filter((f) => f !== file)) : files;
}

/**
 * After pictures' details went for good (deleted from the trash, the trash
 * emptied): their files too, unless the vault still needs them as pictures
 * (`purgeableFiles` — a drawing, a canvas, a background, a default, a cover
 * keep them). A text, an image field or a task's description that still names
 * one keeps showing "Image no longer available" until it is removed there: the files that
 * go are `purgedFiles` for the rest of the session. One still needed is a
 * picture again, unnamed, where it is shown.
 */
export async function dropPurgedFiles(db: Database, files: string[]): Promise<void> {
  const gone = await purgeableFiles(db, files);
  useImageStore.setState((s) => ({
    trashedFiles: new Set([...s.trashedFiles].filter((f) => !files.includes(f))),
    purgedFiles: new Set([...s.purgedFiles, ...gone]),
  }));
  if (!gone.length) return;
  try {
    await deleteImageFiles(gone);
  } catch (e) {
    console.error('[images] removing files failed:', e);
  }
}

/**
 * The renders a place made for itself and no longer shows (`discardRenders`):
 * gone where nothing in the vault names them any more, by the cleanup's own
 * rule (`collectUsedImageFilenames`, every reference counts), since a render
 * has no details and no "Image no longer available" to show in its stead.
 */
async function removeDiscardedRenders(db: Database, files: string[]): Promise<void> {
  if (!files.length) return;
  const used = await collectUsedImageFilenames(db);
  const unused = files.filter((file) => storedImageName(file) && !used.has(file));
  if (!unused.length) return;
  try {
    await deleteImageFiles(unused);
  } catch (e) {
    console.error('[images] removing files failed:', e);
  }
}

/**
 * The pictures a place made for itself while editing (the rendered picture
 * of a drawing or a canvas) and no longer shows: gone a moment after editing
 * ended, once the entry is saved, unless something still shows them. What
 * the database names — the state Cancel goes back to — stays; so does
 * `keep()`, read then: the picture the place shows now.
 */
export function discardRenders(files: Iterable<string>, keep: () => string | null, delay = 2000): void {
  const list = [...files].filter((f) => storedImageName(f));
  if (!list.length) return;
  window.setTimeout(() => {
    const shown = keep();
    void getDb()
      .then((db) => removeDiscardedRenders(db, list.filter((f) => f !== shown)))
      .catch((e) => console.error('[images] discarding renders failed:', e));
  }, delay);
}
