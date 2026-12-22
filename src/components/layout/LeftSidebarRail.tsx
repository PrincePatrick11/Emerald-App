import { useTranslation } from 'react-i18next';
import { Plus } from '../../lib/emeraldIconSet';
import { Suspense, lazy, useEffect, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { RAIL_ITEMS, isGroupSlot, railRuns, type RailItemId, type RailSlot } from '../../lib/railLayout';
import { useSettingsStore } from '../../store/settingsStore';
import { selectActiveView, setActiveView, useTabStore } from '../../store/tabStore';
import { autoBackupFailed, useAutoBackupStore } from '../../store/autoBackupStore';
import { useImportWindowStore } from '../../store/importWindowStore';
import { useImportDrop } from '../../hooks/useImportDrop';
import { useExportMenuStore } from '../../store/exportMenuStore';
import { markAutoBackupErrorSeen } from '../../lib/autoBackup';
import { asUpdateError, checkForUpdate, updateSettings } from '../../lib/updates';
import { openVaultPicker, openSettings } from '../../store/vaultPickerStore';
import { useVaultStore } from '../../store/vaultStore';
import CreateItemModal from './CreateItemModal';
import { useRailViews } from './RailViews';
import { RAIL_WIDTH } from '../../lib/areaLayout';
import { FoldedAreasRail } from './areas/FoldedAreas';
import RailGroup, { RailDot, type RailNotice } from './RailGroup';

// The two dialogs of a whole vault are chunks of their own, loaded on first
// open — they drag the backup machinery (dbBackup) along.
const ImportModal = lazy(() => import('./import/ImportModal'));
const ExportMenuModal = lazy(() => import('./export/ExportMenuModal'));
import RailButton from '../ui/RailButton';

const slotKey = (slot: RailSlot) => (isGroupSlot(slot) ? `group:${slot.group}` : slot.item);

/** Buttons of one run sit tight; the gap between runs is three times that. */
const RAIL_RUN = 'w-full flex flex-col items-center gap-1';

/**
 * The check at startup, once per app start: the bar can be re-mounted
 * and would otherwise check again every time.
 */
let startupCheck: Promise<string | null> | undefined;
/** The update dot has done its job — re-mounting does not show it again. */
let dotSeen = false;

function checkOnStart(): Promise<string | null> {
  startupCheck ??= (async () => {
    try {
      if (!(await updateSettings()).auto_check) return null;
      const found = await checkForUpdate();
      return found.available && found.installable ? found.version : null;
    } catch (e: unknown) {
      // No network, no source, no problem: the dot stays off. Only the
      // console is told — showing an error message unprompted at startup
      // would be worse than the missing update.
      console.error('[updates] check on start failed:', asUpdateError(e).detail);
      return null;
    }
  })();
  return startupCheck;
}

export default function LeftSidebarRail() {
  const { t } = useTranslation();
  const activeViewType = useTabStore((s) => selectActiveView(s).type);
  const createOpen = useUIStore((s) => s.createOpen);
  const setCreateOpen = useUIStore((s) => s.setCreateOpen);
  // The window belongs to the rail: gone with it (a vault locking, switched),
  // it does not open again by itself when the rail comes back.
  useEffect(() => () => useUIStore.getState().setCreateOpen(false), []);
  const railViews = useRailViews();
  const railLayout = useSettingsStore((s) => s.settings.rail.layout);

  // The check at startup lives here and not in App.tsx because its only
  // visible result is the dot on the Settings button below. Found or not:
  // it never announces itself — a window that opens unprompted would be
  // the kind of interruption a local app should not have.
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    void checkOnStart().then((version) => {
      if (!dead && version && !dotSeen) setUpdateVersion(version);
    });
    return () => { dead = true; };
  }, []);

  // The import window, from the title bar's Import or files dragged into the window.
  const importOpen = useImportWindowStore((s) => s.open);
  useImportDrop(true);
  const exportOpen = useExportMenuStore((s) => s.request !== null);

  // A failed automatic backup reports at the Settings button, where it is
  // set: failing silently is the last thing it should do.
  const backupFailed = useAutoBackupStore((s) => autoBackupFailed(s) && !s.errorSeen);

  // The settings page: a failed backup's page, else a found update's, else General.
  const openSettingsPage = () => {
    if (backupFailed) {
      // The open vault's own failure on its Backup page; another
      // vault's on the backup plan's page. Seen only once the
      // page is open — "Keep editing" keeps the dot.
      const { statuses } = useAutoBackupStore.getState();
      const ownFailed = Boolean(statuses[useVaultStore.getState().activeVaultId]?.error);
      void openVaultPicker(ownFailed ? 'backup' : 'backupPlan').then((opened) => { if (opened) markAutoBackupErrorSeen(); });
      return;
    }
    if (updateVersion) {
      setUpdateVersion(null);
      dotSeen = true;
      void openVaultPicker('updates');
      return;
    }
    void openSettings();
  };

  const openItem = (id: RailItemId) => {
    const view = RAIL_ITEMS[id].view;
    if (view) setActiveView({ type: view });
    else openSettingsPage();
  };

  // What the Settings button has to tell: a failed automatic backup, since it
  // is set there, else a found update, since installing lives there. Gone once
  // the page opens: then it has done its job.
  const settingsNotice: RailNotice | null = backupFailed ? { tone: 'danger', title: t('autoBackup.failedDot') }
    : updateVersion ? { tone: 'accent', title: t('settings.updateFound', { version: updateVersion }) } : null;
  const noticeOf = (id: RailItemId) => (id === 'settings' ? settingsNotice : null);

  /** The member of the open page: highlighted as long as its view is open — also with an entry open inside it. */
  const isCurrent = (id: RailItemId) => RAIL_ITEMS[id].view !== undefined && RAIL_ITEMS[id].view === activeViewType;

  const itemButton = (id: RailItemId) => {
    const item = RAIL_ITEMS[id];
    const notice = noticeOf(id);
    return (
      <RailButton key={id} data-rail-item={id} active={isCurrent(id)} onClick={() => openItem(id)} title={notice?.title ?? t(item.labelKey)} className="relative">
        <item.icon size={18} />
        {notice && <RailDot tone={notice.tone} />}
      </RailButton>
    );
  };

  return (
    <div
      // No divider to the list: both are part of the frame.
      // Scrolls without a bar when the window is too low for all the buttons.
      className="left-sidebar-rail scrollbar-none overflow-y-auto flex flex-col items-center h-full flex-shrink-0"
      style={{ width: RAIL_WIDTH }}
    >
      {/* The two sidebars are toggled by the "View" menu (useTitleBarMenus,
          native on macOS) — buttons of their own up here were a second place
          for the same thing. */}

      {/* Top: New and the views marked "In the rail", in their order (drag to
          move). Groups are set apart by space alone: lines would be more
          dividers in a frame that has none. Every view button carries
          `data-view-id` for selectors that outlive a session. */}
      <div className="w-full flex-shrink-0 flex flex-col items-center gap-3 pb-2">
        <div className={RAIL_RUN}>
          <RailButton onClick={() => setCreateOpen(true)} title={t('createItem.title')}>
            <Plus size={18} />
          </RailButton>
          {railViews.group}
        </div>
        {/* The areas a narrow window folded away; each floats over the others on a click. */}
        <FoldedAreasRail />
      </div>

      {/* Bottom: the vault's own arrangement of the collections, groups and
          Settings (`lib/railLayout.ts`), set in Settings → Rail. Runs of
          buttons of their own and runs of groups are set apart by space. */}
      <div className="sidebar-bottom-bar w-full flex-[1_0_auto] flex flex-col items-center justify-end gap-3 py-2">
        {railRuns(railLayout).map((run) => (
          <div key={run.map(slotKey).join()} className={RAIL_RUN}>
            {run.map((slot) => (isGroupSlot(slot) ? (
              <RailGroup
                key={slotKey(slot)}
                slot={slot}
                current={slot.items.find(isCurrent) ?? null}
                noticeOf={noticeOf}
                onOpen={openItem}
              />
            ) : itemButton(slot.item)))}
          </div>
        ))}
      </div>

      {createOpen && <CreateItemModal onClose={() => setCreateOpen(false)} />}
      {railViews.menu}
      {importOpen && (
        <Suspense fallback={null}>
          <ImportModal />
        </Suspense>
      )}
      {exportOpen && (
        <Suspense fallback={null}>
          <ExportMenuModal />
        </Suspense>
      )}
    </div>
  );
}
