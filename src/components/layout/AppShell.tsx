import { memo, useEffect, useMemo, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { useTranslation } from 'react-i18next';
import { useUIStore } from '../../store/uiStore';
import { reloadAllStores } from '../../store/moduleWiring';
import { activeVault, closeToSetup, hasActiveVault, useVaultStore } from '../../store/vaultStore';
import { useVaultPickerStore } from '../../store/vaultPickerStore';
import { useDeviceStore } from '../../store/deviceStore';
import { useSettingsStore } from '../../store/settingsStore';
import { invoke } from '@tauri-apps/api/core';
import { runMenuAction, NATIVE_MENU_EVENTS } from '../../lib/menuActions';
import { hideSplash } from '../../lib/splash';
import TitleBar from './titlebar/TitleBar';
import LeftSidebarRailBase from './LeftSidebarRail';
import LeftSidebarEntryListBase from './LeftSidebarEntryList';
import AreaNodeView from './areas/AreaNodeView';
import VaultPicker from './VaultPicker';
import VaultKeyDialog from './VaultKeyDialog';
import BackupUnlockDialog from './BackupUnlockDialog';
import { ensureVaultReady, VAULT_KEY_CANCELLED } from '../../store/vaultKeyStore';
import { keyErrorOf, lockVault } from '../../lib/vaultKeys';
import { vaultOpenErrorKey } from '../../lib/db';
import UndoToast from '../ui/UndoToast';
import SaveNoticeToast from '../ui/SaveNoticeToast';
import { ViewSettingsHost } from '../views/ViewSettingsModal';
import ImageNoticeModal from '../ui/ImageNoticeModal';
import { ImagePickerHost } from '../images/ImagePickerModal';
import PreviewHost from '../preview/PreviewHost';
import LeaveGuardModal from './LeaveGuardModal';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauri } from '../../lib/platform';
import { useMouseNavigation } from '../../hooks/useMouseNavigation';
import { hasOpenEdits, settleBeforeExit } from '../../lib/openEdits';
import { restoreDrafts } from '../../store/draftStore';
import { loadVaultPrefs } from '../../store/vaultPrefs';
import { loadVaultWorkspace } from '../../store/vaultWorkspace';
import { setAreaWidth, useLayoutStore } from '../../store/layoutStore';
import { focusArea, useTabStore } from '../../store/tabStore';
import {
  AREA_MIN_WIDTH, centreOf, clampSideWidth, drawnTabAreaCount, findArea, LEFT_AREA, MAIN_MIN_WIDTH, RAIL_WIDTH,
  type AreaLeaf, type AreaNode,
} from '../../lib/areaLayout';
import { areasToFold, minWidthOf, topEdgeLeaves, withoutLeaves } from '../../lib/areaTree';
import { setFolded, useFoldStore } from '../../store/foldStore';
import { useCloseFloatingOnOutside } from './areas/FoldedAreas';
import TabDockOverlay from './tabs/TabDockOverlay';
import { AreaContext, NO_AREA } from './areas/AreaContext';
import { useViewMenuChecks } from '../../hooks/useViewMenuChecks';
import { startAutoBackup } from '../../lib/autoBackup';
import { useAutoLock } from '../../hooks/useAutoLock';

// No props, everything through their own store subscriptions: `memo` keeps them
// out of the shell's re-renders — otherwise dragging the side area would push
// every mouse move through the list and the sheet with its editors.
const LeftSidebarRail = memo(LeftSidebarRailBase);
const LeftSidebarEntryList = memo(LeftSidebarEntryListBase);

/* The width transition of the rail and the side area. A class in `index.css`, not a
   `style={{ transition: … }}` built from SIDEBAR_ANIM_MS: an inline style
   beats every rule in the stylesheet, including the `prefers-reduced-motion`
   opt-out. SIDEBAR_ANIM_MS therefore has to match the duration there by hand —
   it only controls how long the content stays mounted. */
const SIDEBAR_ANIM_CLASS = 'app-sidebar-animated';
const SIDEBAR_ANIM_MS = 200;

/**
 * Keeps a side area's content mounted through the fade-out animation and only
 * unmounts it afterwards. Leaving it mounted permanently would be simpler but
 * costs: `AllList` calls all the config hooks of the modules, which
 * should not keep running while invisible. A timeout instead of `transitionend`, so
 * it is also unmounted when the transition (reduced motion) never runs.
 */
function useDeferredUnmount(open: boolean): boolean {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) { setMounted(true); return; }
    const tid = setTimeout(() => setMounted(false), SIDEBAR_ANIM_MS);
    return () => clearTimeout(tid);
  }, [open]);
  return mounted;
}

/** The gap between the sheets and around them — `--sheet-inset` in the themes. */
const SHEET_GAP = 6;

/** The window's inner width, following its resizing. */
function useWindowWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return width;
}

/** The side area being dragged to a new width: the width lives here until the drag ends. */
interface SideDrag {
  id: string;
  startX: number;
  startWidth: number;
  width: number;
}

export default function AppShell() {
  const { t, i18n } = useTranslation();
  // An open encrypted vault locks itself after the time its settings name without input.
  useAutoLock();
  const loadVaults = useVaultStore((s) => s.loadVaults);
  const vaultsLoaded = useVaultStore((s) => s.loaded);
  const vaults = useVaultStore((s) => s.vaults);
  const activeVaultId = useVaultStore((s) => s.activeVaultId);
  const vaultLocked = useVaultStore((s) => s.locked);
  const pickerOpen = useVaultPickerStore((s) => s.open);
  const viewLocked = useUIStore((s) => s.viewLocked);
  const layout = useLayoutStore((s) => s.layout);
  const main = layout.main;
  const focused = useTabStore((s) => s.focused);
  const floating = useFoldStore((s) => s.floating);
  const windowWidth = useWindowWidth();
  const viewChecks = useViewMenuChecks();

  // State, not a ref: the width follows the pointer, and turning the transition off has to re-render.
  const [drag, setDrag] = useState<SideDrag | null>(null);
  const resizing = drag !== null;
  // The first start is only done once the vault's settings are loaded too
  // (or that failed): until then nothing may call `getDb()` — the cleanup
  // routine there needs the trash retention period. Without this gate, a restored trash tab, say, would open the
  // database with nobody's settings.
  const [bootSettled, setBootSettled] = useState(false);

  const left = findArea(layout.root, LEFT_AREA);
  const centre = centreOf(layout.root);
  const widthOf = (area: AreaLeaf | undefined) => (drag && area && drag.id === area.id ? drag.width : area?.width ?? 0);
  const railOpen = layout.rail;
  const entryListWidth = widthOf(left);

  // A window too narrow for the layout folds areas away to the rail: the
  // other areas with tabs one after the other, then the side area — never the
  // main area. Worked out, not saved: the layout stays as it is and is back
  // once the window is wide enough.
  const folded = useMemo(() => {
    const gap = SHEET_GAP;
    const leafMin = (leaf: AreaLeaf) => (leaf.id === main ? MAIN_MIN_WIDTH : AREA_MIN_WIDTH);
    const leftWidth = (railOpen ? RAIL_WIDTH : 0) + (left?.open ? left.width ?? 0 : 0);
    const room = windowWidth - leftWidth - 2 * gap;
    const ids = areasToFold(centre, main, room, leafMin, gap);
    const rest = withoutLeaves(centre, ids);
    const need = rest ? minWidthOf(rest, leafMin, gap) : 0;
    if (need > room && left?.open) ids.push(LEFT_AREA);
    return ids;
  }, [centre, main, windowWidth, railOpen, left]);
  const foldedKey = folded.join(' ');
  useEffect(() => setFolded(folded), [foldedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The centre as drawn: without the areas folded away. The same object
  // while nothing folds, so the memoised tree does not render again.
  const drawnCentre = useMemo(
    () => withoutLeaves(centre, folded.filter((id) => id !== LEFT_AREA)) ?? centre,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [centre, foldedKey],
  );
  const leftFolded = folded.includes(LEFT_AREA);
  const leftListOpen = !!left?.open && !leftFolded;
  // A folded area floating over the others counts: it is worked in like them.
  const several = drawnTabAreaCount(centre, folded, floating) > 1;
  // The areas that border the title bar carry their tabs there.
  const topAreas = topEdgeLeaves(drawnCentre).filter((leaf) => leaf.tabBar !== false).map((leaf) => leaf.id);
  const topKey = topAreas.join(' ');
  const titleBarAreas = useMemo(() => topAreas, [topKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The area worked in folded away, or put away after floating: the work
  // goes on in the main area, not in one nobody sees.
  useEffect(() => {
    if (folded.includes(focused) && floating !== focused) focusArea(main);
  }, [foldedKey, floating, focused, main]); // eslint-disable-line react-hooks/exhaustive-deps

  useCloseFloatingOnOutside();

  const leftListMounted = useDeferredUnmount(leftListOpen);

  const needsVault = !hasActiveVault({ vaults, activeVaultId });

  useEffect(() => {
    // Load vault metadata first so getDb() knows which DB file to open. The
    // device's language and theme alongside: the start page shows them.
    Promise.all([loadVaults(), useDeviceStore.getState().load()]).then(() => {
      // First start: there is no database yet to load anything from. The first
      // vault is activated through `switchVault`, which ends in
      // `reloadAllStores()` — this effect does not run again for that.
      const vaultState = useVaultStore.getState();
      const active = activeVault(vaultState);
      if (!active) return;
      // "At startup: show the settings page" — the vault open last stays chosen
      // there, unopened, as after a cancelled password.
      if (useDeviceStore.getState().settings.startup === 'settings') return closeToSetup(active.id);
      // Before anything else: an encrypted vault has to be unlocked before
      // drafts or the database are read. Whoever cancels picks another one in
      // the vault picker — the saved active vault stays until it is switched
      // there.
      return ensureVaultReady(active).then(() => {
        // As in `openActiveVault`: the settings before the database. Before
        // that, whatever drafts a crash left behind — before a page looks for
        // them — and how this vault's lists should look. Its tabs come last,
        // over the loaded records.
        loadVaultPrefs(vaultState.activeVaultId);
        return restoreDrafts(vaultState.activeVaultId)
          .then(() => useSettingsStore.getState().loadForVault(vaultState.activeVaultId))
          .then(reloadAllStores)
          .then(() => loadVaultWorkspace(vaultState.activeVaultId, { atStart: true }));
      }).catch(async (err: unknown) => {
        // Cancelled, or the vault would not open (folder gone, from another
        // version): the picker comes up instead, and says why unless it
        // was the user's own choice. `vaults.json` keeps the vault for the
        // next start.
        const cancelled = keyErrorOf(err) === VAULT_KEY_CANCELLED;
        if (!cancelled) {
          console.error('[boot] opening the vault failed', err);
          useVaultPickerStore.setState({ notice: vaultOpenErrorKey(err, 'vault.openFailed') });
          void lockVault(active.id).catch(() => {});
        }
        await closeToSetup(cancelled ? active.id : '');
      });
    })
      // Without a `catch` the error would stay an unhandled rejection in the
      // console — visible only if someone looks.
      .catch((err) => console.error('[boot] initial load failed', err))
      .finally(() => setBootSettled(true))
      // From here on there is either the loaded content or the vault picker.
      // The picker clears the loading screen itself once the window has its
      // size (`VaultPicker`); otherwise it goes now — also on failure: an
      // empty interface is still better than a loading screen that never ends.
      .finally(() => { if (hasActiveVault(useVaultStore.getState())) hideSplash(); });
  }, []);

  // Window closing: first settle what happens to edits in progress. The
  // handler is awaited before the window goes — "Keep editing" keeps it
  // open.
  useEffect(() => {
    if (!isTauri) return;
    const appWindow = getCurrentWindow();
    const unlisten = appWindow.onCloseRequested(async (event) => {
      // First, and without waiting for it: otherwise Rust closes the window
      // itself on the next attempt (`CloseWatch` in `lib.rs`).
      void invoke('close_request_seen').catch(() => {});
      try {
        if (hasOpenEdits()) {
          // Nobody would see the question in a minimized window — closing
          // would look ignored.
          if (await appWindow.isMinimized()) {
            await appWindow.unminimize();
            // Linux (X11): tao drops `setFocus` while it still considers the
            // window minimized — and it only learns otherwise when GTK reports
            // the new state back. Wait at most one second for that.
            for (let i = 0; i < 20 && (await appWindow.isMinimized()); i++) {
              await new Promise((resolve) => setTimeout(resolve, 50));
            }
          }
          await appWindow.setFocus();
        }
        if (!(await settleBeforeExit())) event.preventDefault();
      } catch (e) {
        // An error here must not keep the window open: Tauri only closes once
        // this handler returns without preventing it.
        console.error('[close] leave guard failed', e);
      }
    });
    return () => { void unlisten.then((stop) => stop()); };
  }, []);

  // The automatic backup checks for the duration of the session whether one is due.
  useEffect(() => (isTauri ? startAutoBackup() : undefined), []);

  // Sync menu bar labels with the current language
  useEffect(() => {
    invoke('update_menu_labels', {
      edit:            t('menu.edit'),
      view:            t('menu.view'),
      resetLayout:     t('menu.resetLayout'),
      lockView:        t('menu.lockView'),
      showSplash:      t('menu.showSplash'),
      rail:            t('menu.rail'),
      entryList:       t('menu.entryList'),
      properties:      t('menu.properties'),
      tabBar:          t('menu.tabBar'),
      switchVault:     t('menu.switchVault'),
      about:           t('menu.about'),
      checkUpdates:    t('menu.checkUpdates'),
      quit:            t('menu.quit'),
    }).catch(() => {/* desktop-only, ignore in browser preview */});
  }, [i18n.language, t]);

  // Same idea for the View menu's check items — this state also changes
  // without the menu ever being opened (a vault switch brings its own layout).
  useEffect(() => {
    invoke('set_view_menu_checked', { ...viewChecks })
      .catch(() => {/* desktop-only, ignore in browser preview */});
  }, [viewChecks.rail, viewChecks.leftList, viewChecks.properties, viewChecks.propertiesAvailable, viewChecks.tabBar, viewChecks.viewLocked]);

  useMouseNavigation();

  // The native macOS menu emits these; the title bar's menus call
  // `runMenuAction` directly. Both go through the same implementation.
  useEffect(() => {
    const unlisteners = NATIVE_MENU_EVENTS.map((id) =>
      listen(id, () => { void runMenuAction(id); })
    );
    return () => { unlisteners.forEach((p) => p.then((fn) => fn())); };
  }, []);

  const startDrag = (area: AreaLeaf | undefined) => (e: React.PointerEvent) => {
    if (!area?.width || e.button !== 0) return;
    setDrag({ id: area.id, startX: e.clientX, startWidth: area.width, width: area.width });
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const width = clampSideWidth(drag.startWidth + e.clientX - drag.startX);
    if (width !== drag.width) setDrag({ ...drag, width });
  };

  // The width goes into the layout once, at the end: that is what is saved.
  const endDrag = () => {
    if (!drag) return;
    setAreaWidth(drag.id, drag.width);
    setDrag(null);
  };

  // The lock removes the drag handle — a drag in progress is dropped with it,
  // the width staying as it was, as with the dividers and the properties window.
  useEffect(() => {
    if (viewLocked) setDrag(null);
  }, [viewLocked]);

  // Window frame and title bar — everything that stands even without an open vault.
  const chrome = (children: React.ReactNode, picker = false) => (
    <div className="app-shell flex flex-col h-screen w-screen overflow-hidden relative">
      <TitleBar picker={picker} />
      {children}
      <VaultKeyDialog />
    </div>
  );

  // While no vault is open, the shell content stays unmounted: every
  // `getDb()` from the sidebar, tab bar or main area would run into the
  // NO_ACTIVE_VAULT error from `getActiveVaultPath()`.
  //
  // Separate exits so the reason stays visible: while `loaded` is still
  // false, it is merely not yet known whether a vault exists — the picker
  // must not flash up then. And with a vault but before the end of the start,
  // its settings are still missing (see `bootSettled`).
  //
  // The picker replaces the shell rather than covering it: asked for by hand
  // (`openVaultPicker`), the open edits are settled first, and the stores stay
  // as they are, so going back mounts the same tabs again.
  if (!vaultsLoaded) return chrome(<main className="app-main flex-1 min-h-0" />);
  // Locked: none of the content stays standing behind the password prompt —
  // nor Settings, where a lock can start (a tile, Security) or find it
  // open (the lock after a while without input).
  if (vaultLocked) return chrome(<main className="app-main flex-1 min-h-0" />);
  if (needsVault || pickerOpen) return chrome(<VaultPicker />, true);
  if (!bootSettled) return chrome(<main className="app-main flex-1 min-h-0" />);

  const leftSidebarWidth = (railOpen ? RAIL_WIDTH : 0) + (leftListOpen ? entryListWidth : 0);
  // With nothing to its left, the sheet keeps its distance from the window
  // edge there too — it always floats, instead of sticking to the edge with a
  // rounded-md corner.
  const leftFrameEmpty = leftSidebarWidth === 0;

  return (
    <div className="app-shell flex flex-col h-screen w-screen overflow-hidden relative">
      {/* The tabs of the areas along the top sit in the title bar, above their sheets. */}
      <TitleBar tabAreas={titleBarAreas} leadWidth={leftSidebarWidth} animate={!resizing} />

      {/* The tree of areas right of the rail (`lib/areaLayout.ts`): the left
          side area and the centre. The resize handle lives in here, so the
          pointer handlers that drive it do too.
          The side area animates its width and clips its content instead of
          letting it shrink along: the inner container keeps its pixel width,
          the <aside> cuts it off. Otherwise the content squeezes together
          during the animation. During a resize drag no transition runs.
          While the closed content is still mounted, `inert` and `aria-hidden`
          together keep it out of both focus *and* screen-reader order; `inert`
          alone would have no effect on older WebKit versions. */}
      <div
        className={`app-sheet-frame flex flex-1 min-h-0 overflow-hidden relative${
          leftFrameEmpty ? ' app-sheet-frame-free-left' : ''
        }${resizing ? '' : ` ${SIDEBAR_ANIM_CLASS}`}`}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
      >
        <aside
          // A frame, not a divider: rail and list merge seamlessly into the
          // title bar, only the sheet next to them is set apart.
          className={`app-sidebar app-sidebar-left flex-shrink-0 relative overflow-hidden${
            railOpen ? ' app-sidebar-left-with-rail' : ''
          }${resizing ? '' : ` ${SIDEBAR_ANIM_CLASS}`}`}
          style={{ width: leftSidebarWidth }}
        >
          {/* The rail is fixed beside the tree; hidden, it is pushed out of
              view to the left by the negative margin, so the list moves into its place. */}
          <div
            className={`flex h-full${resizing ? '' : ` ${SIDEBAR_ANIM_CLASS}`}`}
            style={{ width: RAIL_WIDTH + entryListWidth, marginLeft: railOpen ? 0 : -RAIL_WIDTH }}
          >
            <div className="flex-shrink-0 h-full flex" inert={!railOpen} aria-hidden={!railOpen}>
              <LeftSidebarRail />
            </div>
            <div
              className="flex-shrink-0 h-full flex"
              style={{ width: entryListWidth }}
              inert={!leftListOpen}
              aria-hidden={!leftListOpen}
            >
              {/* Outside the area tree: what it creates goes to the area worked in. */}
              {leftListMounted && <AreaContext.Provider value={NO_AREA}><LeftSidebarEntryList /></AreaContext.Provider>}
            </div>
          </div>
        </aside>

        <AreaNodeView node={drawnCentre} top several={several} />

        {/* The resize handle — here in the frame and not in the side area, which clips:
            it reaches over onto the sheet. A closed side has none, or it would
            sit as a strip at the edge of the main area. With "Lock view" it does
            not exist. */}
        {leftListOpen && !viewLocked && (
          <div
            onPointerDown={startDrag(left)}
            className="sidebar-resize-handle"
            style={{ left: leftSidebarWidth - 3 }}
          />
        )}
        {/* A folded area opened from its rail button floats over the others. */}
        {floating && (
          <FloatingArea
            id={floating}
            leftInset={leftSidebarWidth}
            entryListWidth={entryListWidth}
            centre={centre}
          />
        )}
      </div>

      <TabDockOverlay />
      <ViewSettingsHost />
      <UndoToast />
      <SaveNoticeToast />
      <ImageNoticeModal />
      <ImagePickerHost />
      {/* The preview windows act where one works, not in an area of their own. */}
      <AreaContext.Provider value={NO_AREA}><PreviewHost /></AreaContext.Provider>
      <LeaveGuardModal />
      <VaultKeyDialog />
      <BackupUnlockDialog />
    </div>
  );
}

/**
 * An area folded away for a narrow window, floating over the others: an area
 * with tabs with its strip in its own head, or the side area at the left. It
 * is the same area — what it shows, its tabs and its properties window stay
 * its own.
 */
function FloatingArea({ id, leftInset, entryListWidth, centre }: {
  id: string;
  leftInset: number;
  entryListWidth: number;
  centre: AreaNode;
}) {
  if (id === LEFT_AREA) {
    return (
      <div className="area-floating area-floating--side" style={{ left: leftInset + SHEET_GAP, width: entryListWidth }}>
        {/* Outside the area tree, as when docked. */}
        <AreaContext.Provider value={NO_AREA}><LeftSidebarEntryList /></AreaContext.Provider>
      </div>
    );
  }
  const leaf = findArea(centre, id);
  if (!leaf) return null;
  return (
    <div className="area-floating" style={{ left: leftInset + SHEET_GAP, width: `min(640px, calc(100% - ${leftInset + 4 * SHEET_GAP}px))` }}>
      <AreaNodeView node={leaf} top={false} several />
    </div>
  );
}
