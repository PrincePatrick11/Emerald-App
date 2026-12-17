import { Fragment, useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useOutsideClick } from '../../hooks/useOutsideClick';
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
}

/** Space below which the menu opens upwards instead of being clipped at the bottom — its height at most. */
const MENU_MAX_HEIGHT = 240;
const TALL_MENU_MAX_HEIGHT = 384;

export default function Dropdown<T extends string>({
  label, value, options, onChange, align = 'left', portal = false, trigger, tall = false, className,
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value)?.label ?? value;

  // menuRef as well: in portal mode the menu is not a descendant of the wrapper.
  // Escape in the capture phase: it closes the menu only, not a surrounding `Modal`.
  useOutsideClick(open, () => setOpen(false), { refs: [wrapRef, menuRef], escape: 'capture' });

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

  const toggle = () => setOpen((o) => !o);

  const menu = (
    <div
      ref={menuRef}
      className={`list-toolbar-menu ${portal ? '' : `absolute top-full ${align === 'right' ? 'right-0' : 'left-0'} mt-1 z-50`} rounded-lg py-1 min-w-[130px] ${tall ? 'max-h-96' : 'max-h-60'} overflow-y-auto`}
      style={portal ? (portalPos ?? UNPLACED_MENU_STYLE) : undefined}
    >
      {options.map((o, i) => (
        <Fragment key={o.value}>
          {o.group !== undefined && (o.groupKey ?? o.group) !== (options[i - 1]?.groupKey ?? options[i - 1]?.group) && (
            <div className={`context-menu-label ${i > 0 ? 'dropdown-group--next' : ''}`} aria-hidden>{o.group}</div>
          )}
          <button
            type="button"
            onClick={() => { onChange(o.value); setOpen(false); }}
            disabled={o.disabled}
            title={o.title}
            className={`w-full text-left flex items-center gap-2.5 px-3 py-2 text-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              value === o.value
                ? 'list-toolbar-option-active'
                : 'list-toolbar-option-idle'
            } ${o.className ?? ''}`}
          >
            {o.emoji && <span>{o.emoji}</span>}
            {o.icon}
            {o.label}
            {o.hint && <span className="ml-auto pl-4 text-subtle tabular-nums">{o.hint}</span>}
          </button>
        </Fragment>
      ))}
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
