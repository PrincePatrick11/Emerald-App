import { useTranslation } from 'react-i18next';
import { PanelTopOpen } from '../lib/emeraldIconSet';
import { openInNewTab } from '../store/tabStore';
import type { ContextMenuAction } from '../components/ui/ContextMenu';
import type { ActiveView } from '../types';

/**
 * The context menu item "Open in new tab" — the same label, the same
 * icon in every menu that can open an entry. It opens in the area worked
 * in, or in the main area if that one is locked against new tabs.
 */
export function useOpenInNewTabAction(): (view: ActiveView) => ContextMenuAction {
  const { t } = useTranslation();
  return (view) => ({
    label: t('contextMenu.openInNewTab'),
    icon: <PanelTopOpen size={12} />,
    onClick: () => openInNewTab(view),
  });
}
