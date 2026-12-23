import { askInTab, focusArea, getActiveTabId, getFocusedArea, openTabs, selectTab } from '../store/tabStore';
import { flushVaultWorkspace } from '../store/vaultWorkspace';
import {
  confirmLeave, guardOf, guardedAreas, holdsOpenEdit, leaveNeedsConfirm, useLeaveGuardStore, withoutLeaveGuard,
} from '../store/leaveGuardStore';
import { flushDrafts } from '../store/draftStore';
import { drainSerialized } from './serialize';
import { flushPendingAdds } from './pendingAdds';
import { hasDirtyDialog, keepOpenDialogs, resolveOpenDialogs } from './openDialogs';

/**
 * Before anything that closes every open page at once — a vault switch, the
 * manual lock, opening Settings or the vault picker, a re-encryption, a replace
 * or add-vault import, and through `settleBeforeExit` an update install and
 * closing the window (`saveOpenEdits` instead for the automatic lock): asks in turn about
 * each running editing session with changes (`leaveGuardStore`), first the
 * page of the area worked in, then those of the other areas, then the
 * background tabs. The view switches there so that one can see what it is
 * about; once all are settled, one is back in the tab and area from the start.
 *
 * `false` as soon as someone chooses "Keep editing": then one is on exactly
 * that page, and the caller drops its plan.
 *
 * An open dialog with changes (a task's, a picture's window) lies over the
 * pages and asks before them, in its own footer (`openDialogs`).
 *
 * First, before any question switches tabs and unmounts them: a name left in
 * an add field is added, as Enter would (`pendingAdds`) — also when the
 * answer is "Keep editing".
 */
export async function resolveOpenEdits(): Promise<boolean> {
  await flushPendingAdds();
  if (!(await resolveOpenDialogs())) return false;
  const origin = getActiveTabId();
  const originArea = getFocusedArea();
  if (!(await confirmLeave(originArea))) return false;
  // The other areas' open pages: each one worked in while it is asked about.
  for (const areaId of guardedAreas().filter((other) => other !== originArea)) {
    if (!leaveNeedsConfirm(areaId)) continue;
    focusArea(areaId);
    if (!(await confirmLeave(areaId))) return false;
  }

  // Checked afresh per tab (`askInTab`): "Done" on the open page also ends its tab.
  const pending = openTabs().filter((tab) => holdsOpenEdit(tab.view)).map((tab) => tab.id);
  for (const id of pending) {
    if (!(await askInTab(id))) return false;
  }

  if (origin) selectTab(origin);
  focusArea(originArea);
  return true;
}

/**
 * Saves every page being edited with changes, without asking — as "Save" in
 * `resolveOpenEdits` would, for the vault that locks itself after a while
 * without input (`autoLock`). A question already open is answered "Keep
 * editing", so the flow that asked drops its plan (a switch, an import), and
 * its page is saved below with the others. A dialog's
 * question is answered the same way, but its changes are not saved: they go
 * with the lock. An edit in a background tab is a
 * draft: locking writes it, unlocking brings it back in its tab. A save that
 * fails leaves its draft; the lock goes ahead. A name left in an add field
 * is added first (`pendingAdds`).
 */
export async function saveOpenEdits(): Promise<void> {
  await flushPendingAdds();
  useLeaveGuardStore.getState().question?.answer('stay');
  keepOpenDialogs();
  for (const areaId of guardedAreas()) {
    if (!leaveNeedsConfirm(areaId)) continue;
    const guard = guardOf(areaId);
    if (!guard) continue;
    try {
      await withoutLeaveGuard(guard.key, () => guard.save());
    } catch (e) {
      console.error('[openEdits] saving before the lock failed', e);
    }
  }
}

/** Is there an editing session or a dialog with changes anywhere that `resolveOpenEdits` would ask about? */
export function hasOpenEdits(): boolean {
  return hasDirtyDialog() || guardedAreas().some(leaveNeedsConfirm) || openTabs().some((tab) => holdsOpenEdit(tab.view));
}

/**
 * Before anything that ends the app without further questions — closing the
 * window, installing an update: settle the open editing sessions, then wait for
 * whatever is still being written (what "Save" and stepping through the tabs
 * triggered, and that a draft just discarded is also gone from the file), and
 * write the vault's tabs as they are.
 * `false`: keep editing.
 */
export async function settleBeforeExit(): Promise<boolean> {
  if (!(await resolveOpenEdits())) return false;
  await Promise.all([drainSerialized(), flushDrafts()]);
  flushVaultWorkspace();
  return true;
}
