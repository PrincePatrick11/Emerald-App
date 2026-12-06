import type { MouseEvent } from 'react';
import type { TFunction } from 'i18next';
import { SlidersHorizontal, Trash2 } from 'lucide-react';
import type { ContextMenuAction } from '../ui/ContextMenu';
import { openViewSettings } from '../../store/viewSettingsStore';
import { deleteViewWithUndo } from '../../store/viewActions';
import type { View } from '../../types';

/**
 * A view's context menu, where it stands as a view — its rail button, its
 * row in the left side area's view switch: its settings (name, icon, info
 * line, filter), then — for every view but "All entries" — `ordering` (the
 * rail's Move up/down) and Delete.
 */
export function viewMenuActions(t: TFunction, view: View, ordering: ContextMenuAction[] = []): ContextMenuAction[] {
  return [
    { label: t('views.settings'), icon: <SlidersHorizontal size={12} />, onClick: () => openViewSettings(view.id) },
    ...(view.builtin === 'all' ? [] : [
      ...ordering,
      { label: t('common.delete'), icon: <Trash2 size={12} />, onClick: () => void deleteViewWithUndo(view.id), danger: true, separator: true },
    ]),
  ];
}

/** Where a view's context menu opens, and whether its first entry takes the focus. */
export interface ViewMenuPlace {
  x: number;
  y: number;
  keyboard: boolean;
}

/**
 * The place for a `contextmenu` event on a view's button or row: at the
 * pointer, or — from the keyboard (the context-menu key, Shift+F10: button 0
 * without Ctrl, as in `TabItem`) — below the element, focused, so the
 * settings stay reachable without a mouse.
 */
export function viewMenuPlace(event: MouseEvent<HTMLElement>): ViewMenuPlace {
  event.preventDefault();
  if (event.button === 2 || event.ctrlKey) return { x: event.clientX, y: event.clientY, keyboard: false };
  const box = event.currentTarget.getBoundingClientRect();
  return { x: box.left, y: box.bottom, keyboard: true };
}
