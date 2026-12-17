import { invoke } from '@tauri-apps/api/core';
import Database from '../lib/sqlite';

/**
 * The converter's scratch databases, kept by Rust in a folder of its own
 * (`legacy_convert.rs`) and reached only through their handles:
 *
 * - the old one: a copy of a 0.1.x vault, or empty for a backup or file;
 * - the target: empty, for today's schema.
 *
 * Each conversion writes its converted file under a name of its own, so
 * removing one never touches another's.
 */

/** A fresh copy of the 0.1.x vault `id` — the vault itself is only copied. */
export async function openOldVault(id: string): Promise<Database> {
  return Database.fromHandle(await invoke<string>('legacy_open_vault', { id }));
}

/** An empty old scratch database, for a backup or file of 0.1.x. */
export async function openOldEmpty(): Promise<Database> {
  return Database.fromHandle(await invoke<string>('legacy_open_empty'));
}

/** An empty database for today's schema. */
export async function openTarget(): Promise<Database> {
  return Database.fromHandle(await invoke<string>('legacy_open_target'));
}

/**
 * Closes and removes the scratch databases — and, with `converted`, that
 * converted file. Never fails: what stays behind is cleared at the next start.
 */
export async function cleanup(converted?: string): Promise<void> {
  await invoke('legacy_cleanup', { converted: converted ?? null }).catch(() => { /* cleared at the next start */ });
}
