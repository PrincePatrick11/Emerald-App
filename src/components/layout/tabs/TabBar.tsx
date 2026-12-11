import { memo, useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useHorizontalWheel } from '../../../hooks/useHorizontalWheel';
import { pinnedCount } from '../../../lib/tabs';
import { newTabView, openTab, selectArea, useTabStore } from '../../../store/tabStore';
import { useAreaLocked, useLayoutStore } from '../../../store/layoutStore';
import AreaLockMark from '../areas/AreaLockMark';
import AreaMainMark from '../areas/AreaMainMark';
import { centreOf, tabAreaIds } from '../../../lib/areaLayout';
import TabItem from './TabItem';
import AreaMenu from '../areas/AreaMenu';
import { useTabReorder } from './useTabReorder';
import { useSeveralAreasDrawn } from '../areas/useSeveralAreasDrawn';
import { prefersReducedMotion } from '../../../themes/theme';

/**
 * Keeps the active tab visible — a new one via "+" as well as one opened or
 * chosen from elsewhere. Right after a tab opened in the background
 * (`preferAttention`) it is that tab that is scrolled to instead.
 * Computed by hand instead of `scrollIntoView`: that would also scroll the
 * ancestors, which only clip.
 */
function revealTab(list: HTMLElement, preferAttention: boolean): void {
  const item = (preferAttention ? list.querySelector<HTMLElement>('[data-attention]') : null)
    ?? list.querySelector<HTMLElement>('.tab-item-active');
  if (!item) return;
  const listBox = list.getBoundingClientRect();
  const itemBox = item.getBoundingClientRect();
  let delta = 0;
  if (itemBox.left < listBox.left) delta = itemBox.left - listBox.left;
  else if (itemBox.right > listBox.right) delta = itemBox.right - listBox.right;
  if (delta === 0) return;
  const smooth = !prefersReducedMotion();
  list.scrollBy({ left: delta, behavior: smooth ? 'smooth' : 'auto' });
}

/**
 * The tab strip of one area — in the title bar for an area that borders it
 * (`inTitleBar`), otherwise in the area's own head. It renders again only
 * when tabs are opened, closed, moved, pinned or unpinned there; which one
 * is active and what each shows is the pills' own business (`TabItem`). A
 * `memo`: the title bar around it renders on every step (Back/Forward
 * greying), the strip need not. After the plus: the area's menu (`AreaMenu`).
 */
function TabBar({ areaId, inTitleBar = false }: { areaId: string; inTitleBar?: boolean }) {
  const { t } = useTranslation();
  const order = useTabStore((s) => selectArea(s, areaId).order);
  // A number: pinning or unpinning renders the strip, a step inside a tab does not.
  const pinnedTabs = useTabStore((s) => pinnedCount(selectArea(s, areaId).order, s.byId));
  const listRef = useRef<HTMLUListElement>(null);
  const onPointerDown = useTabReorder(listRef, order);
  const hasTabs = order.length > 0;
  // In the layout, folded ones included: a tabless main area keeps its "+" while the others are folded away.
  const severalInLayout = useLayoutStore((s) => tabAreaIds(centreOf(s.layout.root)).length > 1);
  // The strip of the area worked in, while more than one area is drawn (a
  // narrow window may fold the others away): with "Frame and recede" its
  // active tab is underlined (index.css), as the sheets mark themselves.
  const focused = useTabStore((s) => s.focused === areaId);
  const severalDrawn = useSeveralAreasDrawn();
  const [menu, setMenu] = useState<{ x: number; y: number; keyboard: boolean } | null>(null);
  // A locked area takes no new tab: no "+".
  const locked = useAreaLocked(areaId);
  // Only in the title bar do the free margins drag the window; in an area's head they are just margins.
  const dragRegion = inTitleBar ? { 'data-tauri-drag-region': true } : {};

  // After the switch has rendered — a frame later, not inside the store's notification.
  useEffect(() => {
    let frame = 0;
    let preferAttention = false;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (listRef.current) revealTab(listRef.current, preferAttention);
        preferAttention = false;
      });
    };
    schedule();
    const unsubscribe = useTabStore.subscribe((s, prev) => {
      const area = selectArea(s, areaId);
      const before = selectArea(prev, areaId);
      // The pointer going out again scrolls nothing; a new one scrolls to its tab.
      if (s.attention !== null && s.attention !== prev.attention && area.order.includes(s.attention)) {
        preferAttention = true;
        schedule();
      } else if (
        area.activeTabId !== before.activeTabId || area.order.length !== before.order.length
        // Pinning or unpinning moves a tab to the other group, perhaps out of view.
        || (area.order !== before.order && pinnedCount(area.order, s.byId) !== pinnedCount(before.order, prev.byId))
      ) {
        preferAttention = false;
        schedule();
      }
    });
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
    };
  }, [areaId]);

  useHorizontalWheel(listRef, [hasTabs]);

  // Alone without tabs the strip has nothing to offer; beside other areas it keeps its "+" and menu.
  if (!hasTabs && !severalInLayout) return null;

  return (
    // Sits in the title bar and starts without padding, so flush with
    // the left edge of the sheet below; the tabs are pills inside it. The free
    // margins and the flex-1 element at the end remain a drag area for the window
    // (the attribute is not inherited, see TitleBar). The gaps between the
    // pills do not: a click there shortly after a tab click counted as a
    // double click and maximized the window.
    // The end element has a minimum width so that, even with many tabs, a piece
    // remains in front of the window buttons for moving the window.
    <div {...dragRegion} data-tabbar-area={areaId} data-focused={severalDrawn && focused ? '' : undefined} className="tabbar flex h-full min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
      <ul
        ref={listRef}
        className="scrollbar-none flex h-full min-w-0 flex-initial items-center gap-0.5 overflow-x-auto overflow-y-hidden"
      >
        {order.flatMap((id, index) => [
          // Between the pinned tabs and the others; reordering skips it (it has no tab id).
          index === pinnedTabs && index > 0 && <li key="divider" className="tab-divider" aria-hidden />,
          <TabItem key={id} id={id} areaId={areaId} onPointerDown={onPointerDown} />,
        ])}
      </ul>
      <AreaMainMark areaId={areaId} shown={severalDrawn} />
      <AreaLockMark areaId={areaId} />
      {!locked && (
        <button
          type="button"
          onClick={() => openTab(newTabView(areaId), { area: areaId })}
          className="tab-add flex h-[var(--tab-pill-h)] w-[var(--tab-pill-h)] flex-shrink-0 items-center justify-center rounded-md transition-colors"
          title={t('tabBar.newTab')}
        >
          <Plus size={14} />
        </button>
      )}
      <button
        type="button"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setMenu({ x: box.left, y: box.bottom + 4, keyboard: event.detail === 0 });
        }}
        className="tab-add tab-area-menu flex h-[var(--tab-pill-h)] w-[var(--tab-pill-h)] flex-shrink-0 items-center justify-center rounded-md transition-colors"
        title={t('areas.menu')}
        aria-label={t('areas.menu')}
        data-open={menu ? true : undefined}
      >
        <MoreHorizontal size={14} />
      </button>
      {/* In the title bar a piece always stays free to drag the window; in a head the strip may use it all. */}
      <div {...dragRegion} className={`${inTitleBar ? 'min-w-8 ' : ''}flex-1 self-stretch`} />
      {menu && <AreaMenu areaId={areaId} {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

export default memo(TabBar);
