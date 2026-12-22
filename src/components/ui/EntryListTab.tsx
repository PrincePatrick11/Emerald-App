import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { useTranslation } from 'react-i18next';
import { Search } from '../../lib/emeraldIconSet';
import { useUIStore } from '../../store/uiStore';
import { useSettingsStore } from '../../store/settingsStore';
import ContextMenu, { type ContextMenuAction } from './ContextMenu';

/** Rows per step when the list runs without a limit ("all"). */
const RENDER_STEP = 100;

export interface RenderRowArgs<T> {
  item: T;
  /** The result of `isActive`, so that a custom row can mark the selection
   *  without stating the same condition a second time. */
  isActive: boolean;
  isRenaming: boolean;
  renameValue: string;
  setRenameValue: (v: string) => void;
  commitRename: () => void;
  cancelRename: () => void;
  openCtxMenu: (e: React.MouseEvent) => void;
}

export interface EntryListTabProps<T> {
  items: T[];
  getId: (item: T) => string;
  getTitle: (item: T) => string;
  /** What renaming starts with: the saved title, without "Untitled…". If absent, `getTitle`. */
  getEditTitle?: (item: T) => string;
  /** The date at the right of the title, the same place in every row. */
  getDate?: (item: T) => string | null | undefined;
  /** What the second line starts with (the category). */
  getSubtitle?: (item: T) => string | null | undefined;
  /** The values of the blocks after the subtitle (symbol and short value): shown whole, or all as symbols, or "…" — never cut one by one. */
  getInfo?: (item: T) => ReactNode;
  getIcon?: (item: T) => ReactNode;
  isActive?: (item: T) => boolean;
  onOpen?: (item: T) => void;
  onOpenNewTab?: (item: T) => void;
  onDragStart?: (item: T) => void;
  onRename: (item: T, newTitle: string) => void | Promise<void>;
  contextMenuActions: (item: T, startRename: () => void) => ContextMenuAction[];
  emptyMessage: string;
  /** Fully custom row content (both normal and renaming state). Overrides getIcon/onOpen/onOpenNewTab/onDragStart for rendering — search, empty-state, and the context menu popup stay centrally handled. `isActive` is not overridden but handed to the row, which decides how to show it. */
  renderRow?: (args: RenderRowArgs<T>) => ReactNode;
}

/** How long the scrollbar stays after the last scroll event. */
const SCROLLBAR_LINGER_MS = 800;
/** How close to the list's right edge, from either side, brings the scrollbar up. */
const SCROLLBAR_EDGE_PX = 12;

/** WebKit does not repaint a custom scrollbar when only its colour rule changes:
 *  it has to be rebuilt, which taking the overflow away for one layout does. */
function setScrollbarShown(nav: HTMLElement, shown: boolean) {
  nav.classList.toggle('scrollbar-shown', shown);
  nav.style.overflowY = 'hidden';
  void nav.offsetWidth;
  nav.style.overflowY = '';
}

/**
 * The second line of a row: the subtitle (the category), then the values of
 * the blocks. The values step down as a whole, never one by one: first all with
 * their text, then, when that does not fit, all as their symbols alone
 * (`--symbols`), then as many symbols as fit whole and a "…". Only when even
 * the subtitle does not fit does it give way. It looks after every render and
 * may step one level down per pass; a width or text change starts over at the
 * full text. In the last step the parts that do not fit are hidden by a class
 * the effect owns (`entry-list-info--off`) — cleared at the start of every pass.
 * The contract with `ShortInfo` (`useEntryRows`): `.entry-list-info` per part,
 * `.entry-list-info-text` for the droppable text, the leading `svg` or
 * `.entry-list-info-symbol` as its symbol.
 */
function EntrySubLine({ subtitle, info }: { subtitle: string | null | undefined; info: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const dotsRef = useRef<HTMLSpanElement>(null);
  const [mode, setMode] = useState<'full' | 'symbols' | 'dots'>('full');
  // Only there to render again: `setMode('full')` alone does nothing when the mode already is.
  const [, setWidthChanges] = useState(0);
  const shown = useRef<string | null>(null);
  // What the parts and the subtitle take as symbols, measured in that step, for the last one.
  const measured = useRef<{ parts: number[]; subtitle: number } | null>(null);
  const hasInfo = Array.isArray(info) && info.length > 0;

  // Back to the full text whenever the width changes; the render this causes lets the layout effect below look again.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => { setMode('full'); setWidthChanges((n) => n + 1); });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const parts = [...el.querySelectorAll<HTMLElement>('.entry-list-info')];
    parts.forEach((part) => part.classList.remove('entry-list-info--off'));
    const text = [...el.children].filter((c) => !c.hasAttribute('aria-hidden')).map((c) => c.textContent).join('|');
    if (text !== shown.current) {
      shown.current = text;
      if (mode !== 'full') { setMode('full'); return; }
    }
    if (!hasInfo) return;
    const hasSymbol = (part: HTMLElement) => !!part.querySelector('svg, .entry-list-info-symbol');
    // By the edges, not `scrollWidth`: that rounds, and a tenth of a pixel is enough to cut a text.
    const overflows = () => {
      const last = [...el.children].reverse().find((c) => (c as HTMLElement).offsetParent !== null);
      return !!last && last.getBoundingClientRect().right > el.getBoundingClientRect().right + 0.01;
    };
    if (mode === 'full') {
      if (overflows()) setMode('symbols');
    } else if (mode === 'symbols') {
      // A part without a symbol has nothing to show in this step.
      parts.filter((part) => !hasSymbol(part)).forEach((part) => part.classList.add('entry-list-info--off'));
      if (overflows()) {
        const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
        const sub = el.firstElementChild?.classList.contains('entry-list-info') ? 0 : (el.firstElementChild?.getBoundingClientRect().width ?? 0) + gap;
        measured.current = { parts: parts.map((part) => part.getBoundingClientRect().width), subtitle: sub };
        setMode('dots');
      }
    } else {
      // The subtitle's width carries its gap, each part pays its own, and so does the "…".
      const m = measured.current;
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      const dots = (dotsRef.current?.getBoundingClientRect().width ?? 0) + gap;
      let room = el.clientWidth - (m?.subtitle ?? 0) - dots;
      parts.forEach((part, i) => {
        const w = (m?.parts[i] ?? Infinity) + gap;
        if (hasSymbol(part) && w <= room) room -= w;
        else part.classList.add('entry-list-info--off');
      });
    }
  });

  return (
    <div ref={ref} className={`entry-list-sub text-xs flex items-center gap-2 min-w-0 overflow-hidden${mode === 'full' ? '' : ' entry-list-sub--symbols'}`}>
      {subtitle && <span className={hasInfo && mode !== 'dots' ? 'shrink-0' : 'truncate'}>{subtitle}</span>}
      {info}
      {mode === 'dots' && <span ref={dotsRef} aria-hidden className="shrink-0">…</span>}
    </div>
  );
}

export default function EntryListTab<T>({
  items, getId, getTitle, getEditTitle = getTitle, getDate, getSubtitle, getInfo, getIcon, isActive, onOpen, onOpenNewTab, onDragStart,
  onRename, contextMenuActions, emptyMessage, renderRow,
}: EntryListTabProps<T>) {
  const { t } = useTranslation();
  const { searchQuery, setSearchQuery } = useUIStore(
    useShallow((s) => ({ searchQuery: s.searchQuery, setSearchQuery: s.setSearchQuery }))
  );

  const [ctxMenu, setCtxMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  // How many entries the vault setting shows; "Show more" adds
  // one limit each time. A tab switch remounts the list and starts over.
  const limit = useSettingsStore((s) => s.settings.leftList.limit);
  const [pages, setPages] = useState(1);
  // Even without a limit ("all"), not everything is drawn at once: first
  // a chunk, the rest once the list is scrolled there. Thousands of
  // rows would otherwise cost a noticeable redraw on every click (new `activeView`) and at
  // startup.
  const [rendered, setRendered] = useState(RENDER_STEP);
  // A new limit or a new search starts at the first page again.
  useEffect(() => { setPages(1); setRendered(RENDER_STEP); }, [limit, searchQuery]);

  const query = searchQuery.trim().toLowerCase();
  const matching = query ? items.filter((item) => getTitle(item).toLowerCase().includes(query)) : items;
  const visible = matching.slice(0, limit === null ? rendered : limit * pages);
  const hiddenCount = limit === null ? 0 : matching.length - visible.length;
  const hasUnrendered = limit === null && visible.length < matching.length;

  const navRef = useRef<HTMLElement>(null);
  const scrollEndTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(scrollEndTimer.current), []);
  // The scrollbar shows only while the list moves or the pointer is at its edge
  // (`.scrollbar-shown` in index.css). `:hover` cannot do this: a hidden thumb is not
  // repainted when the pointer reaches it. On the element, not in state: neither
  // a scroll nor a mouse move may re-render the whole list.
  const pointerAtEdge = useRef(false);
  const showScrollbarForNow = () => {
    const nav = navRef.current;
    if (!nav) return;
    if (!nav.classList.contains('scrollbar-shown')) setScrollbarShown(nav, true);
    clearTimeout(scrollEndTimer.current);
    scrollEndTimer.current = setTimeout(() => {
      if (!pointerAtEdge.current) setScrollbarShown(nav, false);
    }, SCROLLBAR_LINGER_MS);
  };
  // On the window, not the list: over the scrollbar itself WebKit reports the
  // pointer as having left the list and sends nothing more, so the state just
  // stays "at the edge" until the pointer moves away from it elsewhere.
  useEffect(() => {
    const onMove = (e: globalThis.MouseEvent) => {
      const nav = navRef.current;
      // A held button may be dragging the thumb: hiding would rebuild the bar under it.
      if (!nav || e.buttons) return;
      const rect = nav.getBoundingClientRect();
      const atEdge = e.clientY >= rect.top && e.clientY <= rect.bottom
        && e.clientX >= rect.right - SCROLLBAR_EDGE_PX && e.clientX <= rect.right + SCROLLBAR_EDGE_PX
        && nav.scrollHeight > nav.clientHeight;
      if (atEdge === pointerAtEdge.current) return;
      pointerAtEdge.current = atEdge;
      showScrollbarForNow();
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only touches refs
  }, []);
  const sentinelRef = useRef<HTMLDivElement>(null);
  // Recreated on every growth: a fresh observer reports immediately whether the edge
  // is still visible, so even a tall screen fills up without
  // having to scroll first.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!hasUnrendered || !sentinel) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry?.isIntersecting) setRendered((n) => n + RENDER_STEP); },
      { root: navRef.current, rootMargin: '600px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasUnrendered, rendered]);

  const openCtxMenu = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    setCtxMenu({ id, x: e.clientX, y: e.clientY });
  };

  const startRename = (item: T) => {
    setRenameValue(getEditTitle(item));
    setRenamingId(getId(item));
  };

  const commitRename = async () => {
    if (!renamingId) return;
    const item = items.find((it) => getId(it) === renamingId);
    if (item && renameValue.trim()) await onRename(item, renameValue.trim());
    setRenamingId(null);
  };

  const ctxItem = ctxMenu ? items.find((it) => getId(it) === ctxMenu.id) : undefined;

  return (
    <div className="flex flex-col h-full">
      {/* Right under the sheet's top edge: the 1px is the sheet's border, so the
          field starts where its surface does and shares a centre line with the
          rail's first button. No divider: the list sits directly on the frame.
          The 13px keep it clear of the list below. No create button here: see the
          rail's plus and the views. */}
      <div className="entry-list-search-row pt-px pb-[13px] px-3 flex-shrink-0 flex items-center">
        <div className="entry-list-search flex-1 flex items-center gap-2 rounded-md px-2.5 h-[30px] min-w-0">
          <Search size={14} className="text-subtle flex-shrink-0" />
          <input
            type="text"
            placeholder={t('search.placeholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="sidebar-search-input bg-transparent text-sm text-soft placeholder:text-subtle outline-none w-full selectable"
          />
        </div>
      </div>

      <nav ref={navRef} onScroll={showScrollbarForNow} className="entry-list-nav flex-1 overflow-y-auto py-2 pl-2 pr-1 mr-1">
        {matching.length === 0 ? (
          // Two lines in place of the first entry, without icon and button;
          // the view next to it carries the large empty state.
          <div className="px-2 py-1.5">
            <p className="text-[13px] text-muted">
              {items.length > 0 ? t('sidebar.noResultsFor', { query: searchQuery.trim() }) : emptyMessage}
            </p>
            <p className="text-xs text-subtle">
              {items.length > 0 ? t('sidebar.noResultsHint') : t('sidebar.emptyHint')}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {visible.map((item) => {
              const id = getId(item);

              if (renderRow) {
                return (
                  <div key={id}>
                    {renderRow({
                      item,
                      isActive: isActive?.(item) ?? false,
                      isRenaming: renamingId === id,
                      renameValue,
                      setRenameValue,
                      commitRename,
                      cancelRename: () => setRenamingId(null),
                      openCtxMenu: (e) => openCtxMenu(e, id),
                    })}
                  </div>
                );
              }

              const title = getTitle(item);
              const date = getDate?.(item);
              const subtitle = getSubtitle?.(item);
              const info = getInfo?.(item);
              const subLine = (subtitle || (Array.isArray(info) && info.length > 0)) && <EntrySubLine subtitle={subtitle} info={info} />;
              const icon = getIcon?.(item);
              const active = isActive?.(item) ?? false;
              const dragHandler = onDragStart;

              if (renamingId === id) {
                return (
                  <div key={id} className={`sidebar-item ${active ? 'active' : ''}`}>
                    {icon}
                    <div className="flex-1 min-w-0">
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenamingId(null); }}
                        className="w-full bg-transparent text-sm text-soft outline-none selectable truncate"
                      />
                      {subLine}
                    </div>
                  </div>
                );
              }

              return (
                <button
                  key={id}
                  onPointerDown={dragHandler ? (e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    dragHandler(item);
                  } : undefined}
                  onClick={onOpen ? () => onOpen(item) : undefined}
                  // Chromium starts autoscroll on the middle `mousedown` in the scrolling
                  // list and then sends no `auxclick` — the same trap as on a tab pill.
                  onMouseDown={onOpenNewTab ? (e) => { if (e.button === 1) e.preventDefault(); } : undefined}
                  onAuxClick={onOpenNewTab ? (e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      onOpenNewTab(item);
                    }
                  } : undefined}
                  onContextMenu={(e) => openCtxMenu(e, id)}
                  className={`sidebar-item w-full text-left ${dragHandler ? 'cursor-grab active:cursor-grabbing' : ''} ${active ? 'active' : ''}`}
                >
                  {icon}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2">
                      <div className="entry-list-title truncate flex-1 min-w-0">{title}</div>
                      {date && <span className="entry-list-when text-xs">{date}</span>}
                    </div>
                    {subLine}
                  </div>
                </button>
              );
            })}
            {/* `limit !== null` already follows from `hiddenCount > 0`; only TypeScript does not know that. */}
            {hiddenCount > 0 && limit !== null && (
              <button
                type="button"
                onClick={() => setPages((p) => p + 1)}
                className="entry-list-more"
              >
                {t('sidebar.showMore', { count: Math.min(limit, hiddenCount) })}
              </button>
            )}
            {hasUnrendered && <div ref={sentinelRef} aria-hidden className="h-px" />}
          </div>
        )}
      </nav>

      {ctxMenu && ctxItem && (
        <ContextMenu
          x={ctxMenu.x} y={ctxMenu.y}
          onClose={() => setCtxMenu(null)}
          actions={contextMenuActions(ctxItem, () => startRename(ctxItem))}
        />
      )}
    </div>
  );
}
