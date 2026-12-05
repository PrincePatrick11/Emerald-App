import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveView } from '../types';

vi.hoisted(() => {
  const data = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => data.clear(),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() { return data.size; },
  } as Storage;
});

import {
  areaOfTab, closeArea, closeTab, closeTabs, closeTabsBeside, duplicateTab, editInArea, endEditInTab, focusArea, getActiveTabId,
  getActiveView, getAreaView, isInEdit, moveTab, moveTabToArea, navigateBack, navigateForward, openFromList, openFromListNewTab, openInNewTab, openTab,
  openTabs, resetAreas, resetTabs, restoreTabs, selectActivePage, selectArea, selectAreaPage, selectContextSource, selectFocusedArea, selectTab,
  setActiveView, setAreaView, setTabColor, setTabPinned, splitWithTab, useTabStore,
} from './tabStore';
import { addStackSection, resetLayout, setAreaLink, setAreaLocked, setMainArea, useLayoutStore } from './layoutStore';
import { centreOf, linkGroups, MAIN_AREA, openingAreaOf, tabAreaIds } from '../lib/areaLayout';
import { useSettingsStore } from './settingsStore';
import { DEFAULT_VAULT_SETTINGS } from '../lib/vaultSettings';
import { useUIStore } from './uiStore';
import { guardKey, registerEditProbe, useLeaveGuardStore } from './leaveGuardStore';

const entry = (id: string, extra: Partial<ActiveView> = {}): ActiveView => ({ type: 'entry', id, ...extra });
const ids = () => openTabs().map((tab) => tab.view.id);
const history = () => selectActivePage(useTabStore.getState()).history.views.map((v) => v.id ?? v.type);

const answering: (() => void)[] = [];

/** An edit with changes on page `view`, answered with `answer` when asked. */
function dirtyEdit(view: ActiveView, answer: 'save' | 'discard' | 'stay', areaId: string = MAIN_AREA) {
  answering.push(useLeaveGuardStore.subscribe((s) => {
    if (s.question) queueMicrotask(() => s.question?.answer(answer));
  }));
  useLeaveGuardStore.setState((s) => ({
    guards: {
      ...s.guards,
      [areaId]: {
        key: guardKey(view.type, view.id!), title: () => 'x', isDirty: () => true,
        save: () => {}, discard: () => {},
      },
    },
  }));
}

// A background tab in edit mode keeps unsaved changes (what `entryEdit` reports from its baselines).
registerEditProbe((view) => view.mode === 'edit');

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  for (const stop of answering.splice(0)) stop();
  resetLayout();
  resetTabs();
  useSettingsStore.setState({ settings: DEFAULT_VAULT_SETTINGS });
  useUIStore.setState({ editLocked: false });
  useLeaveGuardStore.setState({ guards: {}, question: null });
});

describe('navigating', () => {
  it('without a tab: a list stays tabless, a content view opens a tab that continues the path', () => {
    setActiveView({ type: 'tags' });
    expect(getActiveTabId()).toBeNull();
    setActiveView(entry('a'));
    expect(ids()).toEqual(['a']);
    expect(history()).toEqual(['all', 'tags', 'a']);
    // The tabless history starts afresh behind it.
    expect(selectFocusedArea(useTabStore.getState()).tabless.history.views).toHaveLength(1);
  });

  it('steps back and forward inside the active tab only', () => {
    setActiveView(entry('a'));
    setActiveView(entry('b'));
    openTab(entry('c'));
    navigateBack();
    expect(getActiveView().id).toBe('c');
    selectTab(openTabs()[0].id);
    navigateBack();
    expect(getActiveView().id).toBe('a');
    navigateForward();
    expect(getActiveView().id).toBe('b');
  });

  it('acts in the focused area only', () => {
    restoreTabs({
      areas: {
        main: { tabs: [{ id: '1', view: entry('a'), history: { views: [entry('a')], index: 0 } }], activeTabId: '1' },
        side: { tabs: [{ id: '2', view: entry('b'), history: { views: [entry('b')], index: 0 } }], activeTabId: '2' },
      },
      focused: 'main',
    });
    setActiveView(entry('c'));
    selectTab('2');
    expect(useTabStore.getState().focused).toBe('side');
    expect(getActiveView().id).toBe('b');
    const opened = openTab(entry('d'));
    expect(selectArea(useTabStore.getState(), 'side').order).toEqual(['2', opened]);
    expect(selectAreaPage(useTabStore.getState(), 'main').view.id).toBe('c');
    closeTab(opened);
    expect(getActiveTabId()).toBe('2');
    expect(selectArea(useTabStore.getState(), 'main').activeTabId).toBe('1');
  });

  it('asks before leaving an edit with changes, and stays on "Keep editing"', async () => {
    setActiveView(entry('a', { mode: 'edit' }));
    dirtyEdit(entry('a'), 'stay');
    setActiveView(entry('b'));
    await settle();
    expect(getActiveView().id).toBe('a');
  });

  it('drops a step while the edit is locked', () => {
    setActiveView(entry('a', { mode: 'edit' }));
    setActiveView(entry('b'));
    useUIStore.setState({ editLocked: true });
    navigateBack();
    expect(getActiveView().id).toBe('b');
  });

  it('ends an edit in exactly one tab, without a step', () => {
    setActiveView(entry('a', { mode: 'edit', isNew: true }));
    const tabId = getActiveTabId();
    openTab(entry('b'));
    expect(isInEdit(useTabStore.getState(), 'entry', 'a')).toBe(true);
    endEditInTab(tabId, 'a', MAIN_AREA);
    expect(isInEdit(useTabStore.getState(), 'entry', 'a')).toBe(false);
    expect(useTabStore.getState().byId[tabId!].view).toEqual(entry('a', { mode: 'view' }));
    expect(useTabStore.getState().byId[tabId!].history.views).toHaveLength(2);
  });
});

describe('tabs', () => {
  it('opens at the end or right of a tab, active or in the background, with a given history', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    const copy = openTab(entry('a'), { after: a, activate: false, history: useTabStore.getState().byId[a].history });
    expect(ids()).toEqual(['a', 'a', 'b']);
    expect(getActiveView().id).toBe('b');
    expect(useTabStore.getState().byId[copy].history).toEqual(useTabStore.getState().byId[a].history);
  });

  it('a tab opened in the background while none is active becomes the active one', () => {
    openTab(entry('a'), { activate: false });
    expect(getActiveView().id).toBe('a');
    setActiveView(entry('b'));
    expect(ids()).toEqual(['b']);
  });

  it('switching is not a step in the history', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    selectTab(a);
    expect(getActiveView().id).toBe('a');
    expect(history()).toEqual(['a']);
  });

  it('moves a tab', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    openTab(entry('c'));
    moveTab(a, 2);
    expect(ids()).toEqual(['b', 'c', 'a']);
  });

  it('closing the active tab hands over to its right neighbour; the last one leaves "All entries"', () => {
    const a = openTab(entry('a'));
    const b = openTab(entry('b'));
    openTab(entry('c'));
    selectTab(b);
    closeTab(b);
    expect(getActiveView().id).toBe('c');
    closeTabs(openTabs().map((tab) => tab.id));
    expect(openTabs()).toEqual([]);
    expect(getActiveView()).toEqual({ type: 'dashboard', id: 'all' });
    expect(a).toBeTruthy();
  });

  it('asks about the edit in a background tab, and closes nothing on "Keep editing"', async () => {
    const a = openTab(entry('a', { mode: 'edit' }));
    openTab(entry('b'));
    dirtyEdit(entry('a'), 'stay');
    closeTab(a);
    await settle();
    await settle();
    expect(ids()).toEqual(['a', 'b']);
    // One is left on the page in question.
    expect(getActiveTabId()).toBe(a);
  });

  it('asks about the active tab with changes before closing it', async () => {
    const a = openTab(entry('a', { mode: 'edit' }));
    dirtyEdit(entry('a'), 'discard');
    closeTab(a);
    expect(ids()).toEqual(['a']);
    await settle();
    expect(ids()).toEqual([]);
  });
});

describe('pinned tabs', () => {
  const pinned = () => openTabs().filter((tab) => tab.pinned).map((tab) => tab.view.id);

  it('pinning moves a tab to the end of the pinned ones, unpinning to the start of the others', () => {
    openTab(entry('a'));
    const b = openTab(entry('b'));
    const c = openTab(entry('c'));
    setTabPinned(c, true);
    setTabPinned(b, true);
    expect(ids()).toEqual(['c', 'b', 'a']);
    expect(pinned()).toEqual(['c', 'b']);
    setTabPinned(c, false);
    expect(ids()).toEqual(['b', 'c', 'a']);
    expect(pinned()).toEqual(['b']);
  });

  it('moves only within its group', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    const c = openTab(entry('c'));
    setTabPinned(a, true);
    moveTab(a, 2);
    expect(ids()).toEqual(['a', 'b', 'c']);
    moveTab(c, 0);
    expect(ids()).toEqual(['a', 'c', 'b']);
  });

  it('a normal tab opened after a pinned one lands first among the others', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    setTabPinned(a, true);
    openTab(entry('c'), { after: a });
    expect(ids()).toEqual(['a', 'c', 'b']);
  });

  it('come back in front, whatever order they were saved in', () => {
    restoreTabs({
      areas: {
        main: {
          tabs: [
            { id: '1', view: entry('a'), history: { views: [entry('a')], index: 0 } },
            { id: '2', view: entry('b'), history: { views: [entry('b')], index: 0 }, pinned: true },
          ],
          activeTabId: '1',
        },
      },
      focused: null,
    });
    expect(ids()).toEqual(['b', 'a']);
  });
});

describe('duplicating', () => {
  it('opens a copy right of the tab, with its history', () => {
    const a = openTab(entry('a'));
    setActiveView(entry('a2'));
    openTab(entry('b'));
    const copy = duplicateTab(a)!;
    expect(ids()).toEqual(['a2', 'a2', 'b']);
    // In the background, as the setting's default says.
    expect(getActiveView().id).toBe('b');
    selectTab(copy);
    expect(history()).toEqual(['a', 'a2']);
    navigateBack();
    expect(getActiveView().id).toBe('a');
    // The original's history is untouched by the copy's step.
    expect(useTabStore.getState().byId[a].history.index).toBe(1);
  });

  it("a pinned tab's copy is pinned; a page being edited opens in read mode", () => {
    const a = openTab(entry('a', { mode: 'edit', isNew: true }));
    openTab(entry('b'));
    setTabPinned(a, true);
    const copy = duplicateTab(a)!;
    const tab = useTabStore.getState().byId[copy];
    expect(ids()).toEqual(['a', 'a', 'b']);
    expect(tab.pinned).toBe(true);
    expect(tab.view).toEqual(entry('a', { mode: 'view' }));
  });

  it('leaves the edit behind in the copy’s history too, and never takes a new item’s mark', () => {
    // A new entry enters its history in edit mode: Back and Forward in the copy must not edit it again.
    const a = openTab(entry('a', { mode: 'edit' }));
    const copy = duplicateTab(a)!;
    expect(useTabStore.getState().byId[copy].history.views).toEqual([entry('a', { mode: 'view' })]);
    // A new template has no mode, only the mark.
    const t = openTab({ type: 'templates', id: 't', isNew: true });
    const templateCopy = duplicateTab(t)!;
    expect(useTabStore.getState().byId[templateCopy].view).toEqual({ type: 'templates', id: 't' });
  });
});

describe('opening in a new tab', () => {
  const background = (openInBackground: boolean) =>
    useSettingsStore.setState({ settings: { ...DEFAULT_VAULT_SETTINGS, tabs: { openInBackground } } });

  it('in the background: the active tab stays, the new one is pointed at', () => {
    const a = openTab(entry('a'));
    const b = openInNewTab(entry('b'));
    expect(getActiveTabId()).toBe(a);
    expect(ids()).toEqual(['a', 'b']);
    expect(useTabStore.getState().attention).toBe(b);
  });

  it('in the foreground: the new tab becomes active and nothing is pointed at', () => {
    background(false);
    openTab(entry('a'));
    const b = openInNewTab(entry('b'));
    expect(getActiveTabId()).toBe(b);
    expect(useTabStore.getState().attention).toBeNull();
  });

  it('a copy follows the setting too', () => {
    background(false);
    const a = openTab(entry('a'));
    const copy = duplicateTab(a);
    expect(getActiveTabId()).toBe(copy);
  });

  it('without an active tab the new one is shown, whatever the setting', () => {
    const a = openInNewTab(entry('a'));
    expect(getActiveTabId()).toBe(a);
    expect(useTabStore.getState().attention).toBeNull();
  });

  it('the plus button’s tab is always shown, and the pointer clears itself', () => {
    vi.useFakeTimers();
    try {
      openTab(entry('a'));
      const b = openInNewTab(entry('b'));
      expect(useTabStore.getState().attention).toBe(b);
      vi.advanceTimersByTime(3000);
      expect(useTabStore.getState().attention).toBeNull();
      const c = openTab();
      expect(getActiveTabId()).toBe(c);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('colours', () => {
  it('marks one tab and takes the mark off; nothing else changes', () => {
    const a = openTab(entry('a'));
    const b = openTab(entry('b'));
    const before = useTabStore.getState();
    setTabColor(a, 'rose');
    const after = useTabStore.getState();
    expect(after.byId[a].color).toBe('rose');
    expect(after.areas).toBe(before.areas);
    expect(after.byId[b]).toBe(before.byId[b]);
    // The same colour again is no change at all.
    setTabColor(a, 'rose');
    expect(useTabStore.getState().byId).toBe(after.byId);
    setTabColor(a, null);
    expect(useTabStore.getState().byId[a]).not.toHaveProperty('color');
  });

  it('a copy carries the colour, pinned or not', () => {
    const a = openTab(entry('a'));
    setTabColor(a, 'lime');
    setTabPinned(a, true);
    const copy = duplicateTab(a)!;
    const tab = useTabStore.getState().byId[copy];
    expect(tab.color).toBe('lime');
    expect(tab.pinned).toBe(true);
    const plain = openTab(entry('b'));
    const plainCopy = duplicateTab(plain)!;
    expect(useTabStore.getState().byId[plainCopy]).not.toHaveProperty('color');
  });

  it('survives restoring the saved tabs', () => {
    restoreTabs({
      areas: { main: { tabs: [{ id: '1', view: entry('a'), history: { views: [entry('a')], index: 0 }, color: 'cyan' }], activeTabId: '1' } },
      focused: null,
    });
    expect(openTabs()[0].color).toBe('cyan');
  });
});

describe('closing beside a tab', () => {
  it('"Close others" and "Close to the right" spare pinned tabs; the tab becomes the active one', () => {
    const a = openTab(entry('a'));
    const b = openTab(entry('b'));
    openTab(entry('c'));
    openTab(entry('d'));
    setTabPinned(a, true);
    closeTabsBeside(b, 'right');
    expect(ids()).toEqual(['a', 'b']);
    expect(getActiveTabId()).toBe(b);
    openTab(entry('e'));
    closeTabsBeside(b, 'others');
    expect(ids()).toEqual(['a', 'b']);
  });

  it('asks the active tab through its own guard, which knows of typing not saved yet', async () => {
    const a = openTab(entry('a'));
    // Not in edit mode for the probe: only the open page's guard knows it is dirty.
    openTab(entry('b'));
    dirtyEdit(entry('b'), 'stay');
    closeTabsBeside(a, 'others');
    await settle();
    expect(ids()).toEqual(['a', 'b']);
    expect(getActiveView().id).toBe('b');
  });

  it('asks about an edit in a background tab among them, and closes nothing on "Keep editing"', async () => {
    const a = openTab(entry('a'));
    openTab(entry('b', { mode: 'edit' }));
    openTab(entry('c'));
    selectTab(a);
    dirtyEdit(entry('b'), 'stay');
    closeTabsBeside(a, 'others');
    await settle();
    await settle();
    expect(ids()).toEqual(['a', 'b', 'c']);
    expect(getActiveView().id).toBe('b');
  });

  it('closes them all once the edit is answered', async () => {
    const a = openTab(entry('a'));
    openTab(entry('b', { mode: 'edit' }));
    openTab(entry('c'));
    selectTab(a);
    dirtyEdit(entry('b'), 'discard');
    closeTabsBeside(a, 'others');
    await settle();
    await settle();
    expect(ids()).toEqual(['a']);
    expect(getActiveTabId()).toBe(a);
  });
});

describe('areas', () => {
  const areas = () => tabAreaIds(centreOf(useLayoutStore.getState().layout.root));

  it('splits an area with a tab: the tab moves into the new area, which is worked in', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    expect(areas()).toEqual([MAIN_AREA, side]);
    expect(areaOfTab(useTabStore.getState(), a)).toBe(side);
    expect(useTabStore.getState().focused).toBe(side);
    expect(selectArea(useTabStore.getState(), MAIN_AREA).order).toHaveLength(1);
  });

  it('the main area may give away its last tab and stays, with "All entries"', () => {
    const a = openTab(entry('a'));
    const side = splitWithTab(a, MAIN_AREA, 'bottom')!;
    expect(areas()).toEqual([MAIN_AREA, side]);
    expect(selectAreaPage(useTabStore.getState(), MAIN_AREA).view.type).toBe('dashboard');
  });

  it('an area other than the main one goes with its last tab, and the focus goes to the main area', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    closeTab(a);
    expect(areas()).toEqual([MAIN_AREA]);
    expect(useTabStore.getState().areas[side]).toBeUndefined();
    expect(useTabStore.getState().focused).toBe(MAIN_AREA);
  });

  it('moving the last tab out of an area removes it', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    moveTabToArea(a, MAIN_AREA, 0);
    expect(areas()).toEqual([MAIN_AREA]);
    expect(selectArea(useTabStore.getState(), MAIN_AREA).order[0]).toBe(a);
    expect(useTabStore.getState().areas[side]).toBeUndefined();
  });

  it('does not split the only tab of another area beside itself', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    expect(splitWithTab(a, side, 'bottom')).toBeNull();
    expect(areas()).toEqual([MAIN_AREA, side]);
  });

  it('lists open in the main area, links in the area worked in', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    setActiveView(entry('c'));
    expect(getAreaView(side).id).toBe('c');
    openFromList(entry('d'), side);
    expect(getAreaView(MAIN_AREA).id).toBe('d');
    expect(useTabStore.getState().focused).toBe(MAIN_AREA);
  });

  it('a record is edited in one area: a second one goes to the first instead', () => {
    const a = openTab(entry('a', { mode: 'edit' }));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    focusArea(MAIN_AREA);
    setActiveView(entry('a'));
    editInArea(MAIN_AREA, getAreaView(MAIN_AREA));
    expect(getAreaView(MAIN_AREA).mode).not.toBe('edit');
    expect(useTabStore.getState().focused).toBe(side);
    // Asked for directly, the second edit becomes reading.
    focusArea(MAIN_AREA);
    setActiveView(entry('a', { mode: 'edit' }));
    expect(getAreaView(MAIN_AREA).mode).toBe('view');
  });

  it('Back into an edit another area holds by now shows the record for reading', () => {
    const b = openTab(entry('b'));
    openTab(entry('x', { mode: 'edit' }));
    setActiveView(entry('y'));
    const side = splitWithTab(b, MAIN_AREA, 'right')!;
    setActiveView(entry('x', { mode: 'edit' }));
    expect(getAreaView(side).mode).toBe('edit');
    focusArea(MAIN_AREA);
    navigateBack();
    expect(getAreaView(MAIN_AREA).id).toBe('x');
    expect(getAreaView(MAIN_AREA).mode).toBe('view');
    expect(getAreaView(side).mode).toBe('edit');
  });

  it('a step into an area closed meanwhile goes nowhere', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    closeArea(side);
    setAreaView(side, entry('z'));
    expect(useTabStore.getState().areas[side]).toBeUndefined();
    expect(openTabs().some((tab) => tab.view.id === 'z')).toBe(false);
  });

  it('closing an area asks about its unsaved edit, and keeps it on "Keep editing"', async () => {
    const a = openTab(entry('a', { mode: 'edit' }));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    focusArea(MAIN_AREA);
    dirtyEdit(entry('a', { mode: 'edit' }), 'stay', side);
    closeArea(side);
    await settle();
    await settle();
    expect(areas()).toEqual([MAIN_AREA, side]);
    expect(useLeaveGuardStore.getState().question).toBeNull();
  });

  it('closing an area closes it once its edit is answered', async () => {
    const a = openTab(entry('a', { mode: 'edit' }));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    focusArea(MAIN_AREA);
    dirtyEdit(entry('a', { mode: 'edit' }), 'discard', side);
    closeArea(side);
    await settle();
    await settle();
    expect(areas()).toEqual([MAIN_AREA]);
  });

  it('the main area is a role: another area takes it, the old one can then go', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    closeArea(side);
    expect(areas()).toEqual([MAIN_AREA]);
    const c = openTab(entry('c'));
    const other = splitWithTab(c, MAIN_AREA, 'right')!;
    setMainArea(other);
    closeArea(MAIN_AREA);
    expect(areas()).toEqual([other]);
    closeArea(other);
    expect(areas()).toEqual([other]);
  });

  it('"Reset layout" gathers every tab into one area', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    splitWithTab(a, MAIN_AREA, 'right');
    resetAreas(MAIN_AREA, areas());
    resetLayout();
    expect(areas()).toEqual([MAIN_AREA]);
    expect(ids()).toEqual(['b', 'a']);
  });

  it('restores the saved tabs of every area', () => {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    const side = splitWithTab(a, MAIN_AREA, 'right')!;
    const saved = { areas: Object.fromEntries(Object.entries(useTabStore.getState().areas).map(([id, area]) =>
      [id, { tabs: area.order.map((tabId) => useTabStore.getState().byId[tabId]), activeTabId: area.activeTabId }])), focused: side };
    resetTabs();
    restoreTabs(saved, MAIN_AREA);
    expect(selectArea(useTabStore.getState(), side).order).toEqual([a]);
    expect(useTabStore.getState().focused).toBe(side);
  });
});

describe('locked and linked areas', () => {
  /** The main area with tab `b`, and an area beside it with tab `a`. */
  function twoAreas(): string {
    const a = openTab(entry('a'));
    openTab(entry('b'));
    return splitWithTab(a, MAIN_AREA, 'left')!;
  }

  it('a locked area stays as it is: links and new tabs from it open in the main area', () => {
    const side = twoAreas();
    setAreaLocked(side, true);
    focusArea(side);
    setActiveView(entry('c'));
    expect(getAreaView(side).id).toBe('a');
    expect(getAreaView(MAIN_AREA).id).toBe('c');
    expect(useTabStore.getState().focused).toBe(MAIN_AREA);
    focusArea(side);
    openTab(entry('d'));
    expect(selectArea(useTabStore.getState(), side).order).toHaveLength(1);
    expect(getAreaView(MAIN_AREA).id).toBe('d');
  });

  it('a linked area opens what its lists open in the area it is linked to — and, locked, its links too', () => {
    const side = twoAreas();
    const third = splitWithTab(openTab(entry('x'), { area: MAIN_AREA }), MAIN_AREA, 'right')!;
    setAreaLink(side, third);
    openFromList(entry('d'), side);
    expect(getAreaView(third).id).toBe('d');
    expect(useTabStore.getState().focused).toBe(third);
    openFromListNewTab(entry('e'), side);
    expect(selectArea(useTabStore.getState(), third).order.map((id) => useTabStore.getState().byId[id].view.id)).toContain('e');
    setAreaLocked(side, true);
    focusArea(side);
    setActiveView(entry('f'));
    expect(getAreaView(third).id).toBe('f');
    expect(getAreaView(side).id).toBe('a');
  });

  it('the main area is never locked, and a link goes with the area it points at', () => {
    const side = twoAreas();
    const leaves = (node: ReturnType<typeof centreOf>): { id: string; locked?: true; link?: string }[] =>
      node.kind === 'area' ? [node] : node.children.flatMap(leaves);
    setAreaLocked(MAIN_AREA, true);
    expect(leaves(centreOf(useLayoutStore.getState().layout.root)).some((leaf) => leaf.locked)).toBe(false);
    setAreaLocked(side, true);
    setAreaLink(MAIN_AREA, side);
    setMainArea(side);
    const all = leaves(centreOf(useLayoutStore.getState().layout.root));
    expect(all.find((leaf) => leaf.id === side)?.locked).toBeUndefined();
    closeArea(MAIN_AREA);
    const after = leaves(centreOf(useLayoutStore.getState().layout.root));
    expect(after.every((leaf) => !leaf.link)).toBe(true);
  });

  it('context views follow the linked area, else the area worked in last that shows an entry', () => {
    const side = twoAreas();
    const third = splitWithTab(openTab(entry('x'), { area: MAIN_AREA }), MAIN_AREA, 'right')!;
    const layout = () => useLayoutStore.getState().layout;
    focusArea(MAIN_AREA);
    focusArea(third);
    expect(selectContextSource(useTabStore.getState(), layout(), third)).toBe(MAIN_AREA);
    focusArea(side);
    expect(selectContextSource(useTabStore.getState(), layout(), third)).toBe(side);
    setAreaLink(third, MAIN_AREA);
    expect(selectContextSource(useTabStore.getState(), layout(), third)).toBe(MAIN_AREA);
  });

  it('a locked area linked to a locked one sends what is new to the main area', () => {
    const side = twoAreas();
    const third = splitWithTab(openTab(entry('x'), { area: MAIN_AREA }), MAIN_AREA, 'right')!;
    setAreaLink(side, third);
    setAreaLocked(side, true);
    expect(openingAreaOf(useLayoutStore.getState().layout, side)).toBe(third);
    setAreaLocked(third, true);
    expect(openingAreaOf(useLayoutStore.getState().layout, side)).toBe(MAIN_AREA);
  });

  it('areas linked to each other share one link group', () => {
    const side = twoAreas();
    setAreaLink(side, MAIN_AREA);
    setAreaLink(MAIN_AREA, side);
    const groups = linkGroups(useLayoutStore.getState().layout);
    expect(groups.get(side)).toBe(0);
    expect(groups.get(MAIN_AREA)).toBe(0);
  });
});

describe('stacks', () => {
  const stacks = () => useLayoutStore.getState().layout.stacks;

  it('a duplicated stack tab gets a stack of its own', () => {
    const id = openTab({ type: 'stack', id: 'stack-a' });
    addStackSection('stack-a', { type: 'tasks' });
    const copy = duplicateTab(id)!;
    const copyStackId = useTabStore.getState().byId[copy].view.id!;
    expect(copyStackId).not.toBe('stack-a');
    expect(stacks()[copyStackId].sections.map((s) => s.content)).toEqual([{ type: 'tasks' }]);
    addStackSection(copyStackId, { type: 'context', id: 'moon' });
    expect(stacks()['stack-a'].sections).toHaveLength(1);
  });

  it('a duplicated tab copies the stacks its history leads back to', () => {
    const id = openTab({ type: 'stack', id: 'stack-h' });
    addStackSection('stack-h', { type: 'tasks' });
    setActiveView(entry('e'));
    const copy = duplicateTab(id)!;
    const back = useTabStore.getState().byId[copy].history.views.find((v) => v.type === 'stack')!;
    expect(back.id).not.toBe('stack-h');
    expect(stacks()[back.id!].sections).toHaveLength(1);
  });

  it('resetting the layout keeps the stacks', () => {
    openTab({ type: 'stack', id: 'stack-b' });
    addStackSection('stack-b', { type: 'tasks' });
    resetLayout();
    expect(stacks()['stack-b'].sections).toHaveLength(1);
  });
});
