import i18n from '../i18n';
import { generateId } from '../lib/helpers';
import { viewLabel } from '../lib/views';
import { useViewStore, viewById } from './viewStore';
import { beginViewEdit } from './viewEdit';
import { reportSaveError } from './saveNoticeStore';
import { useUndoStore } from './undoStore';
import { confirmLeave } from './leaveGuardStore';
import { useUIStore } from './uiStore';
import { areasShowing, getFocusedArea, setAreaView } from './tabStore';
import { START_VIEW } from '../lib/tabs';
import type { ActiveView } from '../types';

/** Text a view's page holds back while typing, by view id — written before the view is copied or deleted. */
const pendingEdits = new Map<string, Set<PendingText>>();

interface PendingText {
  /** Writes it. */
  flush: () => unknown;
  /** Drops it: the field shows the saved text again. */
  discard: () => void;
}

/** A page's way to hand over its unsaved text; the returned function takes it back. */
export function holdViewEdit(id: string, text: PendingText): () => void {
  const held = pendingEdits.get(id) ?? new Set();
  held.add(text);
  pendingEdits.set(id, held);
  return () => {
    held.delete(text);
    if (held.size === 0 && pendingEdits.get(id) === held) pendingEdits.delete(id);
  };
}

/** Writes what is still being typed on view `id`'s page, so a copy or an undo carries it. */
function flushViewEdits(id: string): void {
  for (const text of pendingEdits.get(id) ?? []) text.flush();
}

/** Drops what is still being typed on view `id`'s pages, before Cancel puts the view back: written later, it would undo that. */
export function discardViewEdits(id: string): void {
  for (const text of pendingEdits.get(id) ?? []) text.discard();
}

/** Does the page show view `id` — its list, or its own page in the collection? An entry opened from it stays open. */
function showsView(view: ActiveView, id: string): 'list' | 'page' | null {
  if (view.type === 'view' && view.id === id) return 'list';
  if (view.type === 'views' && view.id === id) return 'page';
  return null;
}

/**
 * A view into the trash, with Undo — from its page and its menus. A page
 * showing its list goes to the start view, one showing its own page back to
 * the collection. The start view itself cannot go: another has to become
 * start first.
 */
export async function deleteViewWithUndo(id: string): Promise<void> {
  flushViewEdits(id);
  const store = useViewStore.getState();
  const savedView = store.savedViews.find((d) => d.id === id);
  if (!savedView || savedView.is_start) return;
  // The write failed or the database refused it (its start view): it stays, nothing to undo.
  if (!(await store.deleteView(id))) return;
  useUndoStore.getState().push({
    id: generateId(),
    description: i18n.t('undo.viewDeleted'),
    undo: () => useViewStore.getState().restoreView(id, { keepPlace: true }),
  });
  leaveView(id);
}

/** The areas showing view `id`, which is gone: from its list to the start view, from its page to the collection. */
function leaveView(id: string): void {
  for (const areaId of areasShowing((view) => showsView(view, id) === 'list')) setAreaView(areaId, START_VIEW);
  for (const areaId of areasShowing((view) => showsView(view, id) === 'page')) setAreaView(areaId, { type: 'views' });
}

/**
 * Cancel on a view just made (`ViewBaseline.isNew`): it goes for good, without
 * a notice, as a new template does. Call it after `cancelViewEdit`, which
 * hands the start view back; one that stays the start view all the same stays.
 * A view that could not be deleted keeps its page, for another try.
 */
export async function discardNewView(id: string): Promise<void> {
  const store = useViewStore.getState();
  if (await store.deleteView(id)) {
    // Failing, it is in the trash.
    await store.permanentlyDeleteView(id).catch((e: unknown) => reportSaveError(e, '[viewActions] deleting for good'));
  } else if (viewById(useViewStore.getState().savedViews, id)?.is_start === false) {
    beginViewEdit(id, true);
    return;
  }
  leaveView(id);
}

/** Opens a view's own page in the collection, in `areaId`. */
function openViewPage(id: string, areaId: string): void {
  setAreaView(areaId, { type: 'views', id }, { focus: true });
}

/**
 * A new view: created and its page opened in `areaId` or else the focused
 * area, where it gets its name, filter and look. The question about an open
 * edit comes first, as in `createItem`.
 */
export async function createViewAndOpen(options: { areaId?: string } = {}): Promise<void> {
  const areaId = options.areaId ?? getFocusedArea();
  if (useUIStore.getState().editLocked || !(await confirmLeave(areaId))) return;
  const savedView = await useViewStore.getState().createView(i18n.t('views.defaultName'));
  if (!savedView) return;
  openViewPage(savedView.id, areaId);
  // Only now: a baseline lives as long as its page is shown.
  beginViewEdit(savedView.id, true);
}

/**
 * A copy of a view right after it, named like a copied template, its page
 * opened in `areaId` or else the focused area. The question about an open
 * edit comes first, so "Keep editing" leaves no copy behind.
 */
export async function duplicateViewAndOpen(id: string, options: { areaId?: string } = {}): Promise<void> {
  const areaId = options.areaId ?? getFocusedArea();
  if (useUIStore.getState().editLocked || !(await confirmLeave(areaId))) return;
  flushViewEdits(id);
  const store = useViewStore.getState();
  const source = store.savedViews.find((d) => d.id === id);
  if (!source) return;
  const copy = await store.duplicateView(id, viewLabel(i18n.t, source) + i18n.t('common.copySuffix'));
  if (copy) openViewPage(copy.id, areaId);
}
