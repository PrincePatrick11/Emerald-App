import { useEffect } from 'react';
import { hasOpenModal, isCoveredByModal } from '../components/ui/Modal';
import { createEntryIn } from '../lib/createItem';
import { startEditIn } from '../lib/editStart';
import { openFindIn } from '../lib/entryFind';
import { dispatchMenuAction } from '../lib/menuActions';
import { isMacOS } from '../lib/platform';
import {
  activeShortcuts, chordOfEvent, chordsOfEvent, isTypingTarget, mayTypeCharacter, railViewIndex, type ShortcutId,
} from '../lib/shortcuts';
import { entrySections } from '../lib/views';
import { useDeviceStore } from '../store/deviceStore';
import { useLeaveGuardStore } from '../store/leaveGuardStore';
import {
  closeTab, getAreaView, getFocusedArea, navigateBack, navigateForward, newTabView, openTab, selectArea,
  selectTab, setActiveView, useTabStore,
} from '../store/tabStore';
import { useUIStore } from '../store/uiStore';
import { hasActiveVault, useVaultStore } from '../store/vaultStore';
import { openSettings, useVaultPickerStore } from '../store/vaultPickerStore';
import { viewOrStart, useViewStore } from '../store/viewStore';

/** Back and forward stay with a text field: Alt+← and ⌘[ move or format there. */
const NOT_IN_TEXT: ReadonlySet<ShortcutId> = new Set(['back', 'forward']);

/** Tab `step` places from the active one in the area one works in, round. */
function stepTab(step: -1 | 1): void {
  const { order, activeTabId } = selectArea(useTabStore.getState(), getFocusedArea());
  if (order.length < 2 || !activeTabId) return;
  const at = order.indexOf(activeTabId);
  selectTab(order[(at + step + order.length) % order.length]);
}

/** A view's list with entries: its "New entry"; anywhere else — a view of collections only too — the "Create new" window. */
function newEntry(areaId: string): void {
  const view = getAreaView(areaId);
  const savedView = view.type === 'view' ? viewOrStart(useViewStore.getState().savedViews, view.id) : undefined;
  if (!savedView || entrySections(savedView).length === 0) {
    useUIStore.getState().setCreateOpen(true);
    return;
  }
  createEntryIn(savedView.id, { areaId }).catch((e: unknown) => console.error('[shortcuts] creating failed:', e));
}

/**
 * Done or Cancel of the page edited in area `areaId`: an entry's buttons
 * (`editActions`), else the page's own guard — a template, a building block,
 * a language. A field still being typed in commits first (a time field saves
 * on blur), so the save sees what was typed.
 */
function endEdit(areaId: string, how: 'save' | 'cancel'): void {
  const ui = useUIStore.getState();
  const entry = getAreaView(areaId).mode === 'edit' ? ui.editActions[areaId] : undefined;
  const guard = useLeaveGuardStore.getState().guards[areaId];
  if ((!entry && !guard) || ui.editLocked) return;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  setTimeout(() => {
    if (useUIStore.getState().editLocked) return;
    const run = entry ? (how === 'save' ? entry.onSave : entry.onCancel) : (how === 'save' ? guard.save : guard.discard);
    Promise.resolve(run()).catch((e: unknown) => console.error('[shortcuts] ending the edit failed:', e));
  }, 0);
}

/** Runs command `id` where one works now — through the same paths as its button. */
function run(id: ShortcutId): void {
  const areaId = getFocusedArea();
  switch (id) {
    case 'search': useUIStore.getState().setSearchOpen(true); return;
    case 'settings': void openSettings(); return;
    case 'exportMenu': dispatchMenuAction('export'); return;
    case 'toggleEntryList': dispatchMenuAction('toggle-left-list'); return;
    case 'newEntry': newEntry(areaId); return;
    case 'edit': if (getAreaView(areaId).mode !== 'edit') startEditIn(areaId); return;
    case 'done': endEdit(areaId, 'save'); return;
    case 'cancelEdit': endEdit(areaId, 'cancel'); return;
    case 'findInEntry': return; // `onKeyDown`: it may run over a window and leaves the key alone without a text.
    case 'newTab': openTab(newTabView(areaId), { area: areaId }); return;
    case 'closeTab': {
      const state = useTabStore.getState();
      const tabId = selectArea(state, areaId).activeTabId;
      // A pinned tab stays, as with the middle click.
      if (tabId && !state.byId[tabId]?.pinned) closeTab(tabId);
      return;
    }
    case 'nextTab': stepTab(1); return;
    case 'previousTab': stepTab(-1); return;
    case 'back': navigateBack(); return;
    case 'forward': navigateForward(); return;
  }
}

/** Opens the `n`-th view of the rail, if there is one. */
function openRailView(n: number): void {
  const view = useViewStore.getState().savedViews.filter((v) => v.in_rail)[n - 1];
  if (view) setActiveView({ type: 'view', id: view.id });
}

/**
 * On macOS ⌘ with the key in the place of `[` / `]` steps back and forward
 * even when Back and Forward lie elsewhere: mouse drivers send it for the
 * thumb buttons, which the settings show as fixed.
 */
function thumbButtonStep(e: KeyboardEvent): -1 | 1 | null {
  if (!isMacOS || !e.metaKey || e.ctrlKey || e.shiftKey) return null;
  if (e.code === 'BracketLeft') return -1;
  if (e.code === 'BracketRight') return 1;
  return null;
}

/**
 * The app-wide shortcuts (Settings → Keyboard shortcuts), in one handler for the whole
 * window. It listens in the bubble phase and leaves a press alone that a text
 * field, the editor or the canvas already took (`defaultPrevented`): Bold,
 * Code, Copy … stay theirs, and so does a press that may type a character
 * there (AltGr, ⌥). Nothing runs over a window (`Modal`) — but "Find in
 * entry", which opens the find bar of the text one sees, a task window's own
 * too —, over the settings page, without an open vault or while it locks,
 * and a held key does not repeat a command.
 */
export function useAppShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const vault = useVaultStore.getState();
      if (useVaultPickerStore.getState().open || !hasActiveVault(vault) || vault.locked) return;
      const inText = isTypingTarget(e.target);
      if (inText && mayTypeCharacter(e)) return;
      // ⌃ + letter alone is macOS's own text editing (⌃A, ⌃K, ⌃F …): in a text field it stays the field's, whatever it is bound to.
      if (inText && isMacOS && e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && /^Key[A-Z]$/.test(e.code)) return;
      const active = activeShortcuts(useDeviceStore.getState().settings.shortcuts);
      const id = chordsOfEvent(e).map((c) => active.get(c)).find(Boolean);

      // Without a text on screen the key stays the WebView's, as before.
      if (id === 'findInEntry') {
        if (e.repeat) e.preventDefault();
        else if (openFindIn(getFocusedArea(), isCoveredByModal)) e.preventDefault();
        return;
      }
      if (hasOpenModal()) return;

      const chord = chordOfEvent(e);
      const railView = chord ? railViewIndex(chord) : null;
      if (railView !== null) {
        e.preventDefault();
        if (!e.repeat) openRailView(railView);
        return;
      }

      if (id) {
        if (NOT_IN_TEXT.has(id) && inText) return;
        e.preventDefault();
        if (!e.repeat) run(id);
        return;
      }

      const step = inText ? null : thumbButtonStep(e);
      if (step) {
        e.preventDefault();
        if (!e.repeat) run(step < 0 ? 'back' : 'forward');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
