import { memo, useEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useHorizontalWheel } from '../../../hooks/useHorizontalWheel';
import { pinnedCount } from '../../../lib/tabs';
import { openTab, selectArea, useTabStore } from '../../../store/tabStore';
import TabItem from './TabItem';
import { useTabReorder } from './useTabReorder';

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
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  list.scrollBy({ left: delta, behavior: smooth ? 'smooth' : 'auto' });
}

/**
 * The tab strip of one area — the main area's sits in the title bar. It
 * renders again only when tabs are opened, closed, moved, pinned or unpinned
 * there; which one is active and what each shows is the pills' own business
 * (`TabItem`). A `memo`: the title bar around it renders on every step
 * (Back/Forward greying), the strip need not.
 */
function TabBar({ areaId }: { areaId: string }) {
  const { t } = useTranslation();
  const order = useTabStore((s) => selectArea(s, areaId).order);
  // A number: pinning or unpinning renders the strip, a step inside a tab does not.
  const pinnedTabs = useTabStore((s) => pinnedCount(selectArea(s, areaId).order, s.byId));
  const listRef = useRef<HTMLUListElement>(null);
  const onPointerDown = useTabReorder(listRef, order);
  const hasTabs = order.length > 0;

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

  if (!hasTabs) return null;

  return (
    // Sits in the title bar and starts without padding, so flush with
    // the left edge of the sheet below; the tabs are pills inside it. The free
    // margins and the flex-1 element at the end remain a drag area for the window
    // (the attribute is not inherited, see TitleBar). The gaps between the
    // pills do not: a click there shortly after a tab click counted as a
    // double click and maximized the window.
    // The end element has a minimum width so that, even with many tabs, a piece
    // remains in front of the window buttons for moving the window.
    <div data-tauri-drag-region className="tabbar flex h-full min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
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
      <button
        type="button"
        onClick={() => openTab(undefined, { area: areaId })}
        className="tab-add flex h-[var(--tab-pill-h)] w-[var(--tab-pill-h)] flex-shrink-0 items-center justify-center rounded-md transition-colors"
        title={t('tabBar.newTab')}
      >
        <Plus size={14} />
      </button>
      <div data-tauri-drag-region className="min-w-8 flex-1 self-stretch" />
    </div>
  );
}

export default memo(TabBar);
