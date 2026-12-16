import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpDown, ChevronDown, Filter, PanelsTopLeft, Plus } from 'lucide-react';
import Button from './Button';
import { useOutsideClick } from '../../hooks/useOutsideClick';
import { moveMenuFocus } from '../../lib/menuKeys';
import { ListSearchField } from './ListToolbar';
import { DATE_CALENDAR_SELECTOR } from './DateField';
import type { ListExtraAction, ListPrimaryAction } from './ListPage';

/** The width of a head menu; the view switch's menu is as wide as it needs. */
const MENU_WIDTH = 264;
/** A filter menu with conditions on block values: room for a condition's row at its full width, and in a group nearly so. */
const MENU_WIDTH_ROOMY = 540;
const MENU_GAP = 4;
const EDGE = 8;
/** Less room than this below the button opens the menu above it, if there is more there. */
const MIN_ROOM_BELOW = 240;
/** What the arrow keys stop at in a menu: its rows, the layout buttons, the filter chips, a field. */
const MENU_STOPS = 'button:not(:disabled), input:not(:disabled)';

/**
 * A button of a view's head that opens a menu below it (above it when the head
 * sits low in the window); ArrowDown opens it with the focus on its first row,
 * the arrow keys move through it. The menu is portalled
 * (areas clip), stays inside the window, closes on a press outside, on Escape
 * — which hands the focus back to the button — and through `close`.
 */
export function HeaderMenuButton({ icon, label, text, badge, active, wide, roomy, children }: {
  icon: ReactNode;
  label: string;
  /** Shown on the button instead of `label`, in every width (the view switch names the current view). */
  text?: string;
  /** A count on the button (active filters). */
  badge?: number;
  /** Something in the menu deviates from its resting state. */
  active?: boolean;
  /** The menu as wide as it needs, not the fixed width (the view switch). */
  wide?: boolean;
  /** A wider fixed width, for rows of several fields (conditions on block values). */
  roomy?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  // Opened by ArrowDown: the first row takes the focus once the menu is placed.
  const [focusFirst, setFocusFirst] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = () => setOpen(false);
  // A dropdown or calendar inside the menu (a filter condition's value) opens on `body`: a click there is no click outside.
  useOutsideClick(open, close, { refs: [buttonRef, menuRef], inside: `.list-toolbar-menu, ${DATE_CALENDAR_SELECTOR}` });

  // Escape closes the menu alone and gives the focus back to its button.
  useLayoutEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // A condition's calendar is open: Escape closes it alone.
      if (document.querySelector(DATE_CALENDAR_SELECTOR)) return;
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    // Placed once when it opens: a resized window or area would leave it behind.
    const onResize = () => setOpen(false);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  // Under the button, kept inside the window; above it only for a head low in
  // the window (the bottom area of a split), where below would leave a sliver.
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const box = buttonRef.current.getBoundingClientRect();
    // Never wider than the window: in a narrow one the rows shrink instead.
    const width = wide ? undefined : Math.min(roomy ? MENU_WIDTH_ROOMY : MENU_WIDTH, window.innerWidth - 2 * EDGE);
    // Flush with the button's left edge; where that would run out of the window, with its right edge.
    const fits = width === undefined || box.left + width <= window.innerWidth - EDGE;
    const left = Math.max(EDGE, fits ? box.left : box.right - (width ?? box.width));
    const below = window.innerHeight - box.bottom - MENU_GAP - EDGE;
    const above = box.top - MENU_GAP - EDGE;
    const upwards = below < MIN_ROOM_BELOW && above > below;
    setStyle({
      position: 'fixed',
      ...(upwards ? { bottom: window.innerHeight - box.top + MENU_GAP } : { top: box.bottom + MENU_GAP }),
      ...(width === undefined ? { left: box.left, minWidth: Math.max(box.width, 200) } : { left, width }),
      maxHeight: upwards ? above : below,
      zIndex: 9999,
    });
  }, [open, wide, roomy]);

  useLayoutEffect(() => {
    if (!open || !style || !focusFirst) return;
    menuRef.current?.querySelector<HTMLElement>(MENU_STOPS)?.focus();
    setFocusFirst(false);
  }, [open, style, focusFirst]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`view-header-button${text ? ' view-header-button--named' : ''}`}
        data-open={open ? '' : undefined}
        data-active={active ? '' : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        aria-label={badge ? `${label} (${badge})` : label}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown') return;
          event.preventDefault();
          setFocusFirst(true);
          setOpen(true);
        }}
      >
        {icon}
        {text ? <span className="view-header-text">{text}</span> : <span className="view-header-label">{label}</span>}
        {!!badge && <span className="view-header-badge">{badge}</span>}
        <ChevronDown size={12} className="view-header-chevron" />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          className="menu-surface view-header-menu"
          style={style ?? { position: 'fixed', visibility: 'hidden' }}
          // Up/Down/Home/End move between the enabled rows, as in every menu of the app.
          onKeyDown={(event) => moveMenuFocus(
            event,
            Array.from(menuRef.current?.querySelectorAll<HTMLElement>(MENU_STOPS) ?? []),
          )}
        >
          {children(close)}
        </div>,
        document.body,
      )}
    </>
  );
}

export interface ViewHeaderProps {
  /** The search field at the start of the head; without `onSearch` there is none. */
  search?: string;
  onSearch?: (value: string) => void;
  searchPlaceholder?: string;
  /** Before the search: the view switch of the left side area. */
  lead?: ReactNode;
  primaryAction?: ListPrimaryAction;
  /** Compact icon buttons beside the primary action (a view's settings, the Trash's selection). */
  extraActions?: ListExtraAction[];
  /** The "Display" menu's content; without it there is no button. */
  display?: ReactNode;
  /** The "Sort" menu's content. */
  sort?: ReactNode;
  /** The "Filter" menu's content and how many filters are on. */
  filter?: { content: ReactNode; active: number; roomy?: boolean };
  /** `page`: above a list on its own; `side`: the left side area, icons only. */
  variant?: 'page' | 'side';
}

/** Spelled out: Tailwind drops component classes it cannot find whole in the source. */
const VARIANT_CLASS = {
  page: 'view-header--page',
  side: 'view-header--side',
} as const;

/**
 * The head of a view: one slim row over the list, in the list's own area, so
 * two areas side by side or one above the other each have their own. The search, then
 * Display, Sort and Filter, each opening a menu, then the extra actions and New.
 * In a narrow area the buttons keep their icons only (a container query on
 * `.view-header`).
 */
export default function ViewHeader({
  search, onSearch, searchPlaceholder, lead, primaryAction, extraActions, display, sort, filter, variant = 'page',
}: ViewHeaderProps) {
  const { t } = useTranslation();
  return (
    <div className={`view-header ${VARIANT_CLASS[variant]}`}>
      {lead}
      {onSearch && (
        <div className="view-header-search">
          <ListSearchField value={search ?? ''} onChange={onSearch} placeholder={searchPlaceholder ?? t('search.placeholder')} />
        </div>
      )}
      <div className="view-header-tools">
        {display && (
          <HeaderMenuButton icon={<PanelsTopLeft size={14} />} label={t('listView.view')}>
            {() => display}
          </HeaderMenuButton>
        )}
        {sort && (
          <HeaderMenuButton icon={<ArrowUpDown size={14} />} label={t('listView.sort')}>
            {() => sort}
          </HeaderMenuButton>
        )}
        {filter && (
          <HeaderMenuButton icon={<Filter size={14} />} label={t('viewHeader.filter')} badge={filter.active} active={filter.active > 0} roomy={filter.roomy}>
            {() => <div className="view-header-filter">{filter.content}</div>}
          </HeaderMenuButton>
        )}
        {extraActions?.map((action) => (
          <Button key={action.label} tone="neutral" compact={!action.labelled} onClick={action.onClick} title={action.label} aria-label={action.label}>
            {action.icon}
            {action.labelled && <span>{action.label}</span>}
          </Button>
        ))}
        {primaryAction && (
          <Button
            tone={primaryAction.danger ? 'danger' : 'jade'}
            onClick={primaryAction.onClick}
            disabled={primaryAction.disabled}
            title={primaryAction.label}
            aria-label={primaryAction.label}
            className="view-header-primary"
          >
            {primaryAction.icon ?? <Plus size={14} className="flex-shrink-0" />}
            {/* A deleting action keeps its words in every width: its second press is the "Yes". */}
            <span className={`view-header-label truncate${primaryAction.danger ? ' view-header-label--kept' : ''}`}>{primaryAction.label}</span>
          </Button>
        )}
      </div>
    </div>
  );
}
