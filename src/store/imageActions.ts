import { getDb } from '../lib/db';
import { readContent } from '../lib/blockStore';
import { generateId } from '../lib/helpers';
import { placesTouchedByDeleting, type ImageUse } from '../lib/imageUsage';
import type { VaultImage } from '../types';
import { useImageStore } from './imageStore';
import { useEntryStore } from './entryStore';
import { useTemplateStore } from './templateStore';
import type { UndoAction } from './undoStore';

/**
 * A place a picture was taken out of, kept in `images.detached` while it is in
 * the trash: an entry's cover (`kind` 'cover', `before` the picture). Rows
 * written before pictures stayed in texts also hold texts (`kind` 'entry' or
 * 'template', with the content before and after); restoring still puts the
 * picture back into those.
 */
interface Detached {
  kind: 'entry' | 'template' | 'cover';
  id: string;
  before: string;
  after?: string;
}

/**
 * What deleting the picture would do, read from the database at that moment:
 * the places that show "Image no longer available" in its stead and the covers it is taken
 * off (`placesTouchedByDeleting`). Deleting asks first when there are any.
 */
export async function placesShowing(file: string): Promise<{ hints: ImageUse[]; covers: ImageUse[] }> {
  return placesTouchedByDeleting(await getDb(), file);
}

/**
 * A picture out of "Images" into the trash. Texts, image fields and task
 * descriptions are not rewritten: they keep the picture and show "Image no
 * longer available" while it is gone (`VaultPicture`), and the picture again once it is
 * back. Only an entry's cover is taken off, and kept with the picture, so that
 * restoring it — by Undo or from the trash — puts it back (`restorePicture`).
 * A file without details gets them first, so that the trash holds it like any
 * other picture.
 */
export async function deletePicture(
  file: string,
  image: VaultImage | null,
  description: string,
  pushUndo: (action: UndoAction) => void,
): Promise<void> {
  const store = useImageStore.getState();
  const db = await getDb();
  const row = image ?? await store.saveDetails(file);
  if (!row) return;

  const detached: Detached[] = [];
  const covers = await db.select<{ id: string }[]>('SELECT id FROM entries WHERE cover_image=$1 AND deleted_at IS NULL', [file]);
  for (const { id } of covers) {
    await useEntryStore.getState().updateEntry(id, { cover_image: undefined });
    detached.push({ kind: 'cover', id, before: file });
  }

  await store.deleteImage(row.id);
  await db.execute('UPDATE images SET detached=$1 WHERE id=$2', [JSON.stringify(detached), row.id]);
  await store.refreshUses();
  pushUndo({ id: generateId(), description, undo: async () => { await restorePicture(row.id); } });
}

/**
 * A picture back from the trash — every text that kept it shows it again by
 * itself — and back as the cover of the entries it was taken off, each only
 * where no other cover has been chosen since. A text an older version took it
 * out of gets it back where it has not changed since. Returns how many places
 * could not take it back.
 */
export async function restorePicture(id: string): Promise<number> {
  const db = await getDb();
  const [row] = await db.select<{ detached: string | null }[]>('SELECT detached FROM images WHERE id=$1', [id]);
  let missed = 0;
  let detached: unknown = [];
  try {
    detached = JSON.parse(row?.detached ?? '[]');
  } catch {
    detached = [];
  }
  for (const place of Array.isArray(detached) ? detached as Partial<Detached>[] : []) {
    if (typeof place?.id !== 'string' || typeof place.before !== 'string') continue;
    if (place.kind === 'cover') {
      const entry = useEntryStore.getState().getEntry(place.id);
      if (!entry || entry.cover_image) { missed++; continue; }
      await useEntryStore.getState().updateEntry(place.id, { cover_image: place.before });
      continue;
    }
    if (place.kind !== 'entry' && place.kind !== 'template') continue;
    const current = await readContent(db, { kind: place.kind, id: place.id });
    if (current !== place.after) { missed++; continue; }
    if (place.kind === 'entry') await useEntryStore.getState().updateEntry(place.id, { content: place.before });
    else await useTemplateStore.getState().updateTemplate(place.id, { content: place.before });
  }
  await db.execute("UPDATE images SET detached='[]' WHERE id=$1", [id]);
  await useImageStore.getState().restoreImage(id);
  await useImageStore.getState().refreshUses();
  return missed;
}
