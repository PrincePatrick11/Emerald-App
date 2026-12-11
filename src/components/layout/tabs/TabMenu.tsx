import { ArrowRightToLine, Copy, ListX, PanelBottom, PanelRight, Pin, PinOff, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ContextMenu, { type ContextMenuEntry } from '../../ui/ContextMenu';
import ColorSwatches from '../../ui/ColorSwatches';
import { tabsToClose } from '../../../lib/tabs';
import { TAB_COLORS, tabColorValue } from '../../../lib/tabColors';
import {
  areaOfTab, canSplitWithTab, closeTab, closeTabsBeside, duplicateTab, selectArea, setTabColor, setTabPinned, splitWithTab,
  useTabStore, type TabsState,
} from '../../../store/tabStore';

interface Props {
  id: string;
  x: number;
  y: number;
  /** Opened by keyboard: the first entry takes the focus. */
  keyboard: boolean;
  onClose: () => void;
}

/** The order of the area tab `id` is in. */
const areaOrder = (s: TabsState, id: string) => {
  const area = areaOfTab(s, id);
  return area ? selectArea(s, area).order : [];
};

/**
 * The menu of one tab. Mounted only while open, so the counts it subscribes
 * to cost nothing otherwise. Sections: the tab itself (pin, duplicate), its
 * colour (two rows of swatches, "no colour" in front), splitting its area with
 * it (dimmed for the only tab of an area other than the main one, which would
 * only land beside where it is), then closing.
 */
export default function TabMenu({ id, x, y, keyboard, onClose }: Props) {
  const { t } = useTranslation();
  const pinned = useTabStore((s) => !!s.byId[id]?.pinned);
  const others = useTabStore((s) => tabsToClose(areaOrder(s, id), s.byId, id, 'others').length);
  const right = useTabStore((s) => tabsToClose(areaOrder(s, id), s.byId, id, 'right').length);
  const color = useTabStore((s) => s.byId[id]?.color ?? null);
  const area = useTabStore((s) => areaOfTab(s, id));
  const canSplit = useTabStore((s) => !!area && canSplitWithTab(s, id, area));
  const swatches = TAB_COLORS.map((value) => ({ value, fill: tabColorValue(value), label: t(`tabBar.colors.${value}`) }));

  const actions: ContextMenuEntry[] = [
    pinned
      ? { label: t('tabBar.unpin'), icon: <PinOff size={12} />, onClick: () => setTabPinned(id, false) }
      : { label: t('tabBar.pin'), icon: <Pin size={12} />, onClick: () => setTabPinned(id, true) },
    { label: t('tabBar.duplicate'), icon: <Copy size={12} />, onClick: () => duplicateTab(id) },
    {
      label: t('tabBar.color'),
      separator: true,
      row: (close) => (
        <ColorSwatches
          roving
          // Two rows ("no colour" counts): the menu keeps the width of the app's other menus.
          columns={Math.ceil((TAB_COLORS.length + 1) / 2)}
          options={swatches}
          current={color}
          noneLabel={t('tabBar.noColor')}
          onPick={(value) => { setTabColor(id, value); close(); }}
        />
      ),
    },
    {
      label: t('tabBar.splitRight'), icon: <PanelRight size={12} />, separator: true, disabled: !canSplit,
      onClick: () => { if (area) splitWithTab(id, area, 'right'); },
    },
    {
      label: t('tabBar.splitDown'), icon: <PanelBottom size={12} />, disabled: !canSplit,
      onClick: () => { if (area) splitWithTab(id, area, 'bottom'); },
    },
    { label: t('tabBar.close'), icon: <X size={12} />, onClick: () => closeTab(id), separator: true },
    { label: t('tabBar.closeOthers'), icon: <ListX size={12} />, onClick: () => closeTabsBeside(id, 'others'), disabled: others === 0 },
    { label: t('tabBar.closeRight'), icon: <ArrowRightToLine size={12} />, onClick: () => closeTabsBeside(id, 'right'), disabled: right === 0 },
  ];

  return <ContextMenu x={x} y={y} actions={actions} onClose={onClose} focusFirst={keyboard} />;
}
