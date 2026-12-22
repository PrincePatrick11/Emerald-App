import type { KeyboardEvent } from 'react';

/**
 * The keys inside a menu — the one place for them; where a menu appears is
 * `menuPlacement.ts`. Two kinds: a menu of buttons the focus moves through
 * (`moveMenuFocus`), and a list under a search field whose current row is an
 * index while the focus stays in the field (`stepRow`, `keepRowInView`).
 */

/**
 * The arrow keys in a menu panel, shared by `ContextMenu`, the title bar's
 * `MenuDropdown`, the view head's `HeaderMenuButton` and `RailGroup`: Up/Down move
 * between `items` (the panel's enabled entries),
 * wrapping round, Home/End jump to either end. Enter needs nothing — the
 * entries are buttons —, and each menu closes on Escape itself. Other keys
 * pass through untouched.
 */
export function moveMenuFocus(event: KeyboardEvent<HTMLElement>, items: readonly HTMLElement[]): void {
  if (!items.length) return;
  const current = items.indexOf(document.activeElement as HTMLElement);
  let next: number;
  if (event.key === 'ArrowDown') next = (current + 1) % items.length;
  else if (event.key === 'ArrowUp') next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = items.length - 1;
  else return;
  event.preventDefault();
  event.stopPropagation();
  items[next].focus();
}

/**
 * On a menu's button: ↓ opens the menu with the focus on its first entry
 * (the title bar's menus, a view head's, a rail group's). Not a mere check: it consumes the
 * key (`preventDefault`) and returns true when the button should open.
 */
export function claimMenuOpenKey(event: KeyboardEvent<HTMLElement>): boolean {
  if (event.key !== 'ArrowDown') return false;
  event.preventDefault();
  return true;
}

/**
 * Where an arrow key moves from item `at` of `count`, laid out in rows of
 * `columns` (a menu's swatch rows): ←/→ along its row, wrapping inside it;
 * ↑/↓ to the same column in the row above or below (the last item of a
 * shorter last row). `null` for any other key, and for ↑/↓ with no row in
 * that direction — the menu then moves on to its entries.
 */
export function gridStep(at: number, key: string, count: number, columns: number): number | null {
  const from = Math.max(0, at);
  const rowStart = from - (from % columns);
  const rowEnd = Math.min(count, rowStart + columns);
  if (key === 'ArrowLeft') return from === rowStart ? rowEnd - 1 : from - 1;
  if (key === 'ArrowRight') return from === rowEnd - 1 ? rowStart : from + 1;
  if (key === 'ArrowUp') return rowStart === 0 ? null : from - columns;
  if (key === 'ArrowDown') return rowEnd >= count ? null : Math.min(count - 1, from + columns);
  return null;
}

/**
 * Where ↑/↓ move the current row of a list of `count` rows whose focus stays
 * in a search field (`FontPicker`, `LinkedEntryPicker`, the text editor's
 * `[[` and `/` lists, global search): one on, wrapping round at either end. `null` for any
 * other key and for an empty list. Enter — picking the current row — is the
 * list's own, as is opening and closing it.
 */
export function stepRow(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'ArrowDown') return (current + 1) % count;
  if (key === 'ArrowUp') return (current - 1 + count) % count;
  return null;
}

/**
 * Scrolls `list` just far enough that `row` is in view — inside the list
 * only: `scrollIntoView` would scroll the page behind the menu too.
 */
export function keepRowInView(list: HTMLElement | null, row: HTMLElement | null | undefined): void {
  if (!list || !row) return;
  if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
  else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }
}
