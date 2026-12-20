import { invoke } from '@tauri-apps/api/core';
import { closeArchive, EMERALD_ERRORS, EmeraldNotice, openArchiveAsking, type OpenedArchive } from './emerald/file';
import type { EmeraldManifest } from './emerald/manifest';
import type { OpenedVaultFile } from './dbBackup';
import type { ImportTarget, MarkdownFile } from './emeraldFormat';
import { asRecord, oneOf } from './helpers';
import i18n from '../i18n';
import { isImportPath } from './importPaths';

/**
 * The import window's files: which ones it takes, opening one to see what it
 * is, and what the window remembers. The imports themselves are
 * `lib/emeraldFormat.ts` (entries, templates, Markdown) and `lib/dbBackup.ts`
 * (a vault's content, a raw backup).
 */

/**
 * The open dialog with the endings the window takes (`isImportPath`).
 * `null`: cancelled. Opened by Rust, which remembers the choice: the file the
 * user picked may then be read wherever it lies — a backup on another drive —
 * while a path the page names itself stays confined to the user's folders
 * (`chosen_file.rs`). A dropped file is remembered the same way, from the
 * operating system's event.
 */
export function pickImportFile(filterName: string): Promise<string | null> {
  return invoke<string | null>('pick_import_file', { filterName });
}

/** The file's name, for the window. */
export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/**
 * An opened file and what it holds. Entries and templates, a vault's content
 * and a raw backup stay open (their pictures are still in the file) until
 * `closeImportSource`. `converted`: a file of Emerald 0.1, read through the
 * converter (`src/legacyConverter/`) — the path of the converted file, which
 * goes with the source; `path` is still the user's file.
 */
export type ImportSource =
  | { kind: 'markdown'; path: string; markdown: MarkdownFile }
  | { kind: 'items'; path: string; opened: OpenedArchive; manifest: EmeraldManifest; existing: Map<string, string>; converted?: string }
  | { kind: 'vault' | 'raw'; path: string; protected: boolean; file: OpenedVaultFile; converted?: string };

/**
 * Opens the file at `path` and finds out what it is — asking for a password
 * only when the file needs one. `null`: cancelled at the question, or `stop`
 * said so before it would be asked (again). A file
 * that cannot be read is an `EmeraldNotice`.
 */
export async function openImportFile(path: string, stop?: () => boolean): Promise<ImportSource | null> {
  if (!isImportPath(path)) throw new EmeraldNotice(i18n.t('importWindow.notImportable'));
  if (/\.md$/i.test(path)) {
    const { readMarkdownFile } = await import('./emeraldFormat');
    return { kind: 'markdown', path, markdown: await readMarkdownFile(path) };
  }
  // An old backup of Emerald 0.1 is converted first; so is an old `.emerald`
  // that turns out to be one of 0.1.
  if (/\.emeralddb$/i.test(path)) return openConverted(path, stop);
  let opened: OpenedArchive | null;
  try {
    opened = await openArchiveAsking(path, stop);
  } catch (err) {
    if (!(err instanceof EmeraldNotice && err.code === EMERALD_ERRORS.oldFormat)) throw err;
    // Not of 0.1 either (a test build of 0.2.0): the old-format notice stands.
    return openConverted(path, stop, () => err);
  }
  if (!opened) return null;
  return describeOpened(path, opened);
}

/** What an opened archive holds, as the window's source. */
async function describeOpened(path: string, opened: OpenedArchive, converted?: string): Promise<ImportSource> {
  try {
    if (opened.kind === 'items') {
      const { existingItemsOf, itemsManifestOf } = await import('./emeraldFormat');
      const manifest = itemsManifestOf(opened);
      return { kind: 'items', path, opened, manifest, existing: existingItemsOf(manifest), converted };
    }
    const { openedVaultFile } = await import('./dbBackup');
    return { kind: opened.kind, path, protected: opened.protected, file: await openedVaultFile(opened), converted };
  } catch (err) {
    closeArchive(opened.ticket);
    throw err;
  }
}

/**
 * A file of Emerald 0.1, converted into a current one by the converter, which
 * is only loaded for it. Its notices come as `EmeraldNotice`s; `notLegacy`:
 * what stands when the file is not of 0.1 either — by default the converter's
 * own notice. The converted file goes again unless it became the source.
 */
async function openConverted(path: string, stop?: () => boolean, notLegacy?: () => unknown): Promise<ImportSource | null> {
  const converter = await import('../legacyConverter');
  let converted: string | undefined;
  let source: ImportSource | null = null;
  try {
    converted = (await converter.convertLegacyFile(path)).path;
    const opened = await openArchiveAsking(converted, stop);
    if (opened) source = await describeOpened(path, opened, converted);
    return source;
  } catch (err) {
    if (!(err instanceof converter.LegacyNotice)) throw err;
    throw notLegacy ? notLegacy() : new EmeraldNotice(err.message);
  } finally {
    if (!source && converted) await converter.releaseConverted(converted);
  }
}

/** Lets go of an opened file that is done with or will not be imported. */
export function closeImportSource(source: ImportSource): void {
  if (source.kind === 'items') closeArchive(source.opened.ticket);
  else if (source.kind !== 'markdown') closeArchive(source.file.ticket);
  // The converted file of an old one is the converter's, and goes with it.
  const converted = source.kind !== 'markdown' ? source.converted : undefined;
  if (converted) void import('../legacyConverter').then((c) => c.releaseConverted(converted));
}

// ── What the window remembers ────────────────────────────────────────────────

export type ImportLevel = 'normal' | 'advanced';
/** What happens to items of a file this vault already has. */
export type ExistingChoice = 'copy' | 'skip';

export interface ImportPrefs {
  level: ImportLevel;
  /** Under Advanced; Normal creates them as copies, as an import always did. */
  existing: ExistingChoice;
  /** Where entries without a category go, as `none`, `view:<id>` or `category:<id>` — per vault. */
  target: string;
}

const PREFS_KEY = 'import-window-prefs';
const vaultPrefsKey = (vaultId: string) => `${PREFS_KEY}:${vaultId}`;

function readJson(key: string): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(key);
    return asRecord(raw ? JSON.parse(raw) : null);
  } catch {
    return {};
  }
}

export function loadImportPrefs(vaultId: string): ImportPrefs {
  const shared = readJson(PREFS_KEY);
  const own = vaultId ? readJson(vaultPrefsKey(vaultId)) : {};
  return {
    level: oneOf(shared.level, ['normal', 'advanced'] as const, 'normal'),
    existing: oneOf(shared.existing, ['copy', 'skip'] as const, 'copy'),
    target: typeof own.target === 'string' ? own.target : 'none',
  };
}

export function saveImportPrefs(prefs: ImportPrefs, vaultId: string): void {
  const { target, ...shared } = prefs;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(shared));
    if (vaultId) localStorage.setItem(vaultPrefsKey(vaultId), JSON.stringify({ target }));
  } catch { /* not remembered, no harm */ }
}

/**
 * A remembered target as a target — one whose view or category is gone
 * since becomes no target. `live`: the views and categories there are.
 */
export function targetOf(value: string, live: { savedViews: ReadonlySet<string>; categories: ReadonlySet<string> }): ImportTarget {
  const [kind, ...rest] = value.split(':');
  const id = rest.join(':');
  if (kind === 'view' && live.savedViews.has(id)) return { kind: 'view', id };
  if (kind === 'category' && live.categories.has(id)) return { kind: 'category', id };
  return { kind: 'none' };
}

export function targetValue(target: ImportTarget): string {
  return target.kind === 'none' ? 'none' : `${target.kind}:${target.id}`;
}
