import { askInTab, focusArea, getActiveTabId, getFocusedArea, openTabs, selectTab } from '../store/tabStore';
import { flushVaultWorkspace } from '../store/vaultWorkspace';
import { confirmLeave, guardedAreas, holdsOpenEdit, leaveNeedsConfirm } from '../store/leaveGuardStore';
import { flushDrafts } from '../store/draftStore';
import { drainSerialized } from './serialize';

/**
 * Before anything that closes every open page at once — vault switch,
 * replacing from a backup, update, closing the window: asks in turn about
 * each running editing session with changes (`leaveGuardStore`), first the
 * page of the area worked in, then those of the other areas, then the
 * background tabs. The view switches there so that one can see what it is
 * about; once all are settled, one is back in the tab and area from the start.
 *
 * `false` as soon as someone chooses "Keep editing": then one is on exactly
 * that page, and the caller drops its plan.
 */
export async function resolveOpenEdits(): Promise<boolean> {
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

/** Is there an editing session anywhere that `resolveOpenEdits` would ask about? */
export function hasOpenEdits(): boolean {
  return guardedAreas().some(leaveNeedsConfirm) || openTabs().some((tab) => holdsOpenEdit(tab.view));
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
