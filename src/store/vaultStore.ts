import { create } from 'zustand';
import {
  type Vault,
  loadVaultsFile,
  setActiveVaultId,
  probeVaultDir,
  addVault as addVaultToFile,
  updateVault as updateVaultInFile,
  applyVaultPatch,
  type VaultPatch,
  relocateVault as relocateVaultInFile,
  removeVault as removeVaultFromFile,
} from '../lib/vaultManager';
import { resetDbCache, getDb, withDbClosed } from '../lib/db';
import { clearSearchTextCache } from '../lib/searchText';
import { clearEntrySummaryCache } from '../lib/blocks/entrySummary';
import { drainSerialized } from '../lib/serialize';
import { reloadAllStores } from './moduleWiring';
import { detachDrafts, restoreDrafts } from './draftStore';
import { detachVaultPrefs, forgetVaultPrefs, loadVaultPrefs } from './vaultPrefs';
import { detachVaultWorkspace, forgetVaultWorkspace, loadVaultWorkspace } from './vaultWorkspace';
import { clearSessionState } from './sessionStore';
import { resetTabs } from './tabStore';
import { closePreview } from './previewStore';
import { useUndoStore } from './undoStore';
import { useSettingsStore } from './settingsStore';
import { withoutAutoLock } from '../lib/autoLock';
import { resolveOpenEdits, saveOpenEdits } from '../lib/openEdits';
import { changeVaultPassword, encryptVault, keyErrorOf, lockVault, type CreatedKey } from '../lib/vaultKeys';
import { ensureVaultReady, useVaultKeyStore, VAULT_KEY_CANCELLED } from './vaultKeyStore';
import { hideSplash } from '../lib/splash';

interface VaultStore {
  vaults: Vault[];
  activeVaultId: string;
  loaded: boolean;

  loadVaults: () => Promise<void>;
  /**
   * `false` if no switch happened because a running edit
   * should continue (`resolveOpenEdits`). `editsResolved`: the caller has
   * already settled that — the import, which asks its question before anything else.
   */
  switchVault: (id: string, options?: { editsResolved?: boolean }) => Promise<boolean>;
  addVault: (vault: Vault) => Promise<void>;
  updateVault: (id: string, patch: VaultPatch) => Promise<void>;
  relocateVault: (id: string, path: string) => Promise<void>;
  /** Resolves to whether the vault's folder is gone — `false` when it stayed
   *  because something else still lies in it (see `delete_vault_files`). */
  removeVault: (id: string, deleteFiles?: boolean) => Promise<boolean>;
  /**
   * Locked and not yet unlocked again — `AppShell` then shows only the
   * frame, so that no content remains behind the password prompt.
   */
  locked: boolean;
  /**
   * The active vault did not open: a successor after the open one was removed.
   * It stays active, so the picker can relocate or retry it, but there is no
   * way back to it until it opens (`retryOpen`).
   */
  openFailed: boolean;
  /**
   * The vault whose password was not given when it was to open — none open
   * now. The cockpit sets its settings still (`settings.json` is not
   * encrypted); a vault that failed for another reason is left alone. `''`: none.
   */
  lockedVaultId: string;
  /** Opens the active vault again, after `openFailed`. */
  retryOpen: () => Promise<void>;
  /**
   * New password, new vault key (`reencrypt.rs`). Afterwards everything is
   * reloaded — the images are named differently. `null` if a running
   * edit should continue.
   */
  changePassword: (currentPassword: string, newPassword: string) => Promise<ReencryptResult | null>;
  /**
   * Encrypts the open plain vault under `password` — for good, there is no
   * way back. Afterwards everything is reloaded, as after `changePassword`.
   */
  encryptActive: (password: string) => Promise<ReencryptResult | null>;
  /**
   * Locks the open vault, ends "remember on this device" for it and asks for
   * the password right away. Running edits are asked about first; `askAboutEdits: false`
   * (the lock after a while without input) saves them without asking.
   */
  lockActive: (options?: { askAboutEdits?: boolean }) => Promise<void>;
}

/** A re-encryption's new recovery key — and whether reloading afterwards failed. */
export type ReencryptResult = CreatedKey & { reopenFailed?: true };

/**
 * Runs a re-encryption of the open vault — new password, or encrypting a
 * plain one — and reloads everything afterwards: the images are named
 * differently. `null` if a running edit should continue.
 */
function reencryptActive(id: string, run: () => Promise<CreatedKey>): Promise<ReencryptResult | null> {
  // The lock after a while without input would be undone by the reload at the end.
  return withoutAutoLock(() => runReencryption(id, run));
}

async function runReencryption(id: string, run: () => Promise<CreatedKey>): Promise<ReencryptResult | null> {
  // Like a switch: settle open edits, write drafts out —
  // the re-encryption rewrites them under the new key.
  if (!(await resolveOpenEdits())) return null;
  await drainSerialized();
  await detachDrafts();
  let result: CreatedKey;
  try {
    result = await withDbClosed(run);
    // Encrypted from here on, even if reloading fails below.
    useVaultKeyStore.setState((s) => ({ encrypted: { ...s.encrypted, [id]: true } }));
  } catch (err) {
    // An error only occurs before the commit (afterwards Rust returns the new
    // key in any case): the vault is as it was, and opens on the
    // next `getDb()` as before.
    await restoreDrafts(id);
    throw err;
  }
  // The new recovery key is returned in any case — even
  // if the reload fails: the vault is under it from now on.
  try {
    await openActiveVault();
    return result;
  } catch (err) {
    console.error('[vault] reopen after re-encryption failed', err);
    if (keyErrorOf(err) === VAULT_KEY_CANCELLED) await closeToSetup(id);
    return { ...result, reopenFailed: true };
  }
}

/**
 * Whether a vault is open.
 *
 * Membership, not list length: `switchVault` rolls `activeVaultId` back to `''`
 * when a vault cannot be opened, and then the list is not empty but nothing is
 * active either. Both mean "no database" and both belong in the vault picker.
 */
export function hasActiveVault(state: Pick<VaultStore, 'vaults' | 'activeVaultId'>): boolean {
  return state.vaults.some((v) => v.id === state.activeVaultId);
}

/** The open vault's record, if there is one. */
export function activeVault(state: Pick<VaultStore, 'vaults' | 'activeVaultId'>): Vault | undefined {
  return state.vaults.find((v) => v.id === state.activeVaultId);
}

/**
 * Opens the active vault's database and refills every store.
 *
 * The caller has already made it the active one; where to go when it cannot be
 * opened is the caller's decision — switching goes back, deleting cannot.
 */
async function openActiveVault({ askPassword = false }: { askPassword?: boolean } = {}): Promise<void> {
  // Finish queued store writes of the old vault before the
  // connection beneath them is closed.
  await drainSerialized();
  // Drop cached connections so getDb() loads the vault that is active now.
  await resetDbCache();
  // Unlock or — for a new vault — set the password. Anyone who
  // cancels here ends up in the caller's error branch.
  const active = activeVault(useVaultStore.getState());
  if (active) await ensureVaultReady(active, { askPassword });
  await loadActiveVault().finally(hideSplash);
  // A vault is open: none is waiting locked any more.
  useVaultStore.setState({ lockedVaultId: '' });
}

/** What `openActiveVault` does past the password: the loading screen covers this part. */
async function loadActiveVault(): Promise<void> {
  // Before getDb(): its purge of the trash needs the vault's retention period
  // (see `loadForVault`). The gate (`ensureVaultReady`) has opened the
  // database and checked its schema already.
  await useSettingsStore.getState().loadForVault(useVaultStore.getState().activeVaultId);
  await getDb();
  // The tabs point into a vault by entry ID. The old vault's are saved and
  // put away now; the new vault's come back only once its drafts and stores
  // are loaded — a page that mounted earlier would read the old vault's
  // records (two vaults from one backup share ids) and take its Cancel
  // snapshot from them. The lists' working state does not carry over.
  detachVaultWorkspace();
  resetTabs();
  // The tag window belongs to the old vault (two vaults from one backup share tag ids).
  closePreview();
  clearSessionState();
  loadVaultPrefs(useVaultStore.getState().activeVaultId);
  // The drafts of the new vault; those of the old one only leave memory.
  await restoreDrafts(useVaultStore.getState().activeVaultId);
  // Undo entries reference rows of the old vault by id — drop them
  useUndoStore.getState().dismiss();
  // The global search holds the plain text of every entry under its id.
  // The ids of the vault just closed are never asked for again, so
  // their text would be a leak that grows with every switch.
  clearSearchTextCache();
  clearEntrySummaryCache();
  await reloadAllStores();
  loadVaultWorkspace(useVaultStore.getState().activeVaultId);
}

/**
 * No vault is open: the vault picker takes over, settings and
 * lists revert to the defaults. `vaults.json` keeps the active vault —
 * the next start asks for it again. `lockedId`: the vault whose password
 * was cancelled (`lockedVaultId`).
 */
export async function closeToSetup(lockedId = ''): Promise<void> {
  useVaultStore.setState({ activeVaultId: '', lockedVaultId: lockedId });
  await useSettingsStore.getState().clear();
  detachVaultPrefs();
  detachVaultWorkspace();
}

/** The vault that moves up when `id` leaves `list` — the same expectation as when closing a tab. */
function neighbourOf(list: readonly Vault[], id: string): Vault | undefined {
  const index = list.findIndex((v) => v.id === id);
  const remaining = list.filter((v) => v.id !== id);
  return remaining[Math.min(Math.max(index, 0), remaining.length - 1)];
}

/**
 * With no vault open: the cockpit shows `vault`'s settings without opening it,
 * as it shows a locked vault's; `removeVault` has made it `vaults.json`'s
 * active vault, so the next start begins with it. A vault whose folder is
 * missing or denied has no settings to show, nor has `undefined` (none left):
 * the cockpit then offers what needs no vault. (The locked vault's settings
 * are otherwise read by `VaultPicker`; here the store reads them itself.)
 */
async function showInCockpit(vault: Vault | undefined): Promise<void> {
  useVaultStore.setState({ lockedVaultId: '' });
  if (vault) {
    try {
      if ((await probeVaultDir(vault.path)).has_db) {
        await useSettingsStore.getState().loadForVault(vault.id);
        return;
      }
    } catch (e) {
      console.warn('[vault] reading the settings of the vault shown next failed', e);
    }
  }
  await useSettingsStore.getState().clear();
}

export const useVaultStore = create<VaultStore>((set, get) => ({
  vaults: [],
  // Empty, not 'default': until `loadVaults()` is done — and during the
  // first start altogether — there is no active vault, and that must not
  // disguise itself as an id the registry may not know at all.
  activeVaultId: '',
  loaded: false,
  locked: false,
  openFailed: false,
  lockedVaultId: '',

  retryOpen: async () => {
    await openActiveVault();
    set({ openFailed: false });
  },

  loadVaults: async () => {
    const data = await loadVaultsFile();
    set({ vaults: data.vaults, activeVaultId: data.activeVaultId, loaded: true });
  },

  switchVault: async (id, { editsResolved = false } = {}) => {
    const previous = get().activeVaultId;
    if (id === previous) return true;
    // The switch takes every open page down (the tabs come back with the
    // vault, the editors do not) — first settle what happens to running edits.
    if (!editsResolved && !(await resolveOpenEdits())) return false;

    // Persist new active vault
    await setActiveVaultId(id);
    set({ activeVaultId: id });

    // A vault whose folder is gone fails here — and must not stay the active
    // one, or the next start comes up on a vault that cannot be opened.
    try {
      await openActiveVault();
    } catch (err) {
      await setActiveVaultId(previous);
      set({ activeVaultId: previous });
      await resetDbCache();
      // The settings of the failed vault may have already taken hold.
      // If the old ones cannot be restored, the store writes
      // nowhere any more — otherwise the next change would land in the wrong vault.
      const restored = hasActiveVault(get()) && await useSettingsStore.getState().loadForVault(previous).then(
        () => true,
        (e) => { console.error('[vault] could not restore settings', e); return false; },
      );
      if (!restored) await useSettingsStore.getState().clear();
      // Reassign the drafts to the old vault as well — otherwise
      // the next change would write into the failed vault's folder.
      if (hasActiveVault(get())) {
        await restoreDrafts(previous);
        loadVaultPrefs(previous);
        // The stores may already hold part of the failed vault: the previous
        // vault's tabs come back only over its own reloaded records.
        await reloadAllStores().then(
          () => loadVaultWorkspace(previous),
          (e: unknown) => console.error('[vault] reloading the previous vault failed', e),
        );
      } else {
        detachVaultPrefs();
        detachVaultWorkspace();
      }
      // Unlocked and then not opened after all (e.g. a vault from another
      // version): the key does not stay in memory.
      void lockVault(id).catch((e) => console.warn('[vault] lock failed', e));
      throw err;
    }
    set({ openFailed: false });
    // The vault being left is locked: its key does not stay in
    // memory while another one is open.
    if (previous) void lockVault(previous).catch((e) => console.warn('[vault] lock failed', e));
    return true;
  },

  addVault: async (vault: Vault) => {
    await addVaultToFile(vault);
    set((s) => ({ vaults: [...s.vaults, vault] }));
  },

  updateVault: async (id: string, patch: VaultPatch) => {
    await updateVaultInFile(id, patch);
    set((s) => ({
      vaults: s.vaults.map((v) => (v.id === id ? applyVaultPatch(v, patch) : v)),
    }));
  },

  relocateVault: async (id: string, path: string) => {
    await relocateVaultInFile(id, path);
    set((s) => ({ vaults: s.vaults.map((v) => (v.id === id ? { ...v, path } : v)) }));
  },

  removeVault: async (id: string, deleteFiles = false) => {
    if (!get().vaults.some((v) => v.id === id)) return true;
    const wasActive = id === get().activeVaultId;
    // Before removing: a deferred draft write would otherwise place a
    // `drafts.json` in the folder that is about to disappear.
    if (wasActive) await detachDrafts();
    // None open, and this is the vault the cockpit shows or the next start
    // would begin with (the locked one): its neighbour takes both roles.
    const remembered = !wasActive && !get().activeVaultId && (
      get().lockedVaultId === id
      || useSettingsStore.getState().vaultId === id
      || (await loadVaultsFile()).activeVaultId === id
    );

    // The change of active vault belongs in the same write as the removal:
    // in between, `vaults.json` would otherwise hold an active vault that is no
    // longer in its own list — the state that
    // `getActiveVaultPath()` answers with NO_ACTIVE_VAULT. The successor of
    // an open vault is not decided yet, so for now to nobody; a remembered
    // one's neighbour is, from the list as it is at the write.
    let dirRemoved = true;
    let shownNext: Vault | undefined;
    const removeFromFile = async () => {
      if (remembered) shownNext = neighbourOf(get().vaults, id);
      const nextActiveId = wasActive ? '' : remembered ? (shownNext?.id ?? '') : undefined;
      dirRemoved = await removeVaultFromFile(id, deleteFiles, nextActiveId);
    };

    // The file must be unlocked — and stay so until it is gone. Otherwise
    // a debounced save timer from an editor reopens exactly the file
    // that is about to disappear. Only the active vault has an open
    // connection at all; for any other, closing would merely be an
    // aborted query in the middle of operation.
    if (deleteFiles && wasActive) await withDbClosed(removeFromFile);
    else await removeFromFile();
    forgetVaultPrefs(id);
    forgetVaultWorkspace(id);
    // A vault that is gone is backed up no more. Only now: if the removal
    // fails, the vault stays chosen. Dynamic: `autoBackup` reads this store.
    void import('../lib/autoBackup')
      .then(({ dropFromAutoBackup }) => dropFromAutoBackup(id))
      .catch((e: unknown) => console.warn('[vault] dropping from the automatic backup failed', e));
    // A removed vault is locked too, and its remembered key leaves the
    // keychain — with the files Rust has done both already; without them the
    // key would otherwise stay in memory and in the keychain. A keychain that
    // refuses (a macOS prompt declined) does not stop the removal: the entry
    // is orphaned, not a way in — the folder, added again, gets a new id.
    void lockVault(id, { forget: true }).catch((e) => console.warn('[vault] lock or keychain cleanup failed', e));

    // Position and remaining list both fresh: between entry and here
    // there are several awaits in which an `addVault` may have lengthened the list.
    // A position remembered beforehand would afterwards point at the wrong
    // neighbour.
    const list = get().vaults;
    const remaining = list.filter((v) => v.id !== id);
    if (!wasActive) {
      set({ vaults: remaining });
      if (remembered) await showInCockpit(shownNext && remaining.find((v) => v.id === shownNext?.id));
      return dirRemoved;
    }

    // The neighbour moves up. Without one the app falls into the vault picker.
    const successor = neighbourOf(list, id);
    if (!successor) {
      set({ vaults: remaining, activeVaultId: '' });
      // As in the error case above: without a vault the defaults apply again.
      await useSettingsStore.getState().clear();
      return dirRemoved;
    }

    await setActiveVaultId(successor.id);
    // A single `set`: if there were a render in between in which
    // `activeVaultId` points into the void, `AppShell` would clear the shell content —
    // including the modal in which the deletion is currently happening.
    set({ vaults: remaining, activeVaultId: successor.id });
    // If opening fails, the successor still remains the active one: it is in
    // the list, the vault picker stays up and shows the error, and from
    // there it can be relocated or another chosen. Falling back to ''
    // would mean throwing the user into the setup without a word.
    // Different if the user themself cancels unlocking the successor:
    // then no vault is open, and the setup is the honest answer.
    try {
      await openActiveVault();
    } catch (err) {
      if (keyErrorOf(err) !== VAULT_KEY_CANCELLED) {
        set({ openFailed: true });
        throw err;
      }
      await closeToSetup(successor.id);
    }
    return dirRemoved;
  },

  changePassword: (currentPassword, newPassword) => {
    const id = get().activeVaultId;
    return reencryptActive(id, () => changeVaultPassword(id, currentPassword, newPassword));
  },

  encryptActive: (password) => {
    const id = get().activeVaultId;
    // Not remembered: the switch in Cockpit → Security offers it afterwards.
    return reencryptActive(id, () => encryptVault(id, password, undefined));
  },

  lockActive: async ({ askAboutEdits = true } = {}) => {
    if (askAboutEdits) {
      if (!(await resolveOpenEdits())) return;
    } else {
      await saveOpenEdits();
    }
    await drainSerialized();
    await detachDrafts();
    const id = get().activeVaultId;
    set({ locked: true });
    try {
      // Locking ends "remember on this device": afterwards the password is
      // needed, after a restart too. A keychain that does not answer fails
      // only that part — the key has left memory and the databases are closed
      // before it is asked — so the password question still follows.
      await withDbClosed(() => lockVault(id, { forget: true }).catch((e: unknown) => {
        console.error('[vault] forgetting the remembered key failed', e);
      }));
      await openActiveVault({ askPassword: true });
    } catch (err) {
      // Not unlocked — cancelled or failed: no vault is open,
      // the vault picker takes over. Never back to the old content without a database.
      const cancelled = keyErrorOf(err) === VAULT_KEY_CANCELLED;
      if (!cancelled) console.error('[vault] lock failed', err);
      await closeToSetup(cancelled ? id : '');
    } finally {
      set({ locked: false });
    }
  },
}));
