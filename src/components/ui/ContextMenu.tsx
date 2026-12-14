import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { moveMenuFocus } from '../../lib/menuKeys';
import { useOutsideClick } from '../../hooks/useOutsideClick';
import { createPortal } from 'react-dom';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { Check } from 'lucide-react';

export interface ContextMenuAction {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  danger?: boolean;
  /** Greyed out instead of hidden: a menu whose entries disappear depending on
   *  the situation changes its order on every call. Same
   *  meaning as disabled in MenuDropdown. */
  disabled?: boolean;
  /** A line above this entry, starting a new section of the menu. */
  separator?: boolean;
  /** The key that does the same, shown at the entry's end, such as `⌘D`. */
  shortcut?: string;
  /** A short line below the label — why a greyed-out entry cannot be used, where a tooltip would not show. */
  note?: string;
  /** Makes it a checkmark entry (a setting that is on or off) — the tick takes the icon's place, as in `MenuDropdown`. */
  checked?: boolean;
}

/**
 * A section of its own instead of an entry: a heading and a row of controls,
 * such as the tab menu's colours. `row` gets the menu's close. The menu's
 * ↑/↓ reach the row at its control with `tabIndex={0}` (a roving tabindex,
 * as in `ColorSwatches`) and pass over it as one entry — unless the row keeps
 * a key for itself by stopping it, as `ColorSwatches` with `columns` does
 * with ↑/↓ between its rows. Moving inside it is the row's own business.
 */
export interface ContextMenuRow {
  row: (close: () => void) => ReactNode;
  /** The heading above the row, also its accessible name. */
  label: string;
  /** A line above the heading, starting a new section of the menu. */
  separator?: boolean;
}

export type ContextMenuEntry = ContextMenuAction | ContextMenuRow;

const isRow = (entry: ContextMenuEntry): entry is ContextMenuRow => 'row' in entry;

interface Props {
  x: number;
  y: number;
  actions: ContextMenuEntry[];
  onClose: () => void;
  /**
   * `right`: `x` is the right edge; the menu ends there, like a
   * right-aligned `Dropdown`. For menus on a button at the right edge (the
   * sidebar's value buttons); otherwise it would first flip away to the left.
   */
  align?: 'left' | 'right';
  /** Minimum width in px; shorter for the terse menus of the value buttons (120). */
  minWidth?: number;
  /**
   * Opened by keyboard (the context-menu key, Shift+F10): the first entry
   * takes the focus. Not for a right click — focus moving into the menu would
   * collapse the text selection that Copy works on.
   */
  focusFirst?: boolean;
}

/**
 * On an entry or in a row: stopPropagation keeps the menu open,
 * preventDefault keeps the selection alive — otherwise focus moves to the
 * button on mousedown, the selection in the field collapses and Copy would
 * have nothing left to copy. Same trick as in MenuDropdown and
 * TitleBarMenuButton.
 */
function keepMenu(event: ReactMouseEvent): void {
  event.stopPropagation();
  event.preventDefault();
}

/** Distance the panel keeps from every window edge. */
const VIEWPORT_MARGIN = 8;

/**
 * Flip-then-clamp on one axis: flips the panel back to the cursor if
 * it would otherwise hit the far edge, and then shifts it into the window in every case.
 * Without the clamping, a menu taller than the click Y offset
 * gets a negative `top` and is cut off at the top.
 */
function place(cursor: number, size: number, viewport: number): number {
  const flipped = cursor + size > viewport - VIEWPORT_MARGIN ? cursor - size : cursor;
  const max = Math.max(VIEWPORT_MARGIN, viewport - size - VIEWPORT_MARGIN);
  return Math.min(Math.max(flipped, VIEWPORT_MARGIN), max);
}

/** The entries the arrow keys walk through: the enabled ones, and each row's current stop. */
function enabledItems(menu: HTMLElement | null): HTMLButtonElement[] {
  return [...(menu?.querySelectorAll<HTMLButtonElement>(
    '.context-menu-item:not(:disabled), .context-menu-row [tabindex="0"]',
  ) ?? [])];
}

export default function ContextMenu({ x, y, actions, onClose, align = 'left', minWidth = 160, focusFirst = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    if (!ref.current) return;
    const { width, height } = ref.current.getBoundingClientRect();
    setPos({
      left: place(align === 'right' ? x - width : x, width, window.innerWidth),
      top: place(y, height, window.innerHeight),
    });
  }, [x, y, align]);

  // Delay, to skip the right-clicking mousedown that opened this menu.
  // Escape in the capture phase: a menu above a modal is the topmost
  // layer, and without intercepting it the same key would also close the modal
  // below, whose handler is likewise attached to the document.
  useOutsideClick(true, onClose, { refs: [ref], escape: 'capture', delay: 50 });

  useEffect(() => {
    if (focusFirst) enabledItems(ref.current)[0]?.focus();
  }, [focusFirst]);

  const renderRow = (row: ContextMenuRow, key: number) => (
    <div key={key} role="group" aria-label={row.label}>
      <div className="context-menu-label" aria-hidden>{row.label}</div>
      <div className="context-menu-row" onMouseDown={keepMenu}>{row.row(onClose)}</div>
    </div>
  );

  const renderItem = (action: ContextMenuAction, key: number) => (
    <button
      key={key}
      disabled={action.disabled}
      onMouseDown={keepMenu}
      onClick={() => { action.onClick(); onClose(); }}
      role={action.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={action.checked}
      className={`context-menu-item w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 transition-colors ${
        action.danger
          ? 'context-menu-item-danger text-danger hover:text-danger-raise hover:bg-danger-wash'
          : 'context-menu-item-default text-soft hover:text-primary hover:bg-well-raise'
      }${action.disabled ? ' opacity-45 cursor-default pointer-events-none' : ''}`}
    >
      {action.checked === undefined
        ? (action.note ? <span className="self-start mt-0.5 inline-flex">{action.icon}</span> : action.icon)
        : <span className="w-3 flex-shrink-0 inline-flex">{action.checked && <Check size={12} />}</span>}
      {action.note ? (
        <span className="flex flex-col min-w-0">
          <span>{action.label}</span>
          <span className="text-[11px] text-subtle max-w-[16rem] whitespace-normal">{action.note}</span>
        </span>
      ) : action.label}
      {action.shortcut && <span className="context-menu-shortcut">{action.shortcut}</span>}
    </button>
  );

  // Portal to `document.body`, for the same reason as in `EmojiPicker`:
  // `.app-sidebar` and `.app-main` carry `position: relative;
  // z-index: 1` in both themes and are thus sibling stacking contexts. Rendered
  // inline, the `z-[9999]` only applies inside the sidebar and loses against
  // the main area painted later; a higher number changes nothing about that.
  return createPortal(
    <div
      ref={ref}
      // `w-max`: at a click position near the window edge the menu would otherwise
      // shrink while being measured and end up wider than measured after being shifted.
      role="menu"
      onKeyDown={(event) => moveMenuFocus(event, enabledItems(event.currentTarget))}
      // A right click in the menu — or Windows' context-menu key, whose
      // `contextmenu` arrives after its menu took the focus — is the menu's:
      // the app-wide edit menu would otherwise open on top.
      onContextMenu={(event) => event.preventDefault()}
      className="context-menu fixed z-[9999] w-max border rounded-lg shadow-menu py-1"
      style={{ left: pos.left, top: pos.top, minWidth }}
    >
      {actions.map((entry, i) => [
        entry.separator && i > 0 && <div key={`separator-${i}`} className="context-menu-separator" role="separator" />,
        isRow(entry) ? renderRow(entry, i) : renderItem(entry, i),
      ])}
    </div>,
    document.body
  );
}
