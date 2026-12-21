import { useTranslation } from 'react-i18next';
import { Plus, Settings, type LucideIcon } from '../../lib/emeraldIconSet';
import { Suspense, lazy, useEffect, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { AUX_VIEWS, TASKS_VIEW, type ViewId } from '../../lib/modules';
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

// The two dialogs of a whole vault are chunks of their own, loaded on first
// open — they drag the backup machinery (dbBackup) along.
const ImportModal = lazy(() => import('./import/ImportModal'));
const ExportMenuModal = lazy(() => import('./export/ExportMenuModal'));
import RailButton from '../ui/RailButton';

/** Buttons of one group sit tight; the gap between groups is three times that. */
const RAIL_GROUP = 'w-full flex flex-col items-center gap-1';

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

/** A small dot on a rail button: an update found (accent), a failed backup (danger). */
function RailDot({ tone }: { tone: 'accent' | 'danger' }) {
  return (
    <span
      aria-hidden
      className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
      style={{ backgroundColor: tone === 'accent' ? 'var(--accent)' : 'var(--danger-text)' }}
    />
  );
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

  // The check at startup lives here and not in App.tsx because its only
  // visible result is the dot on the start page button below. Found or not:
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

  // A failed automatic backup reports at the start page button, where it is
  // set: failing silently is the last thing it should do.
  const backupFailed = useAutoBackupStore((s) => autoBackupFailed(s) && !s.errorSeen);

  // One button per view; it is highlighted as long as its view is open —
  // also with an entry open inside it.
  const viewButton = (type: ViewId, meta: { icon: LucideIcon; navLabelKey: string }) => (
    <RailButton
      key={type}
      active={activeViewType === type}
      onClick={() => setActiveView({ type })}
      title={t(meta.navLabelKey)}
    >
      <meta.icon size={18} />
    </RailButton>
  );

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

      {/* Main nav icons — they never touch the entry-list panel. Groups are set
          apart by space alone: lines would be more dividers in a frame that has none. */}
      <div className="w-full flex-shrink-0 flex flex-col items-center gap-3 pb-2">
        <div className={RAIL_GROUP}>
          <RailButton onClick={() => setCreateOpen(true)} title={t('createItem.title')}>
            <Plus size={18} />
          </RailButton>
          {/* The collection of views, where they are made and changed. */}
          {viewButton('views', AUX_VIEWS.views)}
          {/* Every entry, to look after many at once. */}
          {viewButton('entries', AUX_VIEWS.entries)}
        </div>
        {/* The views marked "In the rail", in their order (drag to move),
            then the tasks. Every view button carries `data-view-id` for
            selectors that outlive a session. */}
        <div className={RAIL_GROUP}>
          {railViews.group}
          {viewButton('tasks', TASKS_VIEW)}
        </div>
        <div className={RAIL_GROUP}>
          {viewButton('lexicon', AUX_VIEWS.lexicon)}
        </div>
        <div className={RAIL_GROUP}>
          {viewButton('templates', AUX_VIEWS.templates)}
          {viewButton('blocks', AUX_VIEWS.blocks)}
        </div>
        {/* The areas a narrow window folded away; each floats over the others on a click. */}
        <FoldedAreasRail />
      </div>

      {/* Bottom nav — always visible, read from the bottom: start page,
          Trash, Tags, Categories, Images, Symbols */}
      <div className="sidebar-bottom-bar w-full flex-[1_0_auto] flex flex-col items-center justify-end gap-3 py-2">
        <div className={RAIL_GROUP}>
          {viewButton('symbols', AUX_VIEWS.symbols)}
          {viewButton('images', AUX_VIEWS.images)}
          {viewButton('categories', AUX_VIEWS.categories)}
          {viewButton('tags', AUX_VIEWS.tags)}
          {viewButton('trash', AUX_VIEWS.trash)}
        </div>
        <div className={RAIL_GROUP}>
          {/* Last, at the very bottom: Settings, the page with every
              setting, opened on General. A found update shows here, since installing
              lives there — and a failed automatic backup, since it is set
              there. The dot is cleared once the page opens: then it has done its job. */}
          <RailButton
            onClick={() => {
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
            }}
            title={backupFailed
              ? t('autoBackup.failedDot')
              : updateVersion ? t('settings.updateFound', { version: updateVersion }) : t('nav.settings')}
            className="relative"
          >
            <Settings size={18} />
            {backupFailed ? <RailDot tone="danger" /> : updateVersion && <RailDot tone="accent" />}
          </RailButton>
        </div>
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
