import type { KeyboardEvent } from 'react';

/**
 * The arrow keys in a menu panel, shared by `ContextMenu` and the title bar's
 * `MenuDropdown`: Up/Down move between `items` (the panel's enabled entries),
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
