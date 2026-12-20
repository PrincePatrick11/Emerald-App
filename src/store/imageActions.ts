import { getDb } from '../lib/db';
import { generateId } from '../lib/helpers';
import { placesTouchedByDeleting, type ImageUse } from '../lib/imageUsage';
import type { VaultImage } from '../types';
import { useImageStore } from './imageStore';
import type { UndoAction } from './undoStore';

/**
 * What deleting the picture would do, read from the database at that moment:
 * the places that show "Image no longer available" in its stead
 * (`placesTouchedByDeleting`). Deleting asks first when there are any.
 */
export async function placesShowing(file: string): Promise<ImageUse[]> {
  return placesTouchedByDeleting(await getDb(), file);
}

/**
 * A picture out of "Images" into the trash. Texts, image fields and task
 * descriptions are not rewritten: they keep the picture and show "Image no
 * longer available" while it is gone (`VaultPicture`), and the picture again once it is
 * back — by Undo or from the trash (`restorePicture`). A file without details gets them first, so that the trash holds it like any
 * other picture.
 */
export async function deletePicture(
  file: string,
  image: VaultImage | null,
  description: string,
  pushUndo: (action: UndoAction) => void,
): Promise<void> {
  const store = useImageStore.getState();
  const row = image ?? await store.saveDetails(file);
  if (!row) return;

  await store.deleteImage(row.id);
  await store.refreshUses();
  pushUndo({ id: generateId(), description, undo: async () => { await restorePicture(row.id); } });
}

/** A picture back from the trash: every text that kept it shows it again by itself. */
export async function restorePicture(id: string): Promise<void> {
  await useImageStore.getState().restoreImage(id);
  await useImageStore.getState().refreshUses();
}
