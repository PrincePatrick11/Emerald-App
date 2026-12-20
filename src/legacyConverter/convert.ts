import { invoke } from '@tauri-apps/api/core';
import i18n from '../i18n';
import { closeArchive, EmeraldNotice, noticeFor, openArchiveAsking } from '../lib/emerald/file';
import { importDatabase, openedVaultFile, vaultManifestOf } from '../lib/dbBackup';
import { withoutAutoLock } from '../lib/autoLock';
import { resolveOpenEdits } from '../lib/openEdits';
import { keyErrorOf } from '../lib/vaultKeys';
import { VAULT_KEY_CANCELLED } from '../store/vaultKeyStore';
import { listLegacyVaults, markConverted, type LegacyVault } from './legacyVaults';
import { LegacyNotice } from './notice';
import { liftToV31 } from './oldSchema';
import { intakeBackup, isTestBuildBackup, parseLegacyBackup, parsedJson } from './intake/backup';
import { intakeEmeraldFile } from './intake/emeraldFile';
import { cleanup, openOldEmpty, openOldVault, openTarget } from './scratch';
import { appPictureIO } from './appIo';
import { writeConvertedArchive } from './archive';
import { createPictureResolver } from './pictures';
import { translate } from './translate';
import { buildVaultContent } from './output/vaultFile';
import { buildItemsManifest } from './output/itemsFile';
import type { Sql } from './types';

/**
 * The converter's two ways in. Both end in an ordinary current file in the
 * converter's own folder, which the ordinary import then reads:
 *
 * - a 0.1.x vault of the vault list → a `.vault.emerald`, imported at once as
 *   a new vault (name and place from the convert dialog, then the password);
 * - an old `.emeralddb` or `.emerald` chosen in the import window → a
 *   `.vault.emerald` or an `.emerald`, which the window then shows as if the
 *   user had chosen it.
 *
 * The old data is only read: a vault is copied before anything touches it.
 */

/**
 * One conversion at a time: both ways in share the scratch databases
 * (`legacy/old`, `legacy/new`), and a second one would replace the first's.
 */
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => undefined);
  return run;
}

/** A failure as the user reads it: a known file error with its notice (too large, outside the folders …). */
function asNotice(err: unknown): unknown {
  if (err instanceof EmeraldNotice || err instanceof LegacyNotice) return err;
  const notice = noticeFor(err);
  return notice ? new EmeraldNotice(notice) : err;
}

/** What a conversion left in the converter's folder. */
interface Converted {
  kind: 'vault' | 'items';
  /** The converted file — unprotected, its name its own; removed by `cleanup(path)`. */
  path: string;
}

/**
 * Translates the filled old scratch database `old` (at v31) and writes the
 * converted file. `embedded`: the pictures a backup or file carried.
 */
async function writeConverted(
  old: Sql,
  kind: Converted['kind'],
  embedded: ReadonlyMap<string, string>,
  /** The old file's own date; none for a vault or an `.emerald`, which carry no export date. */
  exportedAt = '',
): Promise<Converted> {
  const resolver = createPictureResolver(appPictureIO(embedded));
  const model = await translate(old, resolver, i18n.language);
  let manifest: string;
  if (kind === 'vault') {
    const { content } = await buildVaultContent(model, await openTarget(), i18n.t);
    // `converted`: the import keeps every old category and its emoji (`EmeraldVaultManifest.converted`).
    manifest = JSON.stringify(vaultManifestOf({ ...content, exportedAt, converted: true }));
  } else {
    manifest = JSON.stringify({ ...buildItemsManifest(model), exportedAt });
  }
  return { kind, path: await writeConvertedArchive(kind, manifest, resolver) };
}

/**
 * Converts the 0.1.x vault `vault` into a new vault at `target`. `false`:
 * nothing happened — edits kept open, or its password cancelled. Other
 * failures throw, an `EmeraldNotice` with a text for the user.
 */
export function convertLegacyVault(vault: LegacyVault, target: { name: string; path?: string }): Promise<boolean> {
  return oneAtATime(() => convertVault(vault, target));
}

async function convertVault(vault: LegacyVault, target: { name: string; path?: string }): Promise<boolean> {
  // A new vault closes every tab — first settle what happens to edits in progress.
  if (!(await resolveOpenEdits())) return false;
  let converted: string | undefined;
  try {
    return await withoutAutoLock(async () => {
      const old = await openOldVault(vault.id);
      await liftToV31(old);
      const { path } = await writeConverted(old, 'vault', new Map());
      converted = path;
      await cleanup();
      const opened = await openArchiveAsking(path);
      if (!opened) return false;
      try {
        // Noted before the import: a new vault reloads the app when it is
        // opened, and nothing after the import runs then.
        const before = (await listLegacyVaults()).find((v) => v.id === vault.id)?.converted ?? false;
        markConverted(vault.id);
        try {
          await importDatabase(await openedVaultFile(opened), 'add-vault', target);
        } catch (err) {
          markConverted(vault.id, before);
          throw err;
        }
        return true;
      } finally {
        closeArchive(opened.ticket);
      }
    });
  } catch (err) {
    // Cancelled at the new vault's password: not an error, just no vault.
    if (keyErrorOf(err) === VAULT_KEY_CANCELLED) return false;
    const notice = asNotice(err);
    if (notice instanceof EmeraldNotice) throw notice;
    throw new EmeraldNotice(err instanceof Error ? err.message : String(err));
  } finally {
    await cleanup(converted);
  }
}

/**
 * Lets go of a converted file once the import window is done with it — in
 * line with the conversions: removing it closes and clears the scratch
 * databases too, which must not happen under one still running.
 */
export function releaseConverted(path: string): Promise<void> {
  return oneAtATime(() => cleanup(path));
}

/** What Rust answers for a file that is not text — never a file of 0.1.x, which wrote JSON. */
const NOT_TEXT = 'EMERALD_UNREADABLE';

/**
 * Converts the old `.emeralddb` or `.emerald` at `path` — a file the user
 * chose — into a current file in the converter's folder, for the import
 * window. Removed again with `cleanup(path)` once the window lets go of it.
 * Not a 0.1.x file: `LegacyNotice`, before anything is written.
 */
export function convertLegacyFile(path: string): Promise<Converted> {
  return oneAtATime(() => convertFile(path)).catch((err: unknown) => { throw asNotice(err); });
}

async function convertFile(path: string): Promise<Converted> {
  const text = await invoke<string>('legacy_read_source', { path }).catch((err: unknown) => {
    throw err === NOT_TEXT ? new LegacyNotice(i18n.t('legacyConverter.notLegacy')) : err;
  });
  const parsed = parsedJson(text);
  const backup = parseLegacyBackup(parsed);
  // A 0.2.0 test build's backup: refused before anything is written.
  if (!backup && isTestBuildBackup(parsed)) throw new LegacyNotice(i18n.t('emeraldImport.oldVersion'));
  try {
    const old = await openOldEmpty();
    if (backup) {
      return await writeConverted(old, 'vault', await intakeBackup(parsed, old), backup.exportedAt);
    }
    return await writeConverted(old, 'items', await intakeEmeraldFile(parsed, old));
  } finally {
    // The scratch databases are done with; the converted file stays for the import.
    await cleanup();
  }
}
