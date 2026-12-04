import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronUp, PanelRight } from 'lucide-react';
import { PANEL_MIN_HEIGHT, clampPanelHeight, clampPanelWidth } from '../../lib/areaLayout';
import { setPropertiesPanel, usePropertiesPanel } from '../../store/layoutStore';
import { useUIStore } from '../../store/uiStore';
import { useAreaId } from '../layout/areas/AreaContext';
import Button from './Button';

/** Distance of the floating window from the area's top and right edge, and the gap to the page beside it. */
const PANEL_INSET = 12;

type Edge = 'x' | 'y' | 'xy';

/**
 * A page with its properties beside it in a floating window, in the top right
 * corner of the area it is shown in — an entry's or a library page's. The
 * window keeps its place while the page scrolls, can be folded away (its
 * header's chevron; `PropertiesToggle` in the page's head brings it back) and
 * dragged wider and taller at its left and bottom edge. Open state and size
 * belong to the area and are saved with the vault's layout (`layoutStore`).
 *
 * The page keeps clear of the open window instead of running beneath it, so
 * nothing is hidden behind it.
 *
 * A drag only renders this frame: `children` and `panel` are elements its
 * caller made, which React does not render again for the frame's own state.
 * The size is stored once, when the drag ends.
 */
export default function PropertiesFrame({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  const { t } = useTranslation();
  const areaId = useAreaId();
  const stored = usePropertiesPanel(areaId);
  const viewLocked = useUIStore((s) => s.viewLocked);
  const [drag, setDrag] = useState<{ width: number; height: number | null } | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const start = useRef({ x: 0, y: 0, width: 0, height: 0, edge: 'x' as Edge, moved: false });

  const width = drag?.width ?? stored.width;
  const height = drag ? drag.height : stored.height;
  const open = stored.open;

  // Tells the View menu that this area has a properties window to show or fold.
  useLayoutEffect(() => {
    const { countPropertiesFrame } = useUIStore.getState();
    countPropertiesFrame(areaId, 1);
    return () => countPropertiesFrame(areaId, -1);
  }, [areaId]);

  // A drag the lock or a fold cuts short loses its handle, and with it the
  // pointer-up: it ends here, unsaved.
  useEffect(() => {
    if (viewLocked || !open) setDrag(null);
  }, [viewLocked, open]);

  const onPointerDown = (edge: Edge) => (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const box = panelRef.current?.getBoundingClientRect();
    // A width drag starts from the width it is drawn at: a narrow area may
    // show it narrower than stored. A height drag leaves the width alone.
    const from = box && edge !== 'y' ? clampPanelWidth(box.width) : width;
    start.current = { x: event.clientX, y: event.clientY, width: from, height: box?.height ?? PANEL_MIN_HEIGHT, edge, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ width: from, height });
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const { x, y, edge } = start.current;
    start.current.moved = true;
    setDrag({
      // Its right edge stays where it is: pulling the left edge leftwards widens it.
      width: edge === 'y' ? start.current.width : clampPanelWidth(start.current.width + x - event.clientX),
      height: edge === 'x' ? height : clampPanelHeight(start.current.height + event.clientY - y),
    });
  };

  // Stores only what the drag changed: a press without a move stores
  // nothing, a height drag not the width it was drawn at.
  const onPointerUp = () => {
    if (!drag) return;
    const { edge, moved } = start.current;
    if (moved) {
      setPropertiesPanel(areaId, {
        ...(edge !== 'y' ? { width: drag.width } : {}),
        ...(edge !== 'x' ? { height: drag.height } : {}),
      });
    }
    setDrag(null);
  };

  const handle = (edge: Edge) => (
    <div
      className={`properties-float-resize properties-float-resize--${edge}`}
      onPointerDown={onPointerDown(edge)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onLostPointerCapture={onPointerUp}
      aria-hidden
    />
  );

  return (
    <div
      className="properties-frame relative h-full flex"
      style={{ '--properties-space': open ? `${width + PANEL_INSET}px` : '0px' } as CSSProperties}
    >
      <div className="properties-frame-page flex-1 min-w-0 h-full">{children}</div>
      {open && (
        <aside
          ref={panelRef}
          aria-label={t('properties.title')}
          className={`properties-float${drag ? ' properties-float--dragging' : ''}`}
          style={{ top: PANEL_INSET, right: PANEL_INSET, width, height: height ?? undefined }}
        >
          <div className="properties-float-header">
            <span className="label-xs truncate">{t('properties.title')}</span>
            <button
              type="button"
              className="properties-float-collapse"
              title={t('properties.collapse')}
              aria-label={t('properties.collapse')}
              onClick={() => setPropertiesPanel(areaId, { open: false })}
            >
              <ChevronUp size={14} />
            </button>
          </div>
          <div className="properties-float-body">{panel}</div>
          {!viewLocked && (
            <>
              {handle('x')}
              {handle('y')}
              {handle('xy')}
            </>
          )}
        </aside>
      )}
    </div>
  );
}

/** In the page's head while the properties window is folded away: brings it back. */
export function PropertiesToggle() {
  const { t } = useTranslation();
  const areaId = useAreaId();
  const open = usePropertiesPanel(areaId).open;
  if (open) return null;
  return (
    <Button
      tone="neutral"
      onClick={() => setPropertiesPanel(areaId, { open: true })}
      title={t('properties.show')}
      aria-label={t('properties.show')}
    >
      <PanelRight size={14} />
      <span>{t('properties.title')}</span>
    </Button>
  );
}
