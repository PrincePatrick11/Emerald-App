import { ArrowRightToLine, Copy, ListX, Pin, PinOff, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ContextMenu, { type ContextMenuAction } from '../../ui/ContextMenu';
import { tabsToClose } from '../../../lib/tabs';
import { closeTab, closeTabsBeside, duplicateTab, setTabPinned, useTabStore } from '../../../store/tabStore';

interface Props {
  id: string;
  x: number;
  y: number;
  /** Opened by keyboard: the first entry takes the focus. */
  keyboard: boolean;
  onClose: () => void;
}

/**
 * The menu of one tab. Mounted only while open, so the counts it subscribes
 * to cost nothing otherwise. Sections: the tab itself (pin, duplicate), then
 * closing; a further property of the tab (its colour) gets a section of its own
 * between the two.
 */
export default function TabMenu({ id, x, y, keyboard, onClose }: Props) {
  const { t } = useTranslation();
  const pinned = useTabStore((s) => !!s.byId[id]?.pinned);
  const others = useTabStore((s) => tabsToClose(s.order, s.byId, id, 'others').length);
  const right = useTabStore((s) => tabsToClose(s.order, s.byId, id, 'right').length);

  const actions: ContextMenuAction[] = [
    pinned
      ? { label: t('tabBar.unpin'), icon: <PinOff size={12} />, onClick: () => setTabPinned(id, false) }
      : { label: t('tabBar.pin'), icon: <Pin size={12} />, onClick: () => setTabPinned(id, true) },
    { label: t('tabBar.duplicate'), icon: <Copy size={12} />, onClick: () => duplicateTab(id) },
    { label: t('tabBar.close'), icon: <X size={12} />, onClick: () => closeTab(id), separator: true },
    { label: t('tabBar.closeOthers'), icon: <ListX size={12} />, onClick: () => closeTabsBeside(id, 'others'), disabled: others === 0 },
    { label: t('tabBar.closeRight'), icon: <ArrowRightToLine size={12} />, onClick: () => closeTabsBeside(id, 'right'), disabled: right === 0 },
  ];

  return <ContextMenu x={x} y={y} actions={actions} onClose={onClose} focusFirst={keyboard} />;
}
