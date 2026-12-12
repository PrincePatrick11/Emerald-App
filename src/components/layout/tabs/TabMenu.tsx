import { ArrowRightToLine, Copy, ListX, PanelBottom, PanelRight, Pin, PinOff, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ContextMenu, { type ContextMenuEntry } from '../../ui/ContextMenu';
import ColorSwatches from '../../ui/ColorSwatches';
import { tabsToClose } from '../../../lib/tabs';
import { tabColorLabel, tabColorShade } from '../../../lib/tabColors';
import { useDeviceStore, useThemeBase } from '../../../store/deviceStore';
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

/**
 * Swatches per row at most. Up to that, the colours ("no colour" counts) split
 * into two rows, so the menu stays as wide as the app's other menus; more add rows.
 */
const MAX_SWATCH_COLUMNS = 8;

/** The order of the area tab `id` is in. */
const areaOrder = (s: TabsState, id: string) => {
  const area = areaOfTab(s, id);
  return area ? selectArea(s, area).order : [];
};

/**
 * The menu of one tab. Mounted only while open, so the counts it subscribes
 * to cost nothing otherwise. Sections: the tab itself (pin, duplicate), its
 * colour (the settings' tab colours in two rows of swatches, more rows once
 * there are many, "no colour" in front), splitting its area with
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
  const colors = useDeviceStore((s) => s.settings.tabColors);
  const base = useThemeBase();
  const swatches = colors.map((def, index) => ({ value: def.id, fill: tabColorShade(def.color, base), label: tabColorLabel(def, index, t) }));
  // A colour removed from the list since: none of the swatches is the current one.
  const current = color !== null && colors.some((def) => def.id === color) ? color : null;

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
          columns={Math.min(MAX_SWATCH_COLUMNS, Math.ceil((swatches.length + 1) / 2))}
          options={swatches}
          current={current}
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
