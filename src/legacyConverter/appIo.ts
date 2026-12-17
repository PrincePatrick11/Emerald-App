import { invoke } from '@tauri-apps/api/core';
import { shrinkImageDataUrl } from '../lib/shrinkImage';
import { ICON_MAX_EDGE } from '../lib/icons';
import type { PictureIO } from './pictures';

/**
 * The app's way to the old pictures for the resolver (`pictures.ts`): the old
 * shared `images/` folder through Rust (`legacy_convert.rs`), the pictures a
 * backup or file carried (`embedded`), and the app's own icon shrinking.
 */
export function appPictureIO(embedded: ReadonlyMap<string, string> = new Map()): PictureIO {
  return {
    async present(names) {
      if (!names.length) return new Set();
      return new Set(await invoke<string[]>('legacy_images_present', { names }));
    },
    read: (name) => invoke<string | null>('legacy_image', { name }),
    embedded,
    shrinkIcon: (dataUrl) => shrinkImageDataUrl(dataUrl, ICON_MAX_EDGE),
  };
}
