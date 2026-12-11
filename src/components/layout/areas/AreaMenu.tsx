import { Crown, Eye, EyeOff, Lock, LockOpen, PanelBottom, PanelRight, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ContextMenu, { type ContextMenuEntry } from '../../ui/ContextMenu';
import { findArea } from '../../../lib/areaLayout';
import { setAreaLocked, setMainArea, setTabBarShown, useLayoutStore } from '../../../store/layoutStore';
import { closeArea, dropEmptyAreas, splitAreaWithNewTab } from '../../../store/tabStore';

interface Props {
  areaId: string;
  x: number;
  y: number;
  /** Opened by keyboard: the first entry takes the focus. */
  keyboard: boolean;
  onClose: () => void;
}

/**
 * The menu of one area with tabs: make it the main area, show or hide its
 * tab strip, lock it against new tabs, split it, close it. The main area says
 * instead that it is one, and has neither the lock nor the last — the
 * new tabs of locked areas open in it, and it is never closed.
 */
export default function AreaMenu({ areaId, x, y, keyboard, onClose }: Props) {
  const { t } = useTranslation();
  const isMain = useLayoutStore((s) => s.layout.main === areaId);
  const area = useLayoutStore((s) => findArea(s.layout.root, areaId));
  const tabBar = area?.tabBar !== false;

  // Groups, split by `separator`: the area itself (main, strip, lock) · the
  // splits · closing it.
  const actions: ContextMenuEntry[] = [
    // The main area says that it is one, greyed out, where the others offer to become it.
    isMain
      ? { label: t('areas.isMain'), icon: <Crown size={12} />, onClick: () => {}, disabled: true }
      : { label: t('areas.makeMain'), icon: <Crown size={12} />, onClick: () => { setMainArea(areaId); dropEmptyAreas(); } },
    tabBar
      ? { label: t('areas.hideTabBar'), icon: <EyeOff size={12} />, onClick: () => setTabBarShown(areaId, false) }
      : { label: t('areas.showTabBar'), icon: <Eye size={12} />, onClick: () => setTabBarShown(areaId, true) },
    ...(isMain ? [] : [area?.locked
      ? { label: t('areas.unlock'), icon: <LockOpen size={12} />, onClick: () => setAreaLocked(areaId, false) }
      : { label: t('areas.lock'), icon: <Lock size={12} />, onClick: () => setAreaLocked(areaId, true) }]),
    { label: t('areas.splitRight'), icon: <PanelRight size={12} />, onClick: () => splitAreaWithNewTab(areaId, 'right'), separator: true },
    { label: t('areas.splitDown'), icon: <PanelBottom size={12} />, onClick: () => splitAreaWithNewTab(areaId, 'bottom') },
    ...(isMain ? [] : [{ label: t('areas.close'), icon: <X size={12} />, onClick: () => closeArea(areaId), separator: true }]),
  ];

  return <ContextMenu x={x} y={y} actions={actions} onClose={onClose} focusFirst={keyboard} />;
}
