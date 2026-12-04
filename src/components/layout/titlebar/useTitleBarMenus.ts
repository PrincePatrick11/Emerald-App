import { useTranslation } from 'react-i18next';
import { useViewMenuChecks } from '../../../hooks/useViewMenuChecks';
import { dispatchMenuAction } from '../../../lib/menuActions';
import { cutSelection, copySelection, pasteFromClipboard, selectAll } from './editCommands';
import type { MenuNode } from './MenuDropdown';

interface TitleBarMenu {
  label: string;
  nodes: MenuNode[];
}

/**
 * The content of the title bar's menus.
 *
 * On macOS, Edit and View are in the system menu bar instead
 * (`install_native_menu` in `src-tauri/src/lib.rs`, the only platform with a
 * native menu). Export and Import are no menus: their buttons open the
 * export menu (`ExportMenuModal`) and the import window (`ImportModal`).
 *
 * Content only: where the menus sit is decided by `TitleBar` —
 * Edit and View behind the three-line button.
 */
export function useTitleBarMenus() {
  const { t } = useTranslation();
  const checks = useViewMenuChecks();

  const edit: TitleBarMenu = {
    label: t('menu.edit'),
    nodes: [
      { kind: 'item', label: t('menu.cut'), onSelect: cutSelection },
      { kind: 'item', label: t('menu.copy'), onSelect: copySelection },
      { kind: 'item', label: t('menu.paste'), onSelect: () => { void pasteFromClipboard(); } },
      { kind: 'separator' },
      { kind: 'item', label: t('menu.selectAll'), onSelect: selectAll },
    ],
  };
  const view: TitleBarMenu = {
    label: t('menu.view'),
    nodes: [
      { kind: 'item', label: t('menu.rail'), checked: checks.rail, onSelect: () => dispatchMenuAction('toggle-rail') },
      { kind: 'item', label: t('menu.entryList'), checked: checks.leftList, onSelect: () => dispatchMenuAction('toggle-left-list') },
      { kind: 'item', label: t('menu.rightSidebar'), checked: checks.rightSidebar, onSelect: () => dispatchMenuAction('toggle-right-sidebar') },
      { kind: 'item', label: t('menu.properties'), checked: checks.properties, disabled: !checks.propertiesAvailable, onSelect: () => dispatchMenuAction('toggle-properties') },
      { kind: 'item', label: t('menu.tabBar'), checked: checks.tabBar, onSelect: () => dispatchMenuAction('toggle-tab-bar') },
      { kind: 'separator' },
      { kind: 'item', label: t('menu.resetLayout'), onSelect: () => dispatchMenuAction('reset-layout') },
      { kind: 'item', label: t('menu.lockView'), checked: checks.viewLocked, onSelect: () => dispatchMenuAction('toggle-view-lock') },
      { kind: 'item', label: t('menu.showSplash'), onSelect: () => dispatchMenuAction('show-splash') },
    ],
  };
  // The three-line button is the Emerald menu, as on macOS: Switch Vault…,
  // Check for Updates…, About Emerald App, then Edit and View as submenus.
  const appMenu: MenuNode[] = [
    { kind: 'item', label: t('menu.switchVault'), onSelect: () => dispatchMenuAction('switch-vault') },
    { kind: 'item', label: t('menu.checkUpdates'), onSelect: () => dispatchMenuAction('check-updates') },
    { kind: 'item', label: t('menu.about'), onSelect: () => dispatchMenuAction('show-about') },
    { kind: 'separator' },
    ...[edit, view].map((menu): MenuNode => ({ kind: 'submenu', label: menu.label, children: menu.nodes })),
  ];

  return { appMenu };
}
