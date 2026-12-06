import { hasPropertiesFrame, useUIStore } from '../store/uiStore';
import { resetLayout, setTabBarShown, toggleArea, togglePropertiesPanel, toggleRail, useLayoutStore } from '../store/layoutStore';
import { resetAreas, useTabStore } from '../store/tabStore';
import { centreOf, defaultLayout, findArea, LEFT_AREA, tabAreaIds } from './areaLayout';
import { hasActiveVault, useVaultStore } from '../store/vaultStore';
import { openVaultPicker, useVaultPickerStore } from '../store/vaultPickerStore';
import { showSplash } from './splash';

/**
 * The application menu's actions, shared by the menus that can trigger them:
 * the native macOS menu (built in `src-tauri/src/lib.rs`, which emits its ids as
 * Tauri events, picked up by `AppShell`) and the title bar's HTML menus, which
 * call `runMenuAction` directly. Export and Import exist only in the title bar.
 *
 * The native ids are the same strings on both paths — keep them in sync with
 * `install_native_menu` in `src-tauri/src/lib.rs`.
 */
type MenuActionId =
  | 'reset-layout'
  | 'toggle-rail'
  | 'toggle-left-list'
  | 'toggle-properties'
  | 'toggle-tab-bar'
  | 'toggle-view-lock'
  | 'show-splash'
  | 'switch-vault'
  | 'show-about'
  | 'check-updates'
  | 'export'
  | 'import';

/** The actions only the title bar offers; every other one is a native menu event. */
type TitleBarOnlyMenuActionId =
  | 'export'
  | 'import';

// Keyed rather than a plain array so that adding a `MenuActionId` without
// listing it here is a compile error, not a menu item that silently stops
// working on macOS.
const NATIVE_EVENTS: Record<Exclude<MenuActionId, TitleBarOnlyMenuActionId>, true> = {
  'reset-layout': true,
  'toggle-rail': true,
  'toggle-left-list': true,
  'toggle-properties': true,
  'toggle-tab-bar': true,
  'toggle-view-lock': true,
  'show-splash': true,
  'switch-vault': true,
  'show-about': true,
  'check-updates': true,
};

export const NATIVE_MENU_EVENTS = Object.keys(NATIVE_EVENTS) as (keyof typeof NATIVE_EVENTS)[];

/** Runs a menu action. Errors surface as native dialogs, matching the previous behaviour. */
export async function runMenuAction(id: MenuActionId): Promise<void> {
  // These need no vault and therefore come before the guard
  // below. They even have to: muda, Tauri's menu crate, flips the checkmark
  // of a native check item itself before it sends the event — returning
  // early would leave a checkmark on macOS with no state behind it,
  // which the sync effect in `AppShell`, keyed on exactly that state,
  // would never correct.
  switch (id) {
    case 'toggle-rail':
      toggleRail();
      return;
    case 'toggle-left-list':
      toggleArea(LEFT_AREA);
      return;
    // The properties window of the area one works in — if it shows one.
    case 'toggle-properties': {
      const { focused } = useTabStore.getState();
      if (hasPropertiesFrame(useUIStore.getState(), focused)) togglePropertiesPanel(focused);
      return;
    }
    // The tab strip of the area one works in.
    case 'toggle-tab-bar': {
      const { focused } = useTabStore.getState();
      const area = findArea(useLayoutStore.getState().layout.root, focused);
      if (area?.content === 'tabs') setTabBarShown(focused, area.tabBar === false);
      return;
    }
    // The way back: the default layout of the open vault — the hidden
    // rail and side area come back, with them settings and the vault button.
    // One area again: the tabs of every area go into it, none is closed.
    // Not over the vault picker (only the native macOS menu reaches it there):
    // it would change the vault's layout unseen.
    case 'reset-layout': {
      if (useVaultPickerStore.getState().open) return;
      const areaIds = tabAreaIds(centreOf(useLayoutStore.getState().layout.root));
      resetAreas(defaultLayout().main, areaIds);
      resetLayout();
      return;
    }
    case 'toggle-view-lock':
      useUIStore.getState().toggleViewLock();
      return;
    // Shows the loading screen once more, until somewhere is clicked.
    // Sits up here with the toggles because, like them, it needs no
    // vault — it should be viewable in the vault picker too,
    // which is the moment when one is most likely to look for it.
    case 'show-splash':
      showSplash();
      return;
    // Emerald → "Switch vault…". With no vault open the picker is up already.
    case 'switch-vault':
      void openVaultPicker();
      return;
    // About and the updates are on the start page.
    case 'show-about':
      void openVaultPicker();
      return;
    case 'check-updates':
      void openVaultPicker('updates');
      return;
  }

  // Export and Import live in the title bar, which leaves them out over the
  // vault picker; this guard is the second line. Without a vault there is no
  // database: "Export" would run into a raw NO_ACTIVE_VAULT dialog, and the
  // import window would import into nothing. Over an open
  // vault the picker hides every view there would be to act on.
  if (!hasActiveVault(useVaultStore.getState()) || useVaultPickerStore.getState().open) return;

  // The export/import modules (including turndown and marked) are only loaded on the
  // first menu call — otherwise they would hang on the startup path via AppShell.
  switch (id) {
    // The export menu: one entry, a collective export or the whole database.
    case 'export': {
      const { useExportMenuStore } = await import('../store/exportMenuStore');
      useExportMenuStore.getState().open();
      return;
    }
    // The import window: a file dragged in or chosen, Emerald or Markdown.
    case 'import': {
      const { useImportWindowStore } = await import('../store/importWindowStore');
      useImportWindowStore.getState().show();
      return;
    }
    default: {
      // Compile error if a MenuActionId is left unhandled.
      const unhandled: never = id;
      throw new Error(`Unhandled menu action: ${String(unhandled)}`);
    }
  }
}

/** Fires a menu action from the HTML menu bar — the same implementation as the native menu's. */
export function dispatchMenuAction(id: MenuActionId): void {
  void runMenuAction(id);
}
