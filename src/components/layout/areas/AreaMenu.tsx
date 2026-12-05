import { Crown, Eye, EyeOff, Layers, Link2, Lock, LockOpen, PanelBottom, PanelRight, Unlink, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ContextMenu, { type ContextMenuEntry } from '../../ui/ContextMenu';
import { centreOf, findArea, tabAreaIds } from '../../../lib/areaLayout';
import { createStackId } from '../../../lib/viewStacks';
import { setAreaLink, setAreaLocked, setMainArea, setTabBarShown, useLayoutStore } from '../../../store/layoutStore';
import { closeArea, dropEmptyAreas, openTab, splitAreaWithNewTab } from '../../../store/tabStore';
import { startLinkPick } from './linkPick';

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
 * tab strip, lock it against new tabs, link it to another area, open a stack
 * in it, split it, close it. The main area has neither the first, the lock
 * nor the last — it is the main area already, everything that has nowhere
 * else to go opens in it, and it is never closed.
 */
export default function AreaMenu({ areaId, x, y, keyboard, onClose }: Props) {
  const { t } = useTranslation();
  const isMain = useLayoutStore((s) => s.layout.main === areaId);
  const area = useLayoutStore((s) => findArea(s.layout.root, areaId));
  const tabBar = area?.tabBar !== false;
  const others = useLayoutStore((s) => tabAreaIds(centreOf(s.layout.root)).length > 1);

  // Groups, split by `separator`: the area itself (main, strip) · lock, link
  // and a new stack — on the main area, which has no lock, the link opens the
  // group · the splits · closing it.
  const actions: ContextMenuEntry[] = [
    ...(isMain ? [] : [{ label: t('areas.makeMain'), icon: <Crown size={12} />, onClick: () => { setMainArea(areaId); dropEmptyAreas(); } }]),
    tabBar
      ? { label: t('areas.hideTabBar'), icon: <EyeOff size={12} />, onClick: () => setTabBarShown(areaId, false) }
      : { label: t('areas.showTabBar'), icon: <Eye size={12} />, onClick: () => setTabBarShown(areaId, true) },
    ...(isMain ? [] : [area?.locked
      ? { label: t('areas.unlock'), icon: <LockOpen size={12} />, onClick: () => setAreaLocked(areaId, false), separator: true }
      : { label: t('areas.lock'), icon: <Lock size={12} />, onClick: () => setAreaLocked(areaId, true), separator: true }]),
    area?.link
      ? { label: t('areas.unlink'), icon: <Unlink size={12} />, onClick: () => setAreaLink(areaId, null), separator: isMain }
      : { label: t('areas.link'), icon: <Link2 size={12} />, onClick: () => startLinkPick(areaId), disabled: !others, separator: isMain },
    { label: t('areas.newStack'), icon: <Layers size={12} />, onClick: () => openTab({ type: 'stack', id: createStackId() }, { area: areaId }) },
    { label: t('areas.splitRight'), icon: <PanelRight size={12} />, onClick: () => splitAreaWithNewTab(areaId, 'right'), separator: true },
    { label: t('areas.splitDown'), icon: <PanelBottom size={12} />, onClick: () => splitAreaWithNewTab(areaId, 'bottom') },
    ...(isMain ? [] : [{ label: t('areas.close'), icon: <X size={12} />, onClick: () => closeArea(areaId), separator: true }]),
  ];

  return <ContextMenu x={x} y={y} actions={actions} onClose={onClose} focusFirst={keyboard} />;
}
