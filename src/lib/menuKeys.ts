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
