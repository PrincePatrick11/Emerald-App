import { Fragment, useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { ChevronDown } from '../../lib/emeraldIconSet';
import SearchField from './SearchField';
import { highlightMatch } from './highlightMatch';
import { useOutsideClick } from '../../hooks/useOutsideClick';
import { isImeComposing } from '../../lib/helpers';
import { keepRowInView, stepRow } from '../../lib/menuKeys';
import { matchesQuery } from '../../lib/searchText';
import { anchoredStyle, UNPLACED_MENU_STYLE, useMenuPosition } from '../../lib/menuPlacement';

export interface DropdownOption<T extends string> {
  value: T;
  label: string;
  /** Optional leading emoji in the menu row (CategorySelect). */
  emoji?: string;
  /** Optional leading icon before the label (TaskRow priority menu: flag). */
  icon?: ReactNode;
  /** Additional classes for the menu row, e.g. a priority colour on the active row. */
  className?: string;
  /** Not selectable in the current combination (ListToolbar: alphabetical/category
   *  sorting in the timeline); `title` explains why. */
  disabled?: boolean;
  title?: string;
  /** Quiet text at the row's right end, after the label (SettingRow: today's date in that format). */
  hint?: string;
  /**
   * The heading of the group the option is in: a heading opens each run of
   * options with the same group, a line parts it from the run before
   * (the conditions of a view: values by block; its sort: entry, blocks).
   */
  group?: string;
  /** What tells groups apart where two share a heading (two blocks of one name); the heading by default. */
  groupKey?: string;
}

interface Props<T extends string> {
  /** Chip prefix ("Sort: "). Only relevant for the default trigger. */
  label?: string;
  value: T;
  options: DropdownOption<T>[];
  onChange: (v: T) => void;
  /** Anchor edge of the menu; default 'left'. */
  align?: 'left' | 'right';
  /**
   * Portals the menu to document.body (fixed); needed when the trigger sits in
   * an overflow container (properties panels), where an absolutely
   * positioned menu would be clipped. Same pattern as ContextMenu.
   */
  portal?: boolean;
  /** Replaces the default chip trigger (EmojiPicker convention: the popover is unified, the trigger is not). */
  trigger?: (args: { open: boolean; toggle: () => void; selectedLabel: string }) => ReactNode;
  /** A longer menu before it scrolls (a grouped list: the values of all blocks). */
  tall?: boolean;
  /** Classes of the wrapper around the trigger, e.g. to let it fill a row. */
  className?: string;
  /**
   * A search field over the options (a long grouped list: the values of all
   * blocks), its words given here. It takes the focus on opening and finds an
   * option by its label, its hint or its group's heading, marking the
   * letters; a group without hits drops out. ↑/↓ move the current row, Enter
   * takes it; Escape empties the search first, then closes. The menu keeps the
   * size it opened with while the hits change.
   */
  search?: { placeholder: string; empty: string };
}

/** Space below which the menu opens upwards instead of being clipped at the bottom — its height at most. */
const MENU_MAX_HEIGHT = 240;
const TALL_MENU_MAX_HEIGHT = 384;

/**
 * The keys a menu around the list moves its own focus by (the view head's,
 * `moveMenuFocus`): kept inside the list, portalled or not — React hands a
 * portal's keys to its parents too. Other keys, app shortcuts among them, pass.
 */
const MENU_FOCUS_KEYS = new Set(['ArrowUp', 'ArrowDown', 'Home', 'End']);

/** The open menu wherever it hangs — for a popover holding a `portal` dropdown, which counts it as inside (`useOutsideClick`'s `inside`). */
export const DROPDOWN_MENU_SELECTOR = '.list-toolbar-menu';

export default function Dropdown<T extends string>({
  label, value, options, onChange, align = 'left', portal = false, trigger, tall = false, className, search,
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState(0);
  const [frozenSize, setFrozenSize] = useState<CSSProperties | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value)?.label ?? value;

  /** The search as it is compared; empty without a search. */
  const needle = search ? query.trim() : '';
  const shown = needle ? options.filter((o) => [o.label, o.hint, o.group].some((text) => text !== undefined && matchesQuery(text, needle))) : options;
  /** An emptied search starts again at the top. */
  const resetSearch = () => { setQuery(''); setCurrent(0); };

  const close = () => setOpen(false);
  /** Closed by a key: the focus goes back to the trigger, not to the page. */
  const closeToTrigger = () => {
    close();
    wrapRef.current?.querySelector<HTMLElement>('button')?.focus();
  };

  // menuRef as well: in portal mode the menu is not a descendant of the wrapper.
  useOutsideClick(open, close, { refs: [wrapRef, menuRef] });

  // Escape belongs to the menu alone: on the window in the capture phase, ahead
  // of what hangs on the document — a surrounding `Modal`, the view head's
  // menu the list may sit in. With a search it empties the search first.
  const queryRef = useRef(query);
  queryRef.current = query;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.stopPropagation();
      e.preventDefault();
      if (queryRef.current) resetSearch(); else closeToTrigger();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  // Portalled: under the trigger, above it where its largest height does not
  // fit below and there is more room above; placed once on opening.
  const portalPos = useMenuPosition(open && portal, wrapRef, menuRef, (anchor) => ({
    ...anchoredStyle(anchor, { needed: tall ? TALL_MENU_MAX_HEIGHT : MENU_MAX_HEIGHT, align }).style,
    minWidth: anchor.width,
  }), { deps: [align, tall] });

  // A menu on `body` stays where it opened while its row scrolls away: close it. Scroll events
  // do not bubble, hence the capture phase; the menu's own scrolling (a long list) is no reason.
  useEffect(() => {
    if (!open || !portal) return;
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [open, portal]);

  const toggle = () => {
    if (!open) {
      setQuery('');
      setFrozenSize(null);
      // The search starts at the chosen option.
      setCurrent(Math.max(options.findIndex((o) => o.value === value), 0));
    }
    setOpen((o) => !o);
  };

  // With a search, the size it opened with stays while the hits change.
  // A flag, not `search`: callers make that object anew on every render.
  const searchable = search !== undefined;
  const placed = !portal || portalPos !== null;
  useLayoutEffect(() => {
    if (!open || !searchable || frozenSize || !placed || !menuRef.current) return;
    const { width, height } = menuRef.current.getBoundingClientRect();
    setFrozenSize({ width, height });
  }, [open, searchable, frozenSize, placed]);

  // Not portalled, nothing places the menu (`useMenuPosition` focuses `data-autofocus`): the field takes the focus here.
  useLayoutEffect(() => {
    if (open && searchable && !portal) menuRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, [open, searchable, portal]);

  // The current row into view, inside the list only.
  useLayoutEffect(() => {
    if (!open || !searchable) return;
    const list = listRef.current;
    keepRowInView(list, list?.querySelector<HTMLElement>(`[data-row="${current}"]`));
  }, [open, searchable, current, frozenSize]);

  const pick = (o: DropdownOption<T>) => {
    if (o.disabled) return;
    onChange(o.value);
    close();
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // An input method composing a word owns Enter and the arrows.
    if (isImeComposing(e)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setCurrent((i) => stepRow(e.key, i, shown.length) ?? i);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = shown[current];
      if (o && !o.disabled) { onChange(o.value); closeToTrigger(); }
    }
  };

  const rows = shown.map((o, i) => (
    <Fragment key={o.value}>
      {o.group !== undefined && (o.groupKey ?? o.group) !== (shown[i - 1]?.groupKey ?? shown[i - 1]?.group) && (
        <div className={`context-menu-label ${i > 0 ? 'dropdown-group--next' : ''}`} aria-hidden>{highlightMatch(o.group, needle)}</div>
      )}
      <button
        type="button"
        onClick={() => pick(o)}
        disabled={o.disabled}
        title={o.title}
        {...(search ? { role: 'option', 'aria-selected': value === o.value, 'data-row': i, onMouseMove: () => setCurrent(i) } : {})}
        className={`w-full text-left flex items-center gap-2.5 px-3 py-2 text-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
          value === o.value
            ? 'list-toolbar-option-active'
            : 'list-toolbar-option-idle'
        }${search && i === current ? ' list-toolbar-option--current' : ''} ${o.className ?? ''}`}
      >
        {o.emoji && <span>{o.emoji}</span>}
        {o.icon}
        {/* One element: the marked letters would be flex items of their own, with a gap. */}
        {needle ? <span>{highlightMatch(o.label, needle)}</span> : o.label}
        {o.hint && <span className="ml-auto pl-4 text-subtle tabular-nums">{highlightMatch(o.hint, needle)}</span>}
      </button>
    </Fragment>
  ));

  const place = portal ? '' : `absolute top-full ${align === 'right' ? 'right-0' : 'left-0'} mt-1 z-50`;
  const maxHeight = tall ? 'max-h-96' : 'max-h-60';
  const placement = portal ? (portalPos ?? UNPLACED_MENU_STYLE) : undefined;
  const keepMenuKeys = (e: KeyboardEvent<HTMLDivElement>) => { if (MENU_FOCUS_KEYS.has(e.key)) e.stopPropagation(); };
  const menu = search ? (
    <div
      ref={menuRef}
      className={`list-toolbar-menu ${place} rounded-lg min-w-[130px] ${maxHeight} flex flex-col overflow-hidden`}
      style={{ ...placement, ...frozenSize }}
      onKeyDown={keepMenuKeys}
    >
      <div className="p-2 flex-shrink-0">
        <SearchField
          value={query}
          onValueChange={(next) => { setQuery(next); setCurrent(0); }}
          onKeyDown={onSearchKey}
          data-autofocus
          placeholder={search.placeholder}
          aria-label={search.placeholder}
        />
      </div>
      <div ref={listRef} role="listbox" className="relative flex-1 min-h-0 overflow-y-auto pb-1">
        {rows}
        {needle && shown.length === 0 && <p className="px-3 py-2 text-xs text-subtle">{search.empty}</p>}
      </div>
    </div>
  ) : (
    <div
      ref={menuRef}
      className={`list-toolbar-menu ${place} rounded-lg py-1 min-w-[130px] ${maxHeight} overflow-y-auto`}
      style={placement}
      onKeyDown={keepMenuKeys}
    >
      {rows}
    </div>
  );

  return (
    <div className={className ? `relative ${className}` : 'relative'} ref={wrapRef}>
      {trigger ? (
        trigger({ open, toggle, selectedLabel: selected })
      ) : (
        <button
          onClick={toggle}
          aria-haspopup="listbox"
          aria-expanded={open}
          className="list-toolbar-chip flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs transition-colors"
        >
          {label && <span className="list-toolbar-chip-label mr-0.5">{label}</span>}
          {selected}
          <ChevronDown size={12} className="list-toolbar-chip-label" />
        </button>
      )}
      {open && (portal ? createPortal(menu, document.body) : menu)}
    </div>
  );
}
