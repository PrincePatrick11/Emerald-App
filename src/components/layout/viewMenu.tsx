import type { MouseEvent } from 'react';
import type { TFunction } from 'i18next';
import { Copy, Eye, Pencil, Trash2 } from '../../lib/emeraldIconSet';
import type { ContextMenuAction } from '../ui/ContextMenu';
import { deleteViewWithUndo, duplicateViewAndOpen } from '../../store/viewActions';
import { setActiveView } from '../../store/tabStore';
import type { View } from '../../types';

/** Delete for a view — greyed out on the start view, with the reason below it. */
export function deleteViewAction(t: TFunction, view: View): ContextMenuAction {
  return {
    label: t('common.delete'),
    icon: <Trash2 size={12} />,
    onClick: () => void deleteViewWithUndo(view.id),
    danger: true,
    separator: true,
    disabled: view.is_start,
    note: view.is_start ? t('views.startNoDelete') : undefined,
  };
}

/** Duplicate for a view: a copy right after it, its page opened. */
export function duplicateViewAction(t: TFunction, view: View): ContextMenuAction {
  return { label: t('contextMenu.duplicate'), icon: <Copy size={12} />, onClick: () => void duplicateViewAndOpen(view.id) };
}

/**
 * A view's context menu, where it stands as a view — its rail button, its
 * row in the left side area's view switch: Edit (its page in the
 * collection), `ordering` (the rail's Move up/down), Duplicate and Delete.
 */
export function viewMenuActions(t: TFunction, view: View, ordering: ContextMenuAction[] = []): ContextMenuAction[] {
  return [
    { label: t('views.edit'), icon: <Pencil size={12} />, onClick: () => setActiveView({ type: 'views', id: view.id }) },
    ...ordering,
    { ...duplicateViewAction(t, view), separator: true },
    deleteViewAction(t, view),
  ];
}

/** The ⋯ menu on a view's page and its row in the collection: open it, duplicate, delete. */
export function viewPageActions(t: TFunction, view: View): ContextMenuAction[] {
  return [
    { label: t('views.open'), icon: <Eye size={12} />, onClick: () => setActiveView({ type: 'view', id: view.id }) },
    { ...duplicateViewAction(t, view), separator: true },
    deleteViewAction(t, view),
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
 * menu stays reachable without a mouse.
 */
export function viewMenuPlace(event: MouseEvent<HTMLElement>): ViewMenuPlace {
  event.preventDefault();
  if (event.button === 2 || event.ctrlKey) return { x: event.clientX, y: event.clientY, keyboard: false };
  const box = event.currentTarget.getBoundingClientRect();
  return { x: box.left, y: box.bottom, keyboard: true };
}
