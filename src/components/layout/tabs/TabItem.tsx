import { memo, type MouseEvent, type PointerEvent } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { closeTab, selectTab, useTabStore } from '../../../store/tabStore';
import { FALLBACK_TAB_LABEL, TAB_LABELS } from '../moduleTabLabels';
import type { ActiveView } from '../../../types';
import { pillClickAction } from './tabPointer';

/**
 * Title, icon and edit dot of one tab. Mounted keyed by the view's type, so
 * the label hook of a kind of view stays the same for as long as it renders.
 */
const TabTitle = memo(function TabTitle({ view }: { view: ActiveView }) {
  const { t } = useTranslation();
  const { title, icon, editing } = (TAB_LABELS[view.type] ?? FALLBACK_TAB_LABEL)(view);
  return (
    <button type="button" className="tab-button flex h-full min-w-0 flex-1 items-center gap-2 text-left" title={title}>
      <span className="tab-icon flex-shrink-0">{icon}</span>
      <span className="truncate">{title}</span>
      {editing && <span className="tab-edit-dot h-1.5 w-1.5 flex-shrink-0 rounded-full" title={t('tabBar.editing')} />}
    </button>
  );
});

interface Props {
  id: string;
  onPointerDown: (id: string, event: PointerEvent<HTMLElement>) => void;
}

/**
 * One pill. It subscribes to its own tab's view and to whether it is the active
 * one — nothing else: switching, opening, closing and moving other tabs leave it
 * alone.
 *
 * The click is the whole pill's (`pillClickAction`), not only the title's:
 * the padding and the gap before the close button used to swallow it.
 * The middle button closes; its `mousedown` is cancelled, since Chromium
 * starts autoscroll on it before `auxclick` arrives.
 */
const TabItem = memo(function TabItem({ id, onPointerDown }: Props) {
  const { t } = useTranslation();
  const view = useTabStore((s) => s.byId[id]?.view);
  const isActive = useTabStore((s) => s.activeTabId === id);
  if (!view) return null;

  const onClick = (event: MouseEvent<HTMLElement>) => {
    const onClose = !!(event.target as Element).closest('.tab-close');
    const action = pillClickAction(event.button, onClose);
    if (action === 'select') selectTab(id);
    else if (action === 'close') closeTab(id);
  };

  return (
    <li
      data-tab-id={id}
      onPointerDown={(event) => onPointerDown(id, event)}
      onMouseDown={(event) => { if (event.button === 1) event.preventDefault(); }}
      onClick={onClick}
      onAuxClick={onClick}
      // Shrinks from 180 to 96px, below that the list scrolls. `touch-pan-y`:
      // a sideways finger drag moves the tab instead of scrolling the row.
      className={`tab-item group relative flex cursor-pointer touch-pan-y h-[var(--tab-pill-h)] min-w-[96px] flex-[0_1_180px] items-center gap-2 rounded-md pl-2.5 pr-1 text-[13px] transition-colors ${
        isActive ? 'tab-item-active font-medium' : 'tab-item-idle'
      }`}
    >
      <TabTitle key={view.type} view={view} />
      <button
        type="button"
        // Always there on the active tab, on the others only on hover.
        className={`tab-close flex h-[22px] w-[22px] flex-shrink-0 items-center justify-center rounded-md transition-colors${
          isActive ? '' : ' opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
        }`}
        title={t('tabBar.closeTab')}
      >
        <X size={14} />
      </button>
    </li>
  );
});

export default TabItem;
