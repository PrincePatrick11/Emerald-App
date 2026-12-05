import { Fragment, memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link2, MoreHorizontal } from 'lucide-react';
import type { AreaNode, AreaSplit } from '../../../lib/areaLayout';
import { sizesOf } from '../../../lib/areaTree';
import { setSplitSizes } from '../../../store/layoutStore';
import { focusArea, useTabStore } from '../../../store/tabStore';
import { useUIStore } from '../../../store/uiStore';
import MainAreaBase from '../MainArea';
import TabBar from '../tabs/TabBar';
import AreaMenu from './AreaMenu';
import AreaMarks from './AreaMarks';
import { cancelLinkPick, pickLinkTarget, useLinkPick } from './linkPick';
import { AreaContext } from './AreaContext';

const MainArea = memo(MainAreaBase);

/** The narrowest a neighbour is dragged to with a divider, in pixels. */
const DIVIDER_MIN_PX = 160;

interface Props {
  node: AreaNode;
  /** The right side area stands beside it: its right edge is straight and drawn by that side. */
  joined: boolean;
  /** It borders the title bar: its tabs stand there, not in its own head. */
  top: boolean;
  /** More than one area with tabs is drawn: the focused one is marked. */
  several: boolean;
}

/**
 * Draws a node of the centre of the area tree: a split as a row or column of
 * its children with a divider between each two, an area with tabs as a sheet
 * showing its active page. The side areas themselves (`entryList`,
 * `listTools`) are drawn by `AppShell`, which animates and clips them.
 *
 * A `memo`: the node object stays the same until the layout changes, so a
 * width drag of a side area re-renders none of the pages, and neither does a
 * divider drag — it moves the children's `flex-grow` in the DOM and stores
 * the shares once, on release.
 */
const AreaNodeView = memo(function AreaNodeView({ node, joined, top, several }: Props) {
  if (node.kind === 'split') return <SplitView node={node} joined={joined} top={top} several={several} />;
  if (node.content !== 'tabs') return null;
  return <AreaSheet id={node.id} tabBar={node.tabBar !== false} joined={joined} top={top} several={several} />;
});

export default AreaNodeView;

function SplitView({ node, joined, top, several }: Props & { node: AreaSplit }) {
  const ref = useRef<HTMLDivElement>(null);
  const row = node.direction === 'row';
  const sizes = sizesOf(node);
  const last = node.children.length - 1;
  return (
    <div ref={ref} className={`area-split flex flex-1 min-w-0 min-h-0 ${row ? 'flex-row' : 'flex-col'}`}>
      {node.children.map((child, index) => (
        <Fragment key={child.id}>
          {index > 0 && <Divider split={node} index={index} container={ref} />}
          <div className="area-cell flex min-w-0 min-h-0" style={{ flex: `${sizes[index]} 1 0px` }} data-area-cell>
            <AreaNodeView
              node={child}
              // Across a row only the last child reaches the right edge, down a column every child does.
              joined={joined && (!row || index === last)}
              top={top && (row || index === 0)}
              several={several}
            />
          </div>
        </Fragment>
      ))}
    </div>
  );
}

/**
 * The gap between two children of a split — dragging it moves the room
 * between them. The children's `flex-grow` follows the pointer in the DOM;
 * the shares are stored once, on release (`setSplitSizes`).
 */
function Divider({ split, index, container }: { split: AreaSplit; index: number; container: React.RefObject<HTMLDivElement | null> }) {
  const viewLocked = useUIStore((s) => s.viewLocked);
  const row = split.direction === 'row';
  const drag = useRef<{ start: number; cells: HTMLElement[]; px: number[]; from: number[] } | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || viewLocked || !container.current) return;
    event.preventDefault();
    const cells = Array.from(container.current.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el.dataset.areaCell !== undefined,
    );
    const px = cells.map((cell) => (row ? cell.getBoundingClientRect().width : cell.getBoundingClientRect().height));
    drag.current = { start: row ? event.clientX : event.clientY, cells, px, from: [...px] };
    event.currentTarget.setPointerCapture(event.pointerId);
    document.body.classList.add(row ? 'area-resizing-col' : 'area-resizing-row');
  };

  // Locking the view mid-drag drops the drag: the sizes go back, nothing is saved.
  useEffect(() => {
    const d = drag.current;
    if (!viewLocked || !d) return;
    drag.current = null;
    document.body.classList.remove('area-resizing-col', 'area-resizing-row');
    d.cells.forEach((cell, i) => { cell.style.flexGrow = String(d.from[i]); });
  }, [viewLocked]);

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const delta = (row ? event.clientX : event.clientY) - d.start;
    const pair = d.from[index - 1] + d.from[index];
    const min = Math.min(DIVIDER_MIN_PX, pair / 2);
    const before = Math.max(min, Math.min(pair - min, d.from[index - 1] + delta));
    d.px[index - 1] = before;
    d.px[index] = pair - before;
    d.cells.forEach((cell, i) => { cell.style.flexGrow = String(d.px[i]); });
  };

  const onPointerUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    document.body.classList.remove('area-resizing-col', 'area-resizing-row');
    if (d.px.every((size, i) => size === d.from[i])) return;
    setSplitSizes(split.id, d.px);
  };

  return (
    <div
      className={`area-divider ${row ? 'area-divider--col' : 'area-divider--row'}${viewLocked ? ' area-divider--locked' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onLostPointerCapture={onPointerUp}
      aria-hidden
    />
  );
}

/** One area with tabs: its sheet, its own tab strip unless that stands in the title bar, its page. */
function AreaSheet({ id, tabBar, joined, top, several }: { id: string; tabBar: boolean; joined: boolean; top: boolean; several: boolean }) {
  const focused = useTabStore((s) => s.focused === id);
  const hasTabs = useTabStore((s) => (s.areas[id]?.order.length ?? 0) > 0);
  // An area alone without tabs needs no empty head; beside others it keeps its "+" and menu.
  const ownHead = tabBar && !top && (hasTabs || several);
  return (
    // The sheet. With the right side next to it, it is straight and
    // borderless on the right — the side draws the edge between them.
    // Pressing or focusing anything in it makes it the area worked in.
    <main
      data-area-id={id}
      data-focused={several && focused ? '' : undefined}
      className={`app-main app-sheet-main relative flex-1 min-w-0 overflow-hidden flex flex-col${joined ? ' app-sheet-main-joined' : ''}`}
      onPointerDownCapture={() => focusArea(id)}
      onFocusCapture={() => focusArea(id)}
    >
      <AreaContext.Provider value={id}>
        {ownHead && (
          <div className="area-head">
            <TabBar areaId={id} />
          </div>
        )}
        {!tabBar && <HiddenStripMenu areaId={id} />}
        <div className="flex-1 min-h-0 overflow-hidden">
          <MainArea areaId={id} />
        </div>
        <LinkPickLayer areaId={id} />
      </AreaContext.Provider>
    </main>
  );
}

/** With its tab strip hidden, an area keeps its menu in a small button in its top left corner. */
function HiddenStripMenu({ areaId }: { areaId: string }) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState<{ x: number; y: number; keyboard: boolean } | null>(null);
  return (
    <>
      <span className="area-corner-marks"><AreaMarks areaId={areaId} /></span>
      <button
        type="button"
        className="area-corner-menu"
        data-open={menu ? '' : undefined}
        title={t('areas.menu')}
        aria-label={t('areas.menu')}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setMenu({ x: box.left, y: box.bottom + 4, keyboard: event.detail === 0 });
        }}
      >
        <MoreHorizontal size={14} />
      </button>
      {menu && <AreaMenu areaId={areaId} {...menu} onClose={() => setMenu(null)} />}
    </>
  );
}

/**
 * While an area's link target is being picked (`linkPick`): over every other
 * area a button that links to it, over the picking area itself a note — a
 * click there or Escape stops the picking.
 */
function LinkPickLayer({ areaId }: { areaId: string }) {
  const { t } = useTranslation();
  const from = useLinkPick((s) => s.from);
  const picking = from === areaId;

  useEffect(() => {
    if (!picking) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancelLinkPick();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [picking]);

  if (!from) return null;
  if (picking) {
    return (
      <div className="area-link-pick area-link-pick--source" onClick={cancelLinkPick}>
        <span className="area-link-pick-note">{t('areas.linkPickHint')}</span>
      </div>
    );
  }
  return (
    <div className="area-link-pick">
      <button type="button" className="area-link-pick-button" onClick={() => pickLinkTarget(areaId)}>
        <Link2 size={14} />
        {t('areas.linkHere')}
      </button>
    </div>
  );
}
