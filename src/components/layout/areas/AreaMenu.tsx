import { Crown, Eye, EyeOff, Lock, LockOpen, PanelBottom, PanelRight, X } from '../../../lib/emeraldIconSet';
import { useTranslation } from 'react-i18next';
import ContextMenu, { type ContextMenuEntry } from '../../ui/ContextMenu';
import { findArea } from '../../../lib/areaLayout';
import { setAreaLocked, setMainArea, setTabBarShown, useLayoutStore } from '../../../store/layoutStore';
import { closeArea, dropEmptyAreas, selectTab, splitAreaWithNewTab, useTabStore } from '../../../store/tabStore';
import { TabLabelOf } from '../moduleTabLabels';

/** A tab of the area's strip that is not wholly in view, with its title. */
export interface HiddenTab {
  id: string;
  title: string;
}

/** The icon tab `id` shows on its pill, a line icon at the menu's 12px. */
function TabIcon({ id }: { id: string }) {
  const view = useTabStore((s) => s.byId[id]?.view);
  if (!view) return null;
  return <span className="flex items-center [&>svg]:h-3 [&>svg]:w-3"><TabLabelOf view={view}>{({ icon }) => icon}</TabLabelOf></span>;
}

interface Props {
  areaId: string;
  x: number;
  y: number;
  /** Opened by keyboard: the first entry takes the focus. */
  keyboard: boolean;
  /** The strip's tabs not wholly in view as the menu opened: listed first, a click shows one. */
  hidden?: readonly HiddenTab[];
  onClose: () => void;
}

/**
 * The menu of one area with tabs: first the tabs its strip has no room to
 * show, then make it the main area, show or hide its
 * tab strip, lock it against new tabs, split it, close it. The main area has
 * no Make Main Area, no Lock and no Close — it is the main area already, the
 * new tabs of locked areas open in it, and it is never closed.
 */
export default function AreaMenu({ areaId, x, y, keyboard, hidden = [], onClose }: Props) {
  const { t } = useTranslation();
  const isMain = useLayoutStore((s) => s.layout.main === areaId);
  const area = useLayoutStore((s) => findArea(s.layout.root, areaId));
  const tabBar = area?.tabBar !== false;

  // Groups, split by `separator`: the area itself (main, strip, lock) · the
  // splits · closing it.
  const areaActions: ContextMenuEntry[] = [
    ...(isMain ? [] : [{ label: t('areas.makeMain'), icon: <Crown size={12} />, onClick: () => { setMainArea(areaId); dropEmptyAreas(); } }]),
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
  // Above them, in a group of their own, the tabs the strip has no room for.
  const tabActions: ContextMenuEntry[] = hidden.map(({ id, title }) => ({ label: title, icon: <TabIcon id={id} />, onClick: () => selectTab(id) }));
  // `ContextMenu` draws no line above its first entry, so without hidden tabs the line falls away.
  const actions: ContextMenuEntry[] = [...tabActions, { ...areaActions[0], separator: true }, ...areaActions.slice(1)];

  return <ContextMenu x={x} y={y} actions={actions} onClose={onClose} focusFirst={keyboard} />;
}
