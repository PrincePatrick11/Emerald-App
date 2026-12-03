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
  closeTab, closeTabs, endEditInTab, getActiveTabId, getActiveView, isInEdit, moveTab, navigateBack,
  navigateForward, openTab, openTabs, resetTabs, selectActivePage, selectTab, setActiveView, useTabStore,
} from './tabStore';
import { useUIStore } from './uiStore';
import { guardKey, registerEditProbe, useLeaveGuardStore } from './leaveGuardStore';

const entry = (id: string, extra: Partial<ActiveView> = {}): ActiveView => ({ type: 'entry', id, ...extra });
const ids = () => openTabs().map((tab) => tab.view.id);
const history = () => selectActivePage(useTabStore.getState()).history.views.map((v) => v.id ?? v.type);

const answering: (() => void)[] = [];

/** An edit with changes on page `view`, answered with `answer` when asked. */
function dirtyEdit(view: ActiveView, answer: 'save' | 'discard' | 'stay') {
  answering.push(useLeaveGuardStore.subscribe((s) => {
    if (s.question) queueMicrotask(() => s.question?.answer(answer));
  }));
  useLeaveGuardStore.setState({
    guard: {
      key: guardKey(view.type, view.id!), title: () => 'x', isDirty: () => true,
      save: () => {}, discard: () => {},
    },
  });
}

// A background tab in edit mode keeps unsaved changes (what `entryEdit` reports from its baselines).
registerEditProbe((view) => view.mode === 'edit');

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  for (const stop of answering.splice(0)) stop();
  resetTabs();
  useUIStore.setState({ editLocked: false, rightSidebarOpen: true });
  useLeaveGuardStore.setState({ guard: null, question: null });
});

describe('navigating', () => {
  it('without a tab: a list stays tabless, a content view opens a tab that continues the path', () => {
    setActiveView({ type: 'tags' });
    expect(getActiveTabId()).toBeNull();
    setActiveView(entry('a'));
    expect(ids()).toEqual(['a']);
    expect(history()).toEqual(['all', 'tags', 'a']);
    // The tabless history starts afresh behind it.
    expect(useTabStore.getState().tabless.history.views).toHaveLength(1);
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

  it('opens the right sidebar for an edit, without saving that choice', () => {
    useUIStore.setState({ rightSidebarOpen: false });
    setActiveView(entry('a', { mode: 'edit' }));
    expect(useUIStore.getState().rightSidebarOpen).toBe(true);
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
    endEditInTab(tabId, 'a');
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
