import {
  createContext, Fragment, useContext, useEffect, useLayoutEffect, useRef, useState,
  type CSSProperties, type PointerEvent, type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, type LucideIcon } from '../../lib/emeraldIconSet';
import { PANEL_MIN_HEIGHT, clampPanelHeight, clampPanelWidth } from '../../lib/areaLayout';
import { setPropertiesPanel, usePropertiesPanel } from '../../store/layoutStore';
import { useUIStore } from '../../store/uiStore';
import { useAreaId } from '../layout/areas/AreaContext';

/** Distance of the floating window from the area's top and right edge, and the gap to the page beside it. */
const PANEL_INSET = 12;

/**
 * Narrower than this, an area shows its properties as a strip of icons, one
 * per section, instead of the window beside the page (Z23, way A); a click
 * opens that section next to the strip.
 */
const NARROW_AREA_PX = 900;

/** What the page keeps clear for the strip: its content ends 14px before it (strip 38px + inset 12px − the page's own 32px + 14px). */
const STRIP_SPACE = 32;
/** Where the section beside the strip starts while the page's head is one row (Z23). */
const POP_TOP = 56;

type Edge = 'x' | 'y' | 'xy';

/** One section of a page's properties: the whole of it in the window, an icon of the strip in a narrow area. */
export interface PropertiesSectionDef {
  id: string;
  icon: LucideIcon;
  label: string;
  content: ReactNode;
}

/**
 * The label of the section open next to the strip, or `null` in the window.
 * Next to the strip a section stands alone: `SidebarSection` shows its header
 * without folding, `PropertiesSection` gets a header of its own.
 */
const StripSection = createContext<string | null>(null);

/** The label of the section opened from the strip; `null` in the window beside the page. */
export function useStripSection(): string | null {
  return useContext(StripSection);
}

/**
 * A page with its properties beside it in a floating window, in the top right
 * corner of the area it is shown in — an entry's or a library page's. The
 * window is always there, keeps its place while the page scrolls and is
 * dragged wider and taller at its left and bottom edge. Its size belongs to
 * the area and is saved with the vault's layout (`layoutStore`).
 *
 * In an area narrower than `NARROW_AREA_PX` the same sections are a strip of
 * icons at the right edge instead; one opens next to it, over the page, and
 * closes on a second click, Escape or a click into the page. The arrow in the
 * window's head folds a wider area to the same strip, with an arrow of its own
 * at the top to unfold it; that is kept per area like the size, for every
 * page shown there, reading or editing.
 *
 * Without sections there is neither window nor strip, and the page takes the
 * area's whole width.
 *
 * The page keeps clear of window or strip through `--properties-space`
 * (`.page-inset` in index.css), inside its scroll area, so the scrollbar
 * stays at the area's right edge.
 *
 * A drag only renders this frame: `children` and the sections are elements
 * its caller made, which React does not render again for the frame's own
 * state. The size is stored once, when the drag ends.
 */
export default function PropertiesFrame({ sections, children }: { sections: PropertiesSectionDef[]; children: ReactNode }) {
  const { t } = useTranslation();
  const areaId = useAreaId();
  const stored = usePropertiesPanel(areaId);
  const viewLocked = useUIStore((s) => s.viewLocked);
  const [drag, setDrag] = useState<{ width: number; height: number | null } | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const start = useRef({ x: 0, y: 0, width: 0, height: 0, edge: 'x' as Edge, moved: false });
  const [narrow, setNarrow] = useState(false);
  // The section open next to the strip.
  const [shown, setShown] = useState<string | null>(null);
  // Its top edge: below the page's head, so date, Edit and Done stay in sight also where the head takes two rows.
  const [popTop, setPopTop] = useState(POP_TOP);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => setNarrow(frame.getBoundingClientRect().width < NARROW_AREA_PX);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  // A page whose head holds all it has (a custom block, a view) has no properties: no window, no strip.
  const none = sections.length === 0;
  const width = drag?.width ?? stored.width;
  const height = drag ? drag.height : stored.height;
  // Folded by its arrow: the strip a narrow area shows anyway, which has no arrow of its own there.
  const collapsed = stored.collapsed && !narrow;
  const strip = narrow || collapsed;
  const section = strip ? sections.find((s) => s.id === shown) : undefined;
  // Leaving the strip (a wider area) closes its section: it does not pop open again on return.
  useEffect(() => { if (!strip) setShown(null); }, [strip]);
  // A section that is gone (another entry without blocks) is closed too, so it does not pop open with the next one.
  useEffect(() => { if (shown && !sections.some((s) => s.id === shown)) setShown(null); }, [sections, shown]);

  // A drag the lock or the strip cuts short loses its handle, and with it the
  // pointer-up: it ends here, unsaved.
  useEffect(() => {
    if (viewLocked || strip) setDrag(null);
  }, [viewLocked, strip]);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const head = section ? frame?.querySelector('.entry-header-row') : null;
    if (!frame || !head) return;
    const measure = () => setPopTop(Math.max(POP_TOP, head.getBoundingClientRect().bottom - frame.getBoundingClientRect().top + 8));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(head);
    return () => observer.disconnect();
  }, [section]);

  // The section next to the strip closes on a click into the page and on
  // Escape within it. Clicks outside the area — a menu or picker its rows
  // opened in a portal — leave it open.
  useEffect(() => {
    if (!section) return;
    const inside = (target: EventTarget | null) =>
      target instanceof Node && (!!popRef.current?.contains(target) || !!stripRef.current?.contains(target));
    const onDown = (e: MouseEvent) => {
      if (frameRef.current?.contains(e.target as Node) && !inside(e.target)) setShown(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && inside(e.target)) setShown(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [section]);

  const onPointerDown = (edge: Edge) => (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const box = panelRef.current?.getBoundingClientRect();
    // A width drag starts from the width it is drawn at: the area may show
    // it narrower than stored. A height drag leaves the width alone.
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

  const space = none ? 0 : strip ? STRIP_SPACE : width + PANEL_INSET;

  return (
    <div
      ref={frameRef}
      className={`properties-frame relative h-full flex${strip && !none ? ' properties-frame--strip' : ''}`}
      style={{ '--properties-space': `${space}px` } as CSSProperties}
    >
      <div className="flex-1 min-w-0 h-full">{children}</div>
      {!strip && !none && (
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
              className="properties-fold-btn ml-auto"
              title={t('properties.collapse')}
              aria-label={t('properties.collapse')}
              onClick={() => setPropertiesPanel(areaId, { collapsed: true })}
            >
              <ChevronUp size={14} />
            </button>
          </div>
          <div className="properties-float-body">
            {sections.map((s) => <Fragment key={s.id}>{s.content}</Fragment>)}
          </div>
          {!viewLocked && (
            <>
              {handle('x')}
              {handle('y')}
              {handle('xy')}
            </>
          )}
        </aside>
      )}
      {strip && !none && (
        <nav ref={stripRef} aria-label={t('properties.title')} className="properties-strip">
          {collapsed && (
            <>
              <button
                type="button"
                className="properties-strip-btn"
                title={t('properties.expand')}
                aria-label={t('properties.expand')}
                onClick={() => { setShown(null); setPropertiesPanel(areaId, { collapsed: false }); }}
              >
                <ChevronDown size={16} />
              </button>
              <span className="properties-strip-divider" aria-hidden />
            </>
          )}
          {sections.map((s) => {
            const Icon = s.icon;
            const on = s.id === section?.id;
            return (
              <button
                key={s.id}
                type="button"
                className={`properties-strip-btn${on ? ' properties-strip-btn--on' : ''}`}
                title={s.label}
                aria-label={s.label}
                aria-pressed={on}
                onClick={() => setShown(on ? null : s.id)}
              >
                <Icon size={16} />
              </button>
            );
          })}
        </nav>
      )}
      {section && (
        <div ref={popRef} role="region" aria-label={section.label} className="properties-strip-pop"
          style={{ top: popTop, maxHeight: `calc(100% - ${popTop + 12}px)` }}
        >
          <StripSection.Provider value={section.label}>{section.content}</StripSection.Provider>
        </div>
      )}
    </div>
  );
}
