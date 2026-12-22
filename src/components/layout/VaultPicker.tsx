import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { ChevronLeft } from '../../lib/emeraldIconSet';
import { activeVault, hasActiveVault, useVaultStore } from '../../store/vaultStore';
import { ensureVaultReady, useVaultKeyStore, VAULT_KEY_CANCELLED } from '../../store/vaultKeyStore';
import { closeVaultPicker, openSettingsPage, setSettingsBlocked, useVaultPickerStore } from '../../store/vaultPickerStore';
import { hasOpenModal } from '../ui/Modal';
import { useImportWindowStore } from '../../store/importWindowStore';
import { useImportDrop } from '../../hooks/useImportDrop';
import StartBrand from './start/StartBrand';
import SettingsPage from './start/SettingsPage';
import { VAULTS_PAGE, canOpenSettingsPage } from './start/settingsPages';
import { keyErrorOf } from '../../lib/vaultKeys';
import { vaultOpenErrorKey } from '../../lib/db';
import { hideLoadingScreen, hideSplash, showLoadingScreen } from '../../lib/splash';
import { CreateRow, OpenVaultTile, VaultRow } from './PickerRows';
import { RemoveVaultModal, VaultEditModal } from './VaultEditModal';
import { DEFAULT_VAULT_LOOK, type VaultLook } from '../../lib/vaultSymbols';
import LegacyVaultTiles from '../../legacyConverter/ui/LegacyVaultTiles';
import {
  DB_FILE,
  NEW_VAULT_TARGET_ERROR_KEY,
  folderName,
  newVaultBaseDir,
  newVaultRecord,
  newVaultTarget,
  parentDir,
  probeNewVaultTarget,
  probeVaultDir,
  splitPath,
  type Vault as VaultRecord,
} from '../../lib/vaultManager';

// "From backup": the import window, here where no vault need be open.
const ImportModal = lazy(() => import('./import/ImportModal'));

/** The create row, if open. Name, sign and colour of an existing vault are
    set from its card's pencil (`VaultEditModal`), deleting it in the open vault's danger zone. */
type Editor =
  | { kind: 'none' }
  | {
      kind: 'create';
      name: string;
      look: VaultLook;
      /** `{Documents}/Emerald Vaults`, resolved once when the row is opened. */
      baseDir: string | null;
      /** Chosen by hand — then takes `baseDir` out of the running. */
      customPath: string | null;
    };

/** The brand column's width, dragged as the entry list's is, kept the same way
 *  (`AppShell`): in `localStorage`, for this installation. */
const BRAND_WIDTH_KEY = 'start-brand-width';
/** Room for the mark beside the name. */
const BRAND_MIN = 250;
const BRAND_MAX = 560;
const BRAND_DEFAULT = 272;
/** What the sheet keeps however far the handle goes. */
const SHEET_MIN = 480;

const clampBrand = (width: number) =>
  Math.round(Math.max(BRAND_MIN, Math.min(BRAND_MAX, window.innerWidth - SHEET_MIN, width)));

function loadBrandWidth(): number {
  const saved = Number(localStorage.getItem(BRAND_WIDTH_KEY));
  return clampBrand(saved > 0 ? saved : BRAND_DEFAULT);
}

// ── picker ───────────────────────────────────────────────────────────────────

/**
 * The start view, the settings page: its own view in the main window, not a modal
 * and not a second window, so there is one set of stores and the question
 * about unsaved edits stays where the edits are.
 *
 * `AppShell` shows it instead of the shell when no vault is open (first start,
 * the last vault removed, the vault to start with did not open or its password
 * was cancelled) and when it is asked for (`openVaultPicker`). It fills the
 * window as the shell does: the brand on the frame at the left, and on the
 * sheet one page of settings (`SettingsPage`) — the app's sections, the open
 * vault's, and "Vaults", the vaults as cards. A card opens its vault and the
 * settings page stays: the vault's sections then show on the left. There is no
 * vault's settings without that vault open. The way back to the open vault is
 * the row above or Escape.
 */
export default function VaultPicker() {
  const { t } = useTranslation();
  const vaults = useVaultStore((s) => s.vaults);
  const activeVaultId = useVaultStore((s) => s.activeVaultId);
  const current = useVaultStore(activeVault);
  const openFailed = useVaultStore((s) => s.openFailed);
  const switchVault = useVaultStore((s) => s.switchVault);
  const addVault = useVaultStore((s) => s.addVault);
  const relocateVault = useVaultStore((s) => s.relocateVault);
  const removeVault = useVaultStore((s) => s.removeVault);
  const lockActive = useVaultStore((s) => s.lockActive);
  // Whether the open vault has a password — what it can be locked with.
  const activeEncrypted = useVaultKeyStore((s) => s.encrypted[activeVaultId] === true);
  const notice = useVaultPickerStore((s) => s.notice);
  const page = useVaultPickerStore((s) => s.page);
  // The vault whose settings the settings page shows: the open one, and only that.
  const openVault = current && !openFailed ? current : null;
  // A vault's section only with a vault open; otherwise "Vaults".
  const shownPage = canOpenSettingsPage(page, openVault !== null) ? page : VAULTS_PAGE;
  // A page that must not be left right now: the security page with a new
  // recovery key not yet stored, or a re-encryption under way.
  const pageBlocked = useVaultPickerStore((s) => s.blocked);
  const blockPage = setSettingsBlocked;

  const [editor, setEditor] = useState<Editor>({ kind: 'none' });
  // Over the window opened by "From backup", a dragged-in file is its next one.
  const importOpen = useImportWindowStore((s) => s.open);
  useImportDrop(importOpen);
  // The vault whose pencil is open, and one out of reach asked to come off the list.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removingAskId, setRemovingAskId] = useState<string | null>(null);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  // 'missing' = folder not found, 'denied' = there, but no access.
  // The difference is that between "look elsewhere" and "allow access".
  const [unreachable, setUnreachable] = useState<Map<string, 'missing' | 'denied'>>(new Map());
  const [error, setError] = useState('');
  const [brandWidth, setBrandWidth] = useState(loadBrandWidth);
  const drag = useRef<{ x: number; width: number } | null>(null);
  // Set together with the state: the release may come before the render.
  const brandWidthRef = useRef(brandWidth);

  // The loading screen of a start that ends here goes once the picker is
  // there (`AppShell` leaves it to this effect).
  useEffect(() => { hideSplash(); }, []);

  // Focus starts at the open page's heading — not on whatever had it in the shell.
  useEffect(() => {
    document.querySelector<HTMLElement>('.settings-page-head-title')?.focus();
  }, []);

  // Escape goes back to the open vault, as "Back" does — not while a page
  // must not be left, a row is being created, a dialog is up or a field has the key.
  const canGoBack = openVault !== null && switchingId === null;
  const editorOpen = editor.kind !== 'none';
  useEffect(() => {
    if (!canGoBack || pageBlocked || editorOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const target = e.target;
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (hasOpenModal()) return;
      closeVaultPicker();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [canGoBack, editorOpen, pageBlocked]);

  // Which vaults are still where vaults.json says they are. A folder on an
  // unplugged drive, or one that was renamed, has to be visible as such rather
  // than only failing at the moment it is switched to.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const state = new Map<string, 'missing' | 'denied'>();
      for (const v of vaults) {
        try {
          const probe = await probeVaultDir(v.path);
          if (probe.denied) state.set(v.id, 'denied');
          else if (!probe.exists) state.set(v.id, 'missing');
        } catch {
          state.set(v.id, 'missing');
        }
      }
      if (!cancelled) setUnreachable(state);
    })();
    return () => { cancelled = true; };
  }, [vaults]);

  const closeEditor = () => setEditor({ kind: 'none' });

  /** Merges a pick into the open editor's latest look — from the updater, not
   *  this render's `editor`, so a sign and a colour picked in quick succession
   *  both land. */
  const changeLook = (change: Partial<VaultLook>) =>
    setEditor((e) => (e.kind === 'create' ? { ...e, look: { ...e.look, ...change } } : e));

  /** Resolves the default location before the row opens, so it shows a real
   *  path from the first frame instead of a placeholder. */
  const openCreateRow = useCallback(async () => {
    const baseDir = await newVaultBaseDir().catch(() => null);
    setEditor({ kind: 'create', name: '', look: DEFAULT_VAULT_LOOK, baseDir, customPath: null });
  }, []);

  /**
   * Opens a vault — what a card's click does — and stays on the settings page,
   * which then shows that vault's sections. The password comes first; a
   * cancelled one leaves the vault open before as it was. Then the loading
   * screen covers the switch.
   *
   * The picker stays up through all of it and after (`open`), also where it
   * only showed for want of a vault: `switchVault` makes the vault active
   * before it is opened, and the shell must not mount on a database that is
   * still locked.
   */
  async function choose(id: string): Promise<void> {
    if (switchingId) return;
    const state = useVaultStore.getState();
    const vault = state.vaults.find((v) => v.id === id);
    if (!vault) return;
    // The open vault is open already — unless it is one that failed to open,
    // which is tried again instead.
    const retry = id === state.activeVaultId && state.openFailed;
    if (id === state.activeVaultId && !retry) return;
    setSwitchingId(id);
    setError('');
    useVaultPickerStore.setState({ open: true, notice: null });
    try {
      await ensureVaultReady(vault);
      showLoadingScreen();
      // The open edits were settled when the picker opened (`openVaultPicker`).
      if (retry) await useVaultStore.getState().retryOpen();
      else await switchVault(id, { editsResolved: true });
    } catch (e) {
      // Both covers: `ensureVaultReady` puts the loading screen back after a
      // question (`resumeSplash`), and a switch that fails early never ends it.
      hideLoadingScreen();
      hideSplash();
      setSwitchingId(null);
      // Cancelling is not an error: the user did not want to enter the password.
      if (keyErrorOf(e) === VAULT_KEY_CANCELLED) return;
      console.error('[vault] switch failed', e);
      setError(t(vaultOpenErrorKey(e, 'vault.switchFailed')));
      // The error shows above the vaults: a page (Unlock on Security) gives way to it.
      openSettingsPage(VAULTS_PAGE);
      return;
    }
    setSwitchingId(null);
    // Two frames: the shell has painted at its own size before the cover goes.
    // With a timer beside them: a hidden or covered window gets no frames,
    // and the cover must not wait until someone looks at it.
    requestAnimationFrame(() => requestAnimationFrame(hideLoadingScreen));
    setTimeout(hideLoadingScreen, 250);
  }

  /**
   * Every action here has the same shape: clear the previous message, do the
   * thing, and show one shared message if it throws. Without the clearing step
   * a stale error outlives the next successful action.
   */
  async function run(label: string, action: () => Promise<void>) {
    setError('');
    try {
      await action();
    } catch (e) {
      if (keyErrorOf(e) === VAULT_KEY_CANCELLED) return;
      console.error(`[vault] ${label} failed`, e);
      setError(t('vault.saveFailed'));
    }
  }

  async function pickFolder(): Promise<string | null> {
    const picked = await openDialog({ directory: true, multiple: false });
    if (typeof picked !== 'string') return null;
    setError('');
    return picked;
  }

  /**
   * Picks the vault's database rather than its folder.
   *
   * A directory dialog lists no files, so nothing in it shows whether the
   * folder holds a vault at all — the answer only arrived after confirming.
   * Filtered on `.db`, the database is visible while choosing; the folder is
   * its parent.
   */
  async function pickVaultDir(): Promise<string | null> {
    const picked = await openDialog({
      multiple: false,
      title: t('vault.openDbFile'),
      filters: [{ name: t('vault.dbFileFilter'), extensions: ['db'] }],
    });
    if (!picked) return null;
    const file = typeof picked === 'string' ? picked : picked[0];
    // The filter lets every `.db` through. If any were allowed here, then
    // `~/Documents/foreign.db` would make the folder `~/Documents` the vault
    // directory — with `images/` in it and with "Delete files" applied to it.
    if (splitPath(file).leaf !== DB_FILE) {
      setError(t('vault.folderHasNoVault'));
      return null;
    }
    return parentDir(file);
  }

  /** Shared gate for opening and relocating: the folder has to be reachable
   *  and actually hold a vault. Returns `false` once the reason is displayed. */
  async function requireVaultDir(path: string): Promise<boolean> {
    const probe = await probeVaultDir(path);
    // `denied` first: a denied probe reports has_db=false and would
    // otherwise pass as "no vault in this folder".
    if (probe.denied) {
      setError(t('vault.accessDenied'));
      return false;
    }
    if (!probe.has_db) {
      setError(t('vault.folderHasNoVault'));
      return false;
    }
    return true;
  }

  /** Adds a vault to the list. With no vault open it is opened right away —
   *  there is nothing else to go back to. */
  async function adoptVault(record: VaultRecord) {
    const hadActive = hasActiveVault(useVaultStore.getState());
    await addVault(record);
    if (!hadActive) await choose(record.id);
  }

  async function commitCreate(pending: Extract<Editor, { kind: 'create' }>) {
    const name = pending.name.trim();
    if (!name) return;
    const target = newVaultTarget(pending.baseDir, pending.customPath, name);
    await run('create', async () => {
      // Check first, then close the editor: otherwise name and folder are
      // gone as soon as the folder is unsuitable.
      if (target) {
        const problem = await probeNewVaultTarget(target);
        if (problem) {
          setError(t(NEW_VAULT_TARGET_ERROR_KEY[problem]));
          return;
        }
      }
      closeEditor();
      await adoptVault(await newVaultRecord(name, { path: target ?? undefined, ...pending.look }));
    });
  }

  /** Adds a vault that already exists on disk — the route for a folder carried
      over from another machine. */
  async function handleOpenExisting() {
    closeEditor();
    const path = await pickVaultDir();
    if (!path) return;
    await run('open', async () => {
      if (!(await requireVaultDir(path))) return;
      if (vaults.some((v) => v.path === path)) {
        setError(t('vault.alreadyOpen'));
        return;
      }
      await adoptVault(await newVaultRecord(folderName(path), { path }));
    });
  }

  async function handleRelocate(id: string) {
    const path = await pickVaultDir();
    if (!path) return;
    await run('relocate', async () => {
      if (!(await requireVaultDir(path))) return;
      // Two vaults on one folder would be two ids on one database —
      // and "Delete files" on one would pull the rug out from under the other.
      if (vaults.some((v) => v.id !== id && v.path === path)) {
        setError(t('vault.alreadyOpen'));
        return;
      }
      // No manual cleanup of `missing` — the changed vault list
      // makes the probe effect run again anyway.
      await relocateVault(id, path);
    });
  }

  async function handleRemove(id: string, deleteFiles: boolean) {
    // A second click during the first would compute its successor from a
    // state that no longer exists — and `delete_vault_files` would no
    // longer find the id in the registry.
    if (removingId) return;
    setRemovingId(id);
    setError('');
    try {
      const dirRemoved = await removeVault(id, deleteFiles);
      // Its sections are gone with it: back to the vaults, where a notice shows.
      openSettingsPage(VAULTS_PAGE);
      // Not an error: `delete_vault_files` only removes its own files
      // and leaves the folder in place as soon as anything else is in it —
      // the notice merely says that it is still there.
      if (deleteFiles && !dirRemoved) setError(t('vault.deleteFilesLeftover'));
    } catch (e) {
      console.error('[vault] remove failed', e);
      // The vault that moves up may be one this version refuses: say so.
      setError(t(vaultOpenErrorKey(e, 'vault.saveFailed')));
      openSettingsPage(VAULTS_PAGE);
    } finally {
      setRemovingId(null);
    }
  }

  const busy = switchingId !== null;

  return (
    <div
      className="picker-frame relative flex flex-1 min-h-0"
      onPointerMove={(e) => {
        if (!drag.current) return;
        brandWidthRef.current = clampBrand(drag.current.width + e.clientX - drag.current.x);
        setBrandWidth(brandWidthRef.current);
      }}
      onPointerUp={() => {
        if (!drag.current) return;
        drag.current = null;
        localStorage.setItem(BRAND_WIDTH_KEY, String(brandWidthRef.current));
      }}
    >
      <StartBrand width={brandWidth} />
      {/* In the frame, not in the brand: it reaches over onto the sheet. */}
      <div
        className="sidebar-resize-handle"
        style={{ left: brandWidth - 3 }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, width: brandWidth };
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
      />
      <main className="app-main app-sheet-main picker-sheet flex flex-col min-w-0">
        {/* The way back as in an open entry: the row above, a chevron and where it leads. */}
        <div className="start-back-row">
          {canGoBack && (
            <button type="button" className="entry-back-link" disabled={pageBlocked} onClick={closeVaultPicker}>
              <ChevronLeft size={14} className="flex-shrink-0" />
              <span>{t('start.back')}</span>
            </button>
          )}
        </div>

        <div className="start-content">
          <SettingsPage
            page={shownPage}
            blocked={pageBlocked}
            vault={openVault}
            vaultCount={vaults.length}
            vaultId={openVault?.id ?? ''}
            onBlockClose={blockPage}
            onRemoveVault={(deleteFiles) => (openVault ? handleRemove(openVault.id, deleteFiles) : Promise.resolve())}
            vaultsPage={(
              <>
                {/* With no vault at all the page holds only the tile to create or open one. */}
                {vaults.length > 0 && <p className="settings-page-lead">{t('start.vaultsLead')}</p>}
                {(notice || error) && (
                  <p className="text-xs text-danger">{notice ? t(notice) : error}</p>
                )}
                <ul className="start-tiles">
                  {vaults.map((v) => (
                    <li key={v.id}>
                      <VaultRow
                        vault={v}
                        isActive={v.id === openVault?.id}
                        canRetry={v.id === activeVaultId && openFailed}
                        unreachable={unreachable.get(v.id) ?? null}
                        isSwitching={switchingId === v.id}
                        busy={busy}
                        canLock={v.id === openVault?.id && activeEncrypted}
                        onSwitch={() => { void choose(v.id); }}
                        onEdit={() => setEditingId(v.id)}
                        onLock={() => { void lockActive(); }}
                        onRelocate={() => handleRelocate(v.id)}
                        onRemove={() => setRemovingAskId(v.id)}
                      />
                    </li>
                  ))}
                  <LegacyVaultTiles disabled={busy} />
                  <li>
                    {editor.kind === 'create' ? (
                      <CreateRow
                        name={editor.name}
                        look={editor.look}
                        baseDir={editor.baseDir}
                        customPath={editor.customPath}
                        onChangeName={(name) => setEditor({ ...editor, name })}
                        onChangeLook={changeLook}
                        onPickFolder={async () => {
                          const customPath = await pickFolder();
                          if (customPath) setEditor({ ...editor, customPath });
                        }}
                        onResetFolder={() => setEditor({ ...editor, customPath: null })}
                        onCommit={() => commitCreate(editor)}
                        onCancel={closeEditor}
                      />
                    ) : (
                      <OpenVaultTile
                        disabled={busy}
                        onCreate={openCreateRow}
                        onOpenExisting={handleOpenExisting}
                        onFromBackup={() => { closeEditor(); setError(''); useImportWindowStore.getState().showBackup(); }}
                      />
                    )}
                  </li>
                </ul>
              </>
            )}
          />
        </div>
      </main>
      {importOpen && (
        <Suspense fallback={null}>
          <ImportModal />
        </Suspense>
      )}
      {editingId && <VaultEditModal vaultId={editingId} onClose={() => setEditingId(null)} />}
      {removingAskId && (
        <RemoveVaultModal
          vaultId={removingAskId}
          onRemove={() => handleRemove(removingAskId, false)}
          onClose={() => setRemovingAskId(null)}
        />
      )}
    </div>
  );
}
