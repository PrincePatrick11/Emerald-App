import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PenLine, X } from 'lucide-react';
import { useOutsideClick } from '../../../hooks/useOutsideClick';
import { OP_PROP_SELECT_CLASSES } from '../../../lib/styleClasses';
import { isImageIcon } from '../../../lib/helpers';
import { iconSrc } from '../../../lib/icons';
import { defaultLinkIcon } from '../../../lib/entryIcon';
import { isValidLinkTarget } from '../../../lib/links';
import { linkItemKey, resolveLink, type SuggestionItem } from '../../../lib/linkItems';
import type { LineChip } from '../../ui/ChipLine';
import type { TFunction } from 'i18next';
import { useLinkTarget } from '../../../hooks/useLinkItems';
import { useUIStore } from '../../../store/uiStore';
import { viewOfLinkTarget } from '../../../store/entryViews';

/** The icon of a link target in chips and hit rows: image, emoji, or the entry/task default. */
export function LinkItemIcon({ item }: { item: SuggestionItem }) {
  const icon = item.displayIcon || item.icon || defaultLinkIcon(item.targetKind);
  return isImageIcon(icon)
    ? <img src={iconSrc(icon)} alt="" className="w-4 h-4 object-cover rounded-md flex-shrink-0" />
    : <span className="flex-shrink-0">{icon}</span>;
}

interface Props<T> {
  /** Hits for the current input; filtering stays with the caller, who
   *  knows its own stock. */
  results: T[];
  resultKey: (item: T) => string;
  renderResult: (item: T) => ReactNode;
  onSelect: (item: T) => void;
  query: string;
  onQueryChange: (query: string) => void;
  placeholder: string;
  /**
   * The inset field of the edit sidebar (`.sidebar-add-field`):
   * icon before the input, both in one frame. Without it the search row
   * has the field look of the panels.
   */
  fieldIcon?: ReactNode;
}

/** Height of the menu (`max-h-40`); from here on it opens upwards. */
const MENU_MAX_HEIGHT = 160;

/**
 * The chip of a link. `onClick` makes the label clickable (the
 * links field jumps to the spot in the text with it), `onRemove` attaches the "×".
 * Without either it is a pure display. `gone` marks a link whose target
 * is in the trash or deleted for good: struck through, with the hint as tooltip.
 */
export function LinkedEntryChip({
  icon, label, labelMaxWidth = 'max-w-[110px]', onClick, onRemove, removeTitle, gone = false, fromText,
}: {
  icon: ReactNode;
  label: string;
  labelMaxWidth?: string;
  onClick?: () => void;
  onRemove?: () => void;
  removeTitle?: string;
  gone?: boolean;
  /** A link that stands in a text (a task's description): dashed, with a pen mark instead of the "×"; the value is the mark's tooltip. */
  fromText?: string;
}) {
  const { t } = useTranslation();
  const body = (
    <>
      {icon}
      <span
        className={`truncate ${labelMaxWidth}${gone ? ' link-gone-label' : ''}`}
        title={gone ? t('properties.linkGoneHint') : undefined}
      >
        {label}
      </span>
    </>
  );
  return (
    <span className={`linked-entry-chip${fromText ? ' linked-entry-chip--from-text' : ''} flex items-center gap-1 px-2 py-0.5 rounded-md text-xs bg-well-strong border border-edge text-soft transition-colors`}>
      {onClick ? (
        <button
          onClick={onClick}
          className="flex items-center gap-1 min-w-0 hover:text-primary transition-colors"
          title={label}
        >
          {body}
        </button>
      ) : body}
      {onRemove && (
        <button
          onClick={onRemove}
          className="text-subtle hover:text-muted ml-0.5 flex-shrink-0"
          title={removeTitle}
          aria-label={removeTitle}
        >
          <X size={12} />
        </button>
      )}
      {fromText && (
        <span className="text-subtle ml-0.5 flex-shrink-0" title={fromText} aria-label={fromText}>
          <PenLine size={12} />
        </span>
      )}
    </span>
  );
}

/**
 * The shared shell of the link fields: search row and results menu
 * (with `fieldIcon` in the sidebar's inset look, `.sidebar-add-field`). This scaffold used to appear three times, almost verbatim, in
 * `LinkedEntriesField` and two ID fields that have since been removed.
 *
 * The menu hangs on `body` via a portal and is `fixed`, like `Dropdown` with
 * `portal` and `ContextMenu`: the fields sit in the `overflow-y-auto` of the
 * right sidebar, and an absolutely positioned menu would be clipped there at the
 * bottom edge.
 *
 * What does NOT belong here: the chips themselves and what a hit means. The
 * three fields have different contracts: two edit an ID array,
 * one reads the links from the entry's content.
 */
export default function LinkedEntryPicker<T>({
  results, resultKey, renderResult, onSelect,
  query, onQueryChange, placeholder, fieldIcon,
}: Props<T>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<CSSProperties | null>(null);

  // menuRef as well: in the portal the menu is not a descendant of the wrapper.
  // Escape in the capture phase: it closes the menu only, not a surrounding `Modal` (the task dialog).
  useOutsideClick(open, () => setOpen(false), { refs: [wrapRef, menuRef], escape: 'capture' });

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (!wrapRef.current) return;
      const r = wrapRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - r.bottom;
      const openUp = spaceBelow < MENU_MAX_HEIGHT && r.top > spaceBelow;
      setMenuPos({
        position: 'fixed',
        zIndex: 9999,
        width: r.width,
        left: r.left,
        ...(openUp ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      });
    };
    place();
    // `capture: true` so that scrolling of the right sidebar counts too;
    // a fixed-position menu otherwise does not move along with its anchor.
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, query, results.length]);

  // The row Enter picks, as `useListKeys` does for the `[[` list: the arrows
  // move it (wrapping at the ends). Reset on the query, not on `results`: the hits
  // are rebuilt on every store change, and an autosave would otherwise throw
  // the highlight back to the top (the same reasoning as in `SearchModal`).
  const [activeIndex, setActiveIndex] = useState(0);
  useEffect(() => setActiveIndex(0), [query]);
  const current = Math.min(activeIndex, Math.max(results.length - 1, 0));
  // Keep the row in view within the menu only; `scrollIntoView` would also
  // move the sidebar and the page behind it.
  useEffect(() => {
    const menu = menuRef.current;
    const row = menu?.children[current] as HTMLElement | undefined;
    if (!menu || !row) return;
    if (row.offsetTop < menu.scrollTop) menu.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > menu.scrollTop + menu.clientHeight) {
      menu.scrollTop = row.offsetTop + row.offsetHeight - menu.clientHeight;
    }
  }, [current]);

  // Closing AND clearing belong together; previously each field did this itself.
  const select = (item: T) => {
    onSelect(item);
    onQueryChange('');
    setOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter while an IME is composing confirms the composition, not a hit.
    // WebKit reports that Enter with `isComposing` false but key code 229.
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    if (results.length === 0) return;
    const count = results.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      setActiveIndex(e.key === 'ArrowDown' ? (current + 1) % count : (current + count - 1) % count);
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      const item = results[current];
      if (item) select(item);
    }
  };

  return (
    <div>
      <div ref={wrapRef} className={fieldIcon ? 'sidebar-add-field relative' : 'relative'}>
        {fieldIcon}
        <input
          value={query}
          onChange={(e) => { onQueryChange(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={placeholder}
          className={fieldIcon ? 'selectable' : OP_PROP_SELECT_CLASSES}
        />
        {open && createPortal(
          <div
            ref={menuRef}
            className="linked-entry-menu border border-edge rounded-lg shadow-menu py-1 max-h-40 overflow-y-auto"
            style={menuPos ?? { position: 'fixed', visibility: 'hidden' }}
          >
            {results.length === 0 ? (
              <p className="text-xs text-subtle px-3 py-2">{t('search.noResultsShort')}</p>
            ) : results.map((item, index) => (
              <button
                key={resultKey(item)}
                // Only defuse mousedown (the blur would close the menu before the
                // click); the action fires on click so the row
                // stays reachable by keyboard too.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(item)}
                onMouseMove={() => setActiveIndex(index)}
                // The highlight is the current row alone, not `:hover` too: the
                // mouse moves the current row, so the two never disagree.
                className={`linked-entry-menu-item${index === current ? ' linked-entry-menu-item--current' : ''} w-full text-left flex items-center gap-2 px-3 py-1.5 text-xs text-muted`}
              >
                {renderResult(item)}
              </button>
            ))}
          </div>,
          document.body,
        )}
      </div>
    </div>
  );
}

/** A linked entry, with current title and icon as long as it exists; a click opens it. Blocks' link fields, a task's row and the task dialog. */
export function LinkTarget({ target, onRemove, openable = !onRemove, onOpen, fromText }: {
  target: { id: string; targetKind: string; label: string };
  onRemove?: () => void;
  /** Whether a click opens the target. By default only a chip without "×" does
   *  (a link field being edited); a task's links offer both (#133). */
  openable?: boolean;
  /** Runs after the target was opened — the task dialog closes. */
  onOpen?: () => void;
  /** See `LinkedEntryChip`. */
  fromText?: string;
}) {
  const { t } = useTranslation();
  const setActiveView = useUIStore((s) => s.setActiveView);
  // In the trash or deleted for good: the stored title, struck through, no jump.
  const { item, gone } = useLinkTarget(target);
  const open = () => {
    if (!isValidLinkTarget(target)) return;
    setActiveView(viewOfLinkTarget(target.targetKind, target.id));
    onOpen?.();
  };
  return (
    <span className="inline-flex">
      <LinkedEntryChip
        icon={<LinkItemIcon item={item} />}
        label={item.label}
        labelMaxWidth="max-w-[240px]"
        onClick={openable && !gone ? open : undefined}
        onRemove={onRemove}
        removeTitle={t('properties.removeLink')}
        gone={gone}
        fromText={fromText}
      />
    </span>
  );
}

/**
 * A link chip in a `ChipLine` (a task row's links): `LinkTarget`, named in the
 * "+N" tooltip by its current title. It is never shortened, so it belongs in a
 * `plusOnly` line. `byKey` is `linkItemsByKey(useLinkItems())`, read once by the caller.
 */
export function linkLineChip(
  target: { id: string; targetKind: string; label: string },
  byKey: ReadonlyMap<string, SuggestionItem>,
  t: TFunction,
): LineChip {
  return {
    key: linkItemKey(target),
    name: resolveLink(byKey, target, t).item.label,
    render: () => <LinkTarget target={target} />,
  };
}
