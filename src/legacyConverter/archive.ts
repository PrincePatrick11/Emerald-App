import { invoke } from '@tauri-apps/api/core';
import type { EmeraldKind } from '../lib/emerald/manifest';
import type { PictureResolver } from './types';

/**
 * Writes the converted file — a `.vault.emerald` or an `.emerald` —
 * unprotected into the converter's own folder, and returns its path. The
 * pictures come from the old `images/` folder by name (read by Rust when
 * their turn comes) or from data URLs; the icons are data URLs already shrunk.
 */
export function writeConvertedArchive(kind: EmeraldKind, manifest: string, pictures: PictureResolver): Promise<string> {
  const images = [...pictures.images].map(([name, source]) => (source.kind === 'legacyFile'
    ? { name, legacyFile: source.file }
    : { name, dataUrl: source.dataUrl }));
  const icons = [...pictures.icons].map(([name, dataUrl]) => ({ name, dataUrl }));
  return invoke<string>('legacy_write_archive', { kind, manifest, images, icons });
}
