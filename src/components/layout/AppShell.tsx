import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import RightSidebarBase, { showsListTools } from './RightSidebar';
import AreaNodeView from './areas/AreaNodeView';
import VaultPicker from './VaultPicker';
import VaultKeyDialog from './VaultKeyDialog';
import BackupUnlockDialog from './BackupUnlockDialog';
import { ensureVaultReady, VAULT_KEY_CANCELLED } from '../../store/vaultKeyStore';
import { keyErrorOf, lockVault } from '../../lib/vaultKeys';
import { vaultOpenErrorKey } from '../../lib/db';
import UndoToast from '../ui/UndoToast';
import SaveNoticeToast from '../ui/SaveNoticeToast';
import { DashboardSettingsHost } from '../views/DashboardSettingsModal';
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
import { focusArea, selectAreaView, useTabStore } from '../../store/tabStore';
import {
  AREA_MIN_WIDTH, centreOf, clampSideWidth, findArea, LEFT_AREA, MAIN_MIN_WIDTH, RAIL_WIDTH, RIGHT_AREA, tabAreaIds,
  type AreaLeaf, type AreaNode,
} from '../../lib/areaLayout';
import { areasToFold, minWidthOf, topEdgeLeaves, withoutLeaves } from '../../lib/areaTree';
import { setFolded, useFoldStore } from '../../store/foldStore';
import { useCloseFloatingOnOutside } from './areas/FoldedAreas';
import TabDockOverlay from './tabs/TabDockOverlay';
import { useViewMenuChecks } from '../../hooks/useViewMenuChecks';
import { startAutoBackup } from '../../lib/autoBackup';

// No props, everything through their own store subscriptions: `memo` keeps them
// out of the shell's re-renders — otherwise dragging a side area would push every
// mouse move through the list, the sheet with its editors and the list tools.
const LeftSidebarRail = memo(LeftSidebarRailBase);
const LeftSidebarEntryList = memo(LeftSidebarEntryListBase);
const RightSidebar = memo(RightSidebarBase);

/* The width transition of the side areas. A class in `index.css`, not a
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

/** A side area being dragged to a new width: the width lives here until the drag ends. */
interface SideDrag {
  id: string;
  /** +1: dragging rightwards widens it (the left side), -1: leftwards (the right side). */
  direction: 1 | -1;
  startX: number;
  startWidth: number;
  width: number;
}

export default function AppShell() {
  const { t, i18n } = useTranslation();
  const loadVaults = useVaultStore((s) => s.loadVaults);
  const vaultsLoaded = useVaultStore((s) => s.loaded);
  const vaults = useVaultStore((s) => s.vaults);
  const activeVaultId = useVaultStore((s) => s.activeVaultId);
  const vaultLocked = useVaultStore((s) => s.locked);
  const pickerOpen = useVaultPickerStore((s) => s.open);
  const viewLocked = useUIStore((s) => s.viewLocked);
  const dashboardMounted = useUIStore((s) => s.dashboardMounted);
  const layout = useLayoutStore((s) => s.layout);
  const main = layout.main;
  const focused = useTabStore((s) => s.focused);
  const listToolsArea = useUIStore((s) => s.listToolsArea);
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
  const right = findArea(layout.root, RIGHT_AREA);
  const centre = centreOf(layout.root);
  const widthOf = (area: AreaLeaf | undefined) => (drag && area && drag.id === area.id ? drag.width : area?.width ?? 0);
  const railOpen = layout.rail;
  const entryListWidth = widthOf(left);
  const rightWidth = widthOf(right);
  // The right side only stands beside a list — the one worked with last
  // (`listToolsArea`): an entry floats its own properties. The menu tick
  // follows `right.open` alone, not whether it is shown.
  //
  // For folding it counts as wanted while any centre area shows a list,
  // drawn or folded: a folded area's list is not mounted, so what it showed
  // when last drawn stands for it. Otherwise folding the list's area would
  // free the right side's width and unfold it again, round and round.
  const appliedFolded = useFoldStore((s) => s.folded);
  const centreIds = tabAreaIds(centre);
  const listyKey = useTabStore((s) =>
    centreIds.filter((id) => showsListTools(selectAreaView(s, id), !!dashboardMounted[id])).join(' '));
  const lastListy = useRef<Record<string, boolean>>({});
  const listyNow = listyKey ? listyKey.split(' ') : [];
  const anyList = centreIds.some((id) =>
    appliedFolded.includes(id) && id !== floating ? !!lastListy.current[id] : listyNow.includes(id));
  useEffect(() => {
    for (const id of centreIds) {
      if (!appliedFolded.includes(id) || id === floating) lastListy.current[id] = listyNow.includes(id);
    }
  });
  const rightWanted = !!right?.open && anyList;

  // A window too narrow for the layout folds areas away to the rail: the
  // other areas with tabs one after the other, then the right side, then the
  // entry list — never the main area. Worked out, not saved: the layout
  // stays as it is and is back once the window is wide enough.
  const folded = useMemo(() => {
    const gap = SHEET_GAP;
    const leafMin = (leaf: AreaLeaf) => (leaf.id === main ? MAIN_MIN_WIDTH : AREA_MIN_WIDTH);
    const leftWidth = (railOpen ? RAIL_WIDTH : 0) + (left?.open ? left.width ?? 0 : 0);
    let room = windowWidth - leftWidth - (rightWanted ? right?.width ?? 0 : 0) - 2 * gap;
    const ids = areasToFold(centre, main, room, leafMin, gap);
    const rest = withoutLeaves(centre, ids);
    const need = rest ? minWidthOf(rest, leafMin, gap) : 0;
    if (need > room && rightWanted) {
      ids.push(RIGHT_AREA);
      room += right?.width ?? 0;
    }
    if (need > room && left?.open) ids.push(LEFT_AREA);
    return ids;
  }, [centre, main, windowWidth, railOpen, left, right, rightWanted]);
  const foldedKey = folded.join(' ');
  useEffect(() => setFolded(folded), [foldedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The centre as drawn: without the areas folded away. The same object
  // while nothing folds, so the memoised tree does not render again.
  const drawnCentre = useMemo(
    () => withoutLeaves(centre, folded.filter((id) => id !== LEFT_AREA && id !== RIGHT_AREA)) ?? centre,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [centre, foldedKey],
  );
  const leftFolded = folded.includes(LEFT_AREA);
  const rightFolded = folded.includes(RIGHT_AREA);
  const leftListOpen = !!left?.open && !leftFolded;
  const rightShown = !!right?.open && listToolsArea !== null && !rightFolded;
  const drawnAreas = tabAreaIds(drawnCentre);
  const several = drawnAreas.length > 1;
  // The areas that border the title bar carry their tabs there.
  const topAreas = topEdgeLeaves(drawnCentre).filter((leaf) => leaf.tabBar !== false).map((leaf) => leaf.id);
  const topKey = topAreas.join(' ');
  const titleBarAreas = useMemo(() => topAreas, [topKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Which list the right side serves: the one worked with last, among the
  // areas one sees. Before paint, so the side does not flash empty.
  const visibleAreas = floating && !drawnAreas.includes(floating) && floating !== LEFT_AREA && floating !== RIGHT_AREA
    ? [...drawnAreas, floating] : drawnAreas;
  const listAreasKey = useTabStore((s) =>
    visibleAreas.filter((id) => showsListTools(selectAreaView(s, id), !!dashboardMounted[id])).join(' '));
  useLayoutEffect(() => {
    const showing = listAreasKey ? listAreasKey.split(' ') : [];
    const previous = useUIStore.getState().listToolsArea;
    const next = showing.includes(focused) ? focused
      : previous && showing.includes(previous) ? previous
        : showing.includes(main) ? main
          : showing[0] ?? null;
    useUIStore.getState().setListToolsArea(next);
  }, [listAreasKey, focused, main]);

  // The area worked in folded away, or put away after floating: the work
  // goes on in the main area, not in one nobody sees.
  useEffect(() => {
    if (folded.includes(focused) && floating !== focused) focusArea(main);
  }, [foldedKey, floating, focused, main]); // eslint-disable-line react-hooks/exhaustive-deps

  useCloseFloatingOnOutside();

  const leftListMounted = useDeferredUnmount(leftListOpen);
  const rightSidebarMounted = useDeferredUnmount(rightShown);

  const needsVault = !hasActiveVault({ vaults, activeVaultId });

  useEffect(() => {
    // Load vault metadata first so getDb() knows which DB file to open. The
    // device's language and theme alongside: the start page shows them, and
    // the first vault's settings may still have to lend them (`adoptFromVault`).
    Promise.all([loadVaults(), useDeviceStore.getState().load()]).then(() => {
      // First start: there is no database yet to load anything from. The first
      // vault is activated through `switchVault`, which ends in
      // `reloadAllStores()` — this effect does not run again for that.
      const vaultState = useVaultStore.getState();
      const active = activeVault(vaultState);
      if (!active) return;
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
          .then(() => loadVaultWorkspace(vaultState.activeVaultId));
      }).catch(async (err: unknown) => {
        // Cancelled, or the vault would not open (folder gone, from another
        // version): the picker comes up instead, and says why unless it
        // was the user's own choice. `vaults.json` keeps the vault for the
        // next start.
        if (keyErrorOf(err) !== VAULT_KEY_CANCELLED) {
          console.error('[boot] opening the vault failed', err);
          useVaultPickerStore.setState({ notice: vaultOpenErrorKey(err, 'vault.openFailed') });
          void lockVault(active.id).catch(() => {});
        }
        await closeToSetup();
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
      rightSidebar:    t('menu.rightSidebar'),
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
  }, [viewChecks.rail, viewChecks.leftList, viewChecks.rightSidebar, viewChecks.properties, viewChecks.propertiesAvailable, viewChecks.tabBar, viewChecks.viewLocked]);

  useMouseNavigation();

  // The native macOS menu emits these; the title bar's menus call
  // `runMenuAction` directly. Both go through the same implementation.
  useEffect(() => {
    const unlisteners = NATIVE_MENU_EVENTS.map((id) =>
      listen(id, () => { void runMenuAction(id); })
    );
    return () => { unlisteners.forEach((p) => p.then((fn) => fn())); };
  }, []);

  const startDrag = (area: AreaLeaf | undefined, direction: 1 | -1) => (e: React.PointerEvent) => {
    if (!area?.width) return;
    setDrag({ id: area.id, direction, startX: e.clientX, startWidth: area.width, width: area.width });
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const width = clampSideWidth(drag.startWidth + drag.direction * (e.clientX - drag.startX));
    if (width !== drag.width) setDrag({ ...drag, width });
  };

  // The width goes into the layout once, at the end: that is what is saved.
  const endDrag = () => {
    if (!drag) return;
    setAreaWidth(drag.id, drag.width);
    setDrag(null);
  };

  // The lock removes the drag handle — a drag in progress ends with it,
  // otherwise it would carry on without a handle until released somewhere.
  useEffect(() => {
    if (viewLocked) endDrag();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  // Three separate exits so the reason stays visible: while `loaded` is still
  // false, it is merely not yet known whether a vault exists — the picker
  // must not flash up then. And with a vault but before the end of the start,
  // its settings are still missing (see `bootSettled`).
  //
  // The picker replaces the shell rather than covering it: asked for by hand
  // (`openVaultPicker`), the open edits are settled first, and the stores stay
  // as they are, so going back mounts the same tabs again.
  if (!vaultsLoaded) return chrome(<main className="app-main flex-1 min-h-0" />);
  if (needsVault || pickerOpen) return chrome(<VaultPicker />, true);
  if (!bootSettled) return chrome(<main className="app-main flex-1 min-h-0" />);
  // Locked: none of the content stays standing behind the password prompt.
  if (vaultLocked) return chrome(<main className="app-main flex-1 min-h-0" />);

  const leftSidebarWidth = (railOpen ? RAIL_WIDTH : 0) + (leftListOpen ? entryListWidth : 0);
  // With nothing to its left, the sheet keeps its distance from the window
  // edge there too — it always floats, instead of sticking to the edge with a
  // rounded-md corner.
  const leftFrameEmpty = leftSidebarWidth === 0;
  // Tied to the deferred unmount instead of `rightShown`: when collapsing, the
  // main area only gets its right edge once the side is gone, instead of
  // drawing a double line next to it.
  const sheetJoined = rightSidebarMounted;

  return (
    <div className="app-shell flex flex-col h-screen w-screen overflow-hidden relative">
      {/* The main area's tabs sit in the title bar, above the sheet. */}
      <TitleBar tabAreas={titleBarAreas} leadWidth={leftSidebarWidth} animate={!resizing} />

      {/* The tree of areas right of the rail (`lib/areaLayout.ts`): the left
          side area, the centre, the right side area. The resize handles live
          in here, so the pointer handlers that drive them do too.
          Both side areas animate their width and clip their content instead of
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
              {leftListMounted && <LeftSidebarEntryList />}
            </div>
          </div>
        </aside>

        <AreaNodeView node={drawnCentre} joined={sheetJoined} top several={several} />

        {/* Resize handles — here in the frame and not in their side areas, which clip:
            they reach over onto the sheet. A closed side has none, or it would
            sit as a strip at the edge of the main area. With "Lock view" neither
            exists. */}
        {leftListOpen && !viewLocked && (
          <div
            onPointerDown={startDrag(left, 1)}
            className="sidebar-resize-handle"
            style={{ left: leftSidebarWidth - 3 }}
          />
        )}
        {rightShown && !viewLocked && (
          <div
            onPointerDown={startDrag(right, -1)}
            className="sidebar-resize-handle sidebar-resize-handle--right"
            style={{ right: `calc(var(--sheet-inset) + ${rightWidth}px - 8px)` }}
          />
        )}

        {/* The right side area — content anchored to the right edge, so it slides in
            from there when opening instead of unfolding from the left. */}
        <aside
          className={`app-sidebar app-sidebar-right flex-shrink-0 relative overflow-hidden${
            resizing ? '' : ` ${SIDEBAR_ANIM_CLASS}`
          }`}
          style={{ width: rightShown ? rightWidth : 0 }}
        >
          {/* The sheet, right half. Surface, border and radius sit on the
              content, not on the <aside>: there the borders would remain as
              a 2px line at width 0. This way they move out with the content
              and are clipped along with it. */}
          <div
            className="app-sheet-side absolute top-0 right-0 h-full"
            style={{ width: rightWidth }}
            inert={!rightShown}
            aria-hidden={!rightShown}
          >
            {rightSidebarMounted && <RightSidebar />}
          </div>
        </aside>

        {/* A folded area opened from its rail button floats over the others. */}
        {floating && (
          <FloatingArea
            id={floating}
            leftInset={leftSidebarWidth}
            entryListWidth={entryListWidth}
            rightWidth={rightWidth}
            centre={centre}
          />
        )}
      </div>

      <TabDockOverlay />
      <DashboardSettingsHost />
      <UndoToast />
      <SaveNoticeToast />
      <ImageNoticeModal />
      <ImagePickerHost />
      <PreviewHost />
      <LeaveGuardModal />
      <VaultKeyDialog />
      <BackupUnlockDialog />
    </div>
  );
}

/**
 * An area folded away for a narrow window, floating over the others: an area
 * with tabs with its strip in its own head, the entry list at the left, the
 * list tools at the right. It is the same area — what it shows, its tabs and
 * its properties window stay its own.
 */
function FloatingArea({ id, leftInset, entryListWidth, rightWidth, centre }: {
  id: string;
  leftInset: number;
  entryListWidth: number;
  rightWidth: number;
  centre: AreaNode;
}) {
  if (id === LEFT_AREA) {
    return (
      <div className="area-floating area-floating--side" style={{ left: leftInset + SHEET_GAP, width: entryListWidth }}>
        <LeftSidebarEntryList />
      </div>
    );
  }
  if (id === RIGHT_AREA) {
    return (
      <div className="area-floating area-floating--side app-sheet-side-floating" style={{ right: SHEET_GAP, width: rightWidth }}>
        <RightSidebar />
      </div>
    );
  }
  const leaf = findArea(centre, id);
  if (!leaf) return null;
  return (
    <div className="area-floating" style={{ left: leftInset + SHEET_GAP, width: `min(640px, calc(100% - ${leftInset + 4 * SHEET_GAP}px))` }}>
      <AreaNodeView node={leaf} joined={false} top={false} several />
    </div>
  );
}
