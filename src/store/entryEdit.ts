import type { ViewId } from '../lib/modules';
import { isInEdit, useTabStore } from './tabStore';
import { guardKey, registerEditProbe } from './leaveGuardStore';
import { forgetTemplateTasks } from './templateTasks';
import type { Entry } from '../types';

/**
 * The baselines of the running edits, per view and entry — how
 * the entry looked when "Edit" was pressed. Outside the
 * component, because an edit outlives its view: anyone who looks at
 * another tab in the middle comes back into the same edit, and Cancel
 * then goes back to its beginning, not just to the tab switch.
 *
 * A baseline lives as long as any tab shows the entry in edit mode.
 * "Done", Cancel, delete, closing the tab and a page change
 * in the same tab end the edit — the reconciliation below reads that off the
 * `uiStore`, no view has to report it. In memory only: a restart
 * begins with what is saved. A change of category in the properties panel
 * is part of the edit like any other: Cancel brings it back.
 */
interface EditBaseline {
  scope: ViewId;
  id: string;
  patch: BaselineFields;
  /** "Last modified" on entering — Cancel restores it along with the rest. */
  stamp: string | undefined;
  /** The saved state, in the shape of `patch` — `null` if the entry no longer exists. */
  stored: () => unknown;
}

/** What a baseline holds: an excerpt of the entry. */
export type BaselineFields = Partial<Pick<Entry, 'title' | 'content' | 'tags' | 'category_id' | 'icon' | 'created_at'>>;

export const baselines = new Map<string, EditBaseline>();

export const baselineKey = guardKey;

/**
 * Does an edit carry changes? The one rule for the guard of the
 * open page and the probe in the background: a deleted entry
 * (`stored === null`) has nothing left to preserve; a new, never confirmed one
 * or one with a pending autosave always does; otherwise
 * what counts is whether the saved state differs from the baseline.
 */
export function editIsDirty(stored: unknown, baseline: EditBaseline | undefined, isNew: boolean, pending = false): boolean {
  if (stored === null) return false;
  if (isNew || pending) return true;
  return baseline !== undefined && JSON.stringify(stored) !== JSON.stringify(baseline.patch);
}

/** The baseline of the edit of `id` — an entry's, or a task's (`tasks`). */
export function baselineOf(id: string, scope: ViewId = 'entry'): EditBaseline | undefined {
  return baselines.get(baselineKey(scope, id));
}

/**
 * Categories were merged or permanently deleted: whatever the baselines
 * still point at them moves along (`null` = no category). Cancel would
 * otherwise write back a category that no longer exists, and fail on the
 * foreign key.
 */
export function reassignBaselineCategories(ids: ReadonlySet<string>, to: string | null): void {
  for (const baseline of baselines.values()) {
    const category = baseline.patch.category_id;
    if (category && ids.has(category)) baseline.patch = { ...baseline.patch, category_id: to };
  }
}

/**
 * The blocks of these entries were rewritten outside the edit (a category
 * merge): their baselines' content follows through `rewrite`, or Cancel would
 * write the old blocks back and the edit would count as changed.
 */
export function rewriteBaselineContent(entryIds: ReadonlySet<string>, rewrite: (content: string) => string): void {
  for (const baseline of baselines.values()) {
    const content = baseline.patch.content;
    if (content && entryIds.has(baseline.id)) baseline.patch = { ...baseline.patch, content: rewrite(content) };
  }
}

/**
 * The entries whose edit Cancel is discarding right now — after a
 * deletion also beyond that, until their next edit
 * begins: the views are only being torn down then. Whatever a view would
 * still save now — the debounce, the save on navigating away or on
 * teardown — would write the discarded input over the restored
 * entry. Per entry and not per view: every tab that shows it is affected.
 */
const discarding = new Set<string>();

export const isDiscarding = (id: string): boolean => discarding.has(id);

/** Cancel begins. `endDiscard` lifts it — at the latest the next edit of the entry. */
export function beginDiscard(id: string): void {
  discarding.add(id);
}

export function endDiscard(id: string): void {
  discarding.delete(id);
}

/**
 * A change that only writes after some work of its own — an image icon is
 * shrunk first, an inserted template writes title, tags and tasks after its
 * blocks. Cancel (after `beginDiscard`), "Done" and deleting wait for it.
 * Dropping a late write is the caller's job: its write checks `isDiscarding`
 * first, or it would land after Cancel's restore.
 */
const pending = new Map<string, Promise<unknown>>();

export function trackEntryWrite(id: string, write: Promise<unknown>): void {
  const tracked = Promise.allSettled([pending.get(id), write]).finally(() => {
    if (pending.get(id) === tracked) pending.delete(id);
  });
  pending.set(id, tracked);
}

export async function pendingEntryWrites(id: string): Promise<void> {
  await pending.get(id);
}

useTabStore.subscribe((s) => {
  for (const [key, { scope, id }] of baselines) {
    if (isInEdit(s, scope, id)) continue;
    baselines.delete(key);
    forgetTemplateTasks(id);
  }
});

// For background tabs: does the edit there carry changes? On switching
// away the editor has saved, so the saved state says it all.
registerEditProbe((view) => {
  if (view.mode !== 'edit' || !view.id) return false;
  const baseline = baselines.get(baselineKey(view.type, view.id));
  return !!baseline && editIsDirty(baseline.stored(), baseline, !!view.isNew);
});
