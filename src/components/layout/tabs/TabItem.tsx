import { memo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { X } from '../../../lib/emeraldIconSet';
import { useTranslation } from 'react-i18next';
import { useLeaveGuardStore } from '../../../store/leaveGuardStore';
import { closeTab, selectArea, selectTab, useTabStore } from '../../../store/tabStore';
import { FALLBACK_TAB_LABEL, TAB_LABELS } from '../moduleTabLabels';
import type { ActiveView } from '../../../types';
import { opensMenu, pillClickAction } from './tabPointer';
import TabMenu from './TabMenu';
import { useTabColorFill } from './useTabColorFill';

/**
 * Title, icon and edit dot of one tab. Mounted keyed by the view's type, so
 * the label hook of a kind of view stays the same for as long as it renders.
 * A pinned tab shows only the icon; the title stays its tooltip and, unseen,
 * its accessible name.
 */
const TabTitle = memo(function TabTitle({ view, pinned }: { view: ActiveView; pinned: boolean }) {
  const { t } = useTranslation();
  const { title, icon, editing } = (TAB_LABELS[view.type] ?? FALLBACK_TAB_LABEL)(view);
  return (
    <button
      type="button"
      className={`tab-button flex h-full min-w-0 flex-1 items-center gap-2 text-left${pinned ? ' justify-center' : ' pl-2.5'}`}
      title={title}
    >
      <span className="tab-icon flex-shrink-0">{icon}</span>
      <span className={pinned ? 'sr-only' : 'tab-title truncate'}>{title}</span>
      {editing && <span className="tab-edit-dot h-1.5 w-1.5 flex-shrink-0 rounded-full" title={t('tabBar.editing')} />}
    </button>
  );
});

interface Props {
  id: string;
  /** The area whose strip shows the pill. */
  areaId: string;
  onPointerDown: (id: string, event: PointerEvent<HTMLElement>) => void;
}

interface MenuAt {
  x: number;
  y: number;
  keyboard: boolean;
}

/**
 * One pill. It subscribes to its own tab's view, whether it is pinned, its
 * colour and whether it is the active one — nothing else: switching, opening, closing
 * and moving other tabs leave it alone.
 *
 * The click is the whole pill's (`pillClickAction`), not only the title's:
 * the padding and the gap before the close button used to swallow it.
 * The middle button closes, except on a pinned tab; its `mousedown` is
 * cancelled, since Chromium starts autoscroll on it before `auxclick` arrives.
 *
 * The right button, the context-menu key and Shift+F10 open the tab's menu
 * (`TabMenu`). It is rendered beside the pill, not inside it: React passes a
 * portal's events up its own tree, and a click in the menu would otherwise
 * reach the pill as a click on the tab, a press as the start of a drag.
 */
const TabItem = memo(function TabItem({ id, areaId, onPointerDown }: Props) {
  const { t } = useTranslation();
  const view = useTabStore((s) => s.byId[id]?.view);
  const pinned = useTabStore((s) => !!s.byId[id]?.pinned);
  // `null` as well for a colour no longer in the settings' list: the tab shows none.
  const stripe = useTabColorFill(useTabStore((s) => s.byId[id]?.color));
  const isActive = useTabStore((s) => selectArea(s, areaId).activeTabId === id);
  // Lit for a moment after it opened in the background.
  const hasAttention = useTabStore((s) => s.attention === id);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const itemRef = useRef<HTMLLIElement>(null);
  if (!view) return null;

  const onClick = (event: MouseEvent<HTMLElement>) => {
    const onClose = !!(event.target as Element).closest('.tab-close');
    const action = pillClickAction(event.button, onClose, pinned);
    if (action === 'select') selectTab(id);
    else if (action === 'close') closeTab(id);
  };

  /** From the keyboard the menu opens below the pill, with its first entry focused. */
  const openFromKeyboard = () => {
    const box = itemRef.current?.getBoundingClientRect();
    if (box) setMenu({ x: box.left, y: box.bottom, keyboard: true });
  };

  const onContextMenu = (event: MouseEvent<HTMLElement>) => {
    // Also tells the app-wide edit menu that this spot is taken.
    event.preventDefault();
    // The context-menu key arrives here too, on Windows: as button 0 without
    // a modifier. Ctrl+click on macOS is button 0 as well, but a pointer's.
    if (event.button !== 2 && !event.ctrlKey) openFromKeyboard();
    else setMenu({ x: event.clientX, y: event.clientY, keyboard: false });
  };

  // macOS sends no `contextmenu` for these keys.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!opensMenu(event.key, event.shiftKey)) return;
    event.preventDefault();
    openFromKeyboard();
  };

  const closeMenu = () => {
    // Back to the tab it was opened on, or to the active one if it was closed.
    // A frame later: a close has to render first. Not if something else took
    // the focus meanwhile — the question about unsaved changes a close asks
    // focuses its Save, and Enter has to stay there.
    if (menu?.keyboard) {
      const list = itemRef.current?.parentElement;
      requestAnimationFrame(() => {
        if (useLeaveGuardStore.getState().question) return;
        const focused = document.activeElement;
        if (focused && focused !== document.body && !list?.contains(focused)) return;
        const s = useTabStore.getState();
        const target = s.byId[id] ? id : selectArea(s, areaId).activeTabId;
        if (target) list?.querySelector<HTMLElement>(`[data-tab-id="${target}"] .tab-button`)?.focus();
      });
    }
    setMenu(null);
  };

  return (
    <>
      <li
        ref={itemRef}
        data-tab-id={id}
        data-pinned={pinned || undefined}
        data-attention={hasAttention || undefined}
        // The colour mark: a stripe drawn by the stylesheet.
        data-color={stripe ? true : undefined}
        // Lit like a hovered pill while its menu is open, so the menu's tab stays marked.
        data-menu-open={menu ? true : undefined}
        style={stripe ? { '--tab-stripe': stripe } as CSSProperties : undefined}
        onPointerDown={(event) => onPointerDown(id, event)}
        onMouseDown={(event) => { if (event.button === 1) event.preventDefault(); }}
        onClick={onClick}
        onAuxClick={onClick}
        onContextMenu={onContextMenu}
        onKeyDown={onKeyDown}
        // Shrinks from 180px down to its icon (an active one keeps room for its close
        // button); `.tab-item-fluid` (index.css) drops the title and, on idle tabs, the ×
        // when narrow. A
        // pinned one is as narrow as its icon. `touch-pan-y`: a sideways finger drag moves the
        // tab instead of scrolling the row.
        className={`tab-item group relative flex cursor-pointer touch-pan-y h-[var(--tab-pill-h)] items-center rounded-md text-[13px] transition-colors ${
          pinned ? 'tab-item-pinned w-9 flex-shrink-0 justify-center' : `tab-item-fluid flex-[0_1_180px] pr-1 ${isActive ? 'min-w-16' : 'min-w-9'}`
        } ${isActive ? 'tab-item-active font-medium' : 'tab-item-idle'}`}
      >
        <TabTitle key={view.type} view={view} pinned={pinned} />
        {!pinned && (
          <button
            type="button"
            // Always there on the active tab, on the others only on hover, and not at all once an idle tab is narrow (index.css).
            className={`tab-close ml-2 flex h-[22px] w-[22px] flex-shrink-0 items-center justify-center rounded-md transition-colors${
              isActive ? '' : ' opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
            }`}
            title={t('tabBar.closeTab')}
          >
            <X size={14} />
          </button>
        )}
      </li>
      {menu && <TabMenu id={id} x={menu.x} y={menu.y} keyboard={menu.keyboard} onClose={closeMenu} />}
    </>
  );
});

export default TabItem;
