import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, SlidersHorizontal, Trash2 } from 'lucide-react';
import RailButton from '../ui/RailButton';
import ContextMenu, { type ContextMenuAction } from '../ui/ContextMenu';
import ViewGlyph from '../ui/ViewGlyph';
import { DRAG_THRESHOLD_PX, trackPointerDrag } from '../../lib/pointerDrag';
import { viewLabel } from '../../lib/views';
import { viewOrAll, useViewStore } from '../../store/viewStore';
import { openViewSettings } from '../../store/viewSettingsStore';
import { deleteViewWithUndo } from '../../store/viewActions';
import { setActiveView, useActiveView } from '../../store/tabStore';
import type { ActiveView, View } from '../../types';

/** Where a view's rail button leads: its list. */
function viewOfSavedView(d: View): ActiveView {
  return { type: 'view', id: d.id };
}

/** Is the open page this view's list? An unknown view ID shows "All entries" (`ViewPage`). */
function useIsActive(): (d: View) => boolean {
  const view = useActiveView();
  const savedViews = useViewStore((s) => s.savedViews);
  // The view the page shows — its list, or an entry opened from it;
  // a gone one shows "All entries".
  const shownId = view.type === 'view' ? view.id ?? 'all' : view.type === 'entry' ? view.savedView ?? 'all' : undefined;
  const shown = shownId === undefined ? undefined : viewOrAll(savedViews, shownId)?.id;
  return (d) => d.id === shown;
}

/**
 * The rail's views: "All entries" on its own at the top, the others as
 * a group in their order. A drag moves a button within the group (the order
 * is saved); right-click opens the settings, moves up or down, deletes.
 */
export function useRailViews() {
  const { t } = useTranslation();
  const savedViews = useViewStore((s) => s.savedViews);
  const reorder = useViewStore((s) => s.reorderViews);
  const isActive = useIsActive();
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  /** The click that ends a drag must not open the view. */
  const swallowClick = useRef(false);

  const all = savedViews.find((d) => d.builtin === 'all');
  const others = savedViews.filter((d) => d.builtin !== 'all');

  const shown = (() => {
    if (!drag) return others;
    const list = others.filter((d) => d.id !== drag.id);
    const moved = others.find((d) => d.id === drag.id);
    if (moved) list.splice(Math.min(drag.over, list.length), 0, moved);
    return list;
  })();

  const saveOrder = (ordered: View[]) => {
    const ids = [...(all ? [all.id] : []), ...ordered.map((d) => d.id)];
    reorder(ids).catch((e: unknown) => console.error('[RailViews] reordering failed:', e));
  };

  const move = (id: string, step: -1 | 1) => {
    const from = others.findIndex((d) => d.id === id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= others.length) return;
    const ordered = [...others];
    [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
    saveOrder(ordered);
  };

  const overIndex = (clientY: number): number => {
    const buttons = Array.from(groupRef.current?.querySelectorAll<HTMLElement>('[data-view-id]') ?? []);
    let best = 0;
    let bestDist = Infinity;
    buttons.forEach((button, i) => {
      const rect = button.getBoundingClientRect();
      const dist = Math.abs(clientY - (rect.top + rect.height / 2));
      if (dist < bestDist) { bestDist = dist; best = i; }
    });
    return best;
  };

  const startDrag = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0) return;
    let over = others.findIndex((d) => d.id === id);
    trackPointerDrag(e, {
      threshold: DRAG_THRESHOLD_PX,
      onStart: () => setDrag({ id, over }),
      onMove: (ev) => {
        over = overIndex(ev.clientY);
        setDrag({ id, over });
      },
      onEnd: ({ started, cancelled }) => {
        setDrag(null);
        if (!started) return;
        swallowClick.current = true;
        setTimeout(() => { swallowClick.current = false; });
        if (cancelled) return;
        const list = others.filter((d) => d.id !== id);
        const moved = others.find((d) => d.id === id);
        if (!moved) return;
        list.splice(Math.min(over, list.length), 0, moved);
        if (list.some((d, i) => d.id !== others[i].id)) saveOrder(list);
      },
    });
  };

  const button = (d: View, draggable: boolean) => (
    <RailButton
      key={d.id}
      data-view-id={d.id}
      active={isActive(d)}
      onClick={() => { if (!swallowClick.current) setActiveView(viewOfSavedView(d)); }}
      onPointerDown={draggable ? (e) => startDrag(e, d.id) : undefined}
      onContextMenu={(e) => { e.preventDefault(); setMenu({ id: d.id, x: e.clientX, y: e.clientY }); }}
      title={viewLabel(t, d)}
      className={drag?.id === d.id ? 'opacity-60' : undefined}
    >
      <ViewGlyph savedView={d} size={18} />
    </RailButton>
  );

  const menuTarget = menu ? savedViews.find((d) => d.id === menu.id) : undefined;
  const menuIndex = menuTarget ? others.findIndex((d) => d.id === menuTarget.id) : -1;
  const menuActions: ContextMenuAction[] = menuTarget ? [
    { label: t('views.settings'), icon: <SlidersHorizontal size={12} />, onClick: () => openViewSettings(menuTarget.id) },
    ...(menuTarget.builtin === 'all' ? [] : [
      { label: t('views.moveUp'), icon: <ArrowUp size={12} />, onClick: () => move(menuTarget.id, -1), disabled: menuIndex <= 0, separator: true },
      { label: t('views.moveDown'), icon: <ArrowDown size={12} />, onClick: () => move(menuTarget.id, 1), disabled: menuIndex >= others.length - 1 },
      { label: t('common.delete'), icon: <Trash2 size={12} />, onClick: () => void deleteViewWithUndo(menuTarget.id), danger: true, separator: true },
    ]),
  ] : [];

  return {
    allButton: all && button(all, false),
    group: (
      <div ref={groupRef} className="w-full flex flex-col items-center gap-1">
        {shown.map((d) => button(d, true))}
      </div>
    ),
    menu: menu && menuTarget && (
      <ContextMenu x={menu.x} y={menu.y} actions={menuActions} onClose={() => setMenu(null)} />
    ),
  };
}
