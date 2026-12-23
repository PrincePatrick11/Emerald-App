import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import RailButton from '../ui/RailButton';
import { OWN_ICON_CLASSES } from '../ui/ViewGlyph';
import { useOutsideClick } from '../../hooks/useOutsideClick';
import { claimMenuOpenKey, moveMenuFocus } from '../../lib/menuKeys';
import { UNPLACED_MENU_STYLE, useMenuPosition } from '../../lib/menuPlacement';
import { FaviconGlyph } from '../sidebar/fields/Favicon';
import { RAIL_ITEMS, railGroupDefault, type RailGroupSlot, type RailItemId } from '../../lib/railLayout';

/** Space between the rail and the menu beside it. */
const RAIL_MENU_GAP = 6;
/** Least distance from the window's top and bottom. */
const EDGE = 8;

/** What a button has to tell: a found update (accent), a failed backup (danger). */
export interface RailNotice {
  tone: 'accent' | 'danger';
  title: string;
}

/** A notice's dot: in the corner of a rail button, or at the end of a menu entry (`inline`). */
export function RailDot({ tone, inline }: { tone: RailNotice['tone']; inline?: boolean }) {
  return (
    <span
      aria-hidden
      className={`${inline ? 'flex-shrink-0' : 'absolute top-1.5 right-1.5'} w-1.5 h-1.5 rounded-full`}
      style={{ backgroundColor: tone === 'accent' ? 'var(--accent)' : 'var(--danger-text)' }}
    />
  );
}

/** A group's symbol: its own, drawn like a view's (`ViewGlyph`), or the default one. */
export function RailGroupGlyph({ slot, size }: { slot: Pick<RailGroupSlot, 'group' | 'icon'>; size: 14 | 16 | 18 }) {
  if (!slot.icon) {
    const Default = railGroupDefault(slot.group).icon;
    return <Default size={size} className="flex-shrink-0" />;
  }
  return <FaviconGlyph value={slot.icon} className={OWN_ICON_CLASSES[size]} />;
}

/**
 * A group of the rail: one button with a small triangle that opens a menu of
 * its members beside it, its bottom flush with the button (its top where
 * there is no room above). The button is highlighted while one of its
 * members is open, and that member is marked in the menu. The menu closes on
 * Escape, a click beside it and a choice; ↑/↓ move through it.
 */
export default function RailGroup({ slot, current, noticeOf, onOpen }: {
  /** The group with the members it shows, in order. */
  slot: RailGroupSlot;
  /** The member whose page is open, if one is. */
  current: RailItemId | null;
  /** What a member has to tell: its dot shows on the button and at its entry. */
  noticeOf: (id: RailItemId) => RailNotice | null;
  onOpen: (id: RailItemId) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<false | 'pointer' | 'keyboard'>(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { group, items } = slot;
  const label = slot.name ?? t(railGroupDefault(group).labelKey);

  // The entry the keyboard starts at.
  const focused = current ?? items[0];

  // The focus goes back to the button if it was in the menu.
  const close = () => {
    const hadFocus = menuRef.current?.contains(document.activeElement) ?? false;
    setOpen(false);
    if (hadFocus) buttonRef.current?.focus();
  };
  // Escape in the capture phase: only the menu closes, nothing under it.
  useOutsideClick(Boolean(open), close, { refs: [buttonRef, menuRef], escape: 'capture' });

  // Beside the rail, its bottom flush with the button.
  const style = useMenuPosition(Boolean(open), buttonRef, menuRef, (button, menu) => {
    const rail = buttonRef.current?.closest('.left-sidebar-rail')?.getBoundingClientRect();
    const height = menu?.offsetHeight ?? 0;
    const flushBottom = button.bottom - height;
    const top = flushBottom >= EDGE
      ? flushBottom
      : Math.max(EDGE, Math.min(button.top, window.innerHeight - height - EDGE));
    return { left: (rail?.right ?? button.right) + RAIL_MENU_GAP, top };
  }, { follow: { close } });

  // The rail scrolling under it would leave the menu standing apart.
  useEffect(() => {
    if (!open) return;
    const onScroll = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('.left-sidebar-rail')) setOpen(false);
    };
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [open]);

  const notice = items.map(noticeOf).find((n) => n !== null);

  return (
    <>
      <RailButton
        ref={buttonRef}
        active={current !== null}
        className="rail-group-button relative"
        data-rail-group={group}
        aria-haspopup="menu"
        aria-expanded={Boolean(open)}
        title={notice ? `${label} · ${notice.title}` : label}
        // `detail` 0: Enter or Space — the menu then takes the focus.
        onClick={(e) => {
          // WKWebView does not focus a clicked button; ↓ into the open menu needs it.
          e.currentTarget.focus();
          setOpen((o) => (o ? false : e.detail === 0 ? 'keyboard' : 'pointer'));
        }}
        onKeyDown={(e) => {
          if (!claimMenuOpenKey(e)) return;
          // Opened by a click, the menu is there but the focus is still here.
          if (open) menuRef.current?.querySelector<HTMLElement>(`[data-rail-item="${focused}"]`)?.focus();
          else setOpen('keyboard');
        }}
      >
        <RailGroupGlyph slot={slot} size={18} />
        {notice && <RailDot tone={notice.tone} />}
      </RailButton>
      {open && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          className="rail-group-menu menu-surface fixed z-[9999] py-1"
          style={style ?? UNPLACED_MENU_STYLE}
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              close();
              return;
            }
            moveMenuFocus(e, [...e.currentTarget.querySelectorAll<HTMLElement>('.menu-item')]);
          }}
        >
          <div className="context-menu-label font-semibold" aria-hidden>{label}</div>
          {items.map((id) => {
            const item = RAIL_ITEMS[id];
            const told = noticeOf(id);
            return (
              <button
                key={id}
                type="button"
                role="menuitem"
                data-rail-item={id}
                data-autofocus={open === 'keyboard' && id === focused ? '' : undefined}
                title={told?.title}
                aria-current={id === current ? 'page' : undefined}
                className="menu-item"
                onClick={() => {
                  close();
                  onOpen(id);
                }}
              >
                <item.icon size={16} className="flex-shrink-0" />
                <span className="flex-1 text-left">{t(item.labelKey)}</span>
                {told && <RailDot tone={told.tone} inline />}
              </button>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}
