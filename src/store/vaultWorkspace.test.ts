import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => {
  const data = new Map<string, string>([
    ['open-tabs', '[]'], ['active-tab-id', 'x'], ['vault-tabs:A', '{"v":1,"tabs":[]}'], ['entry-list-width', '300'],
  ]);
  const writes: string[] = [];
  globalThis.localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { writes.push(key); data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => data.clear(),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() { return data.size; },
  } as Storage;
  return { data, writes };
});

import { areaOfTab, getActiveView, openTab, openTabs, resetTabs, selectTab, setActiveView, setTabColor, setTabPinned, splitWithTab, useTabStore } from './tabStore';
import { centreOf, findArea, panelOf, tabAreaIds } from '../lib/areaLayout';
import { resetLayout, setAreaLocked, setAreaWidth, setMainArea, setPropertiesPanel, setSideView, setSplitSizes, setTabBarShown, toggleArea, toggleRail, useLayoutStore } from './layoutStore';
import { detachVaultWorkspace, flushVaultWorkspace, forgetVaultWorkspace, loadVaultWorkspace } from './vaultWorkspace';

const titles = () => openTabs().map((tab) => tab.view.id);
const saved = (vaultId: string) => JSON.parse(storage.data.get(`vault-workspace:${vaultId}`) ?? '{}');
const savedIds = (vaultId: string) =>
  ((saved(vaultId) as { tabs?: { areas: { main: { tabs: { view: { id?: string } }[] } } } }).tabs?.areas.main.tabs ?? []).map((t) => t.view.id);

beforeEach(() => {
  vi.useFakeTimers();
  detachVaultWorkspace();
  for (const key of [...storage.data.keys()]) if (key.startsWith('vault-workspace:')) storage.data.delete(key);
  storage.writes.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('workspace per vault', () => {
  it('drops the tabs and widths of earlier versions', () => {
    expect(storage.data.has('open-tabs')).toBe(false);
    expect(storage.data.has('active-tab-id')).toBe(false);
    expect(storage.data.has('vault-tabs:A')).toBe(false);
    expect(storage.data.has('entry-list-width')).toBe(false);
  });

  it('bundles the writes of a burst into one', () => {
    loadVaultWorkspace('A');
    openTab({ type: 'entry', id: '1' });
    openTab({ type: 'entry', id: '2' });
    setActiveView({ type: 'entry', id: '3' });
    expect(storage.writes).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(storage.writes).toEqual(['vault-workspace:A']);
    expect(savedIds('A')).toEqual(['1', '3']);
  });

  it('writes a pending change at once when asked to (closing the window, an update)', () => {
    loadVaultWorkspace('A');
    openTab({ type: 'entry', id: '1' });
    flushVaultWorkspace();
    expect(savedIds('A')).toEqual(['1']);
    vi.advanceTimersByTime(1000);
    expect(storage.writes).toHaveLength(1);
  });

  it('a switch brings back each vault’s own tabs, with the active one', () => {
    loadVaultWorkspace('A');
    const a1 = openTab({ type: 'entry', id: 'a1' });
    openTab({ type: 'entry', id: 'a2' });
    selectTab(a1);
    // Switching right away: the pending change still goes to A.
    loadVaultWorkspace('B');
    expect(titles()).toEqual([]);
    expect(getActiveView()).toEqual({ type: 'view', id: 'all' });
    openTab({ type: 'tasks', id: 'b1' });
    loadVaultWorkspace('A');
    expect(titles()).toEqual(['a1', 'a2']);
    expect(getActiveView().id).toBe('a1');
    loadVaultWorkspace('B');
    expect(titles()).toEqual(['b1']);
  });

  it('pinned tabs stay pinned across a switch', () => {
    loadVaultWorkspace('A');
    openTab({ type: 'entry', id: 'a1' });
    const a2 = openTab({ type: 'entry', id: 'a2' });
    setTabPinned(a2, true);
    loadVaultWorkspace('B');
    loadVaultWorkspace('A');
    expect(titles()).toEqual(['a2', 'a1']);
    expect(openTabs().map((tab) => !!tab.pinned)).toEqual([true, false]);
  });

  it('colours stay across a switch, and each vault keeps its own', () => {
    loadVaultWorkspace('A');
    const a1 = openTab({ type: 'entry', id: 'a1' });
    setTabColor(a1, 'violet');
    loadVaultWorkspace('B');
    const b1 = openTab({ type: 'entry', id: 'b1' });
    setTabColor(b1, 'lime');
    loadVaultWorkspace('A');
    expect(openTabs().map((tab) => tab.color)).toEqual(['violet']);
    loadVaultWorkspace('B');
    expect(openTabs().map((tab) => tab.color)).toEqual(['lime']);
  });

  it('loading writes nothing back', () => {
    loadVaultWorkspace('A');
    openTab({ type: 'entry', id: '1' });
    loadVaultWorkspace('B');
    storage.writes.length = 0;
    loadVaultWorkspace('A');
    vi.advanceTimersByTime(1000);
    expect(storage.writes).toEqual([]);
  });

  it('a replace import drops the vault’s tabs', () => {
    loadVaultWorkspace('A');
    openTab({ type: 'entry', id: '1' });
    flushVaultWorkspace();
    resetTabs();
    vi.advanceTimersByTime(300);
    loadVaultWorkspace('B');
    loadVaultWorkspace('A');
    expect(titles()).toEqual([]);
  });

  it('a removed vault takes its tabs along, and nothing is written for it afterwards', () => {
    loadVaultWorkspace('A');
    openTab({ type: 'entry', id: '1' });
    flushVaultWorkspace();
    openTab({ type: 'entry', id: '2' });
    forgetVaultWorkspace('A');
    vi.advanceTimersByTime(1000);
    expect(storage.data.has('vault-workspace:A')).toBe(false);
  });

  it('without a vault nothing is written', () => {
    loadVaultWorkspace('A');
    detachVaultWorkspace();
    openTab({ type: 'entry', id: '1' });
    vi.advanceTimersByTime(1000);
    expect(storage.writes).toEqual([]);
  });
});

describe('layout per vault', () => {
  const layout = () => useLayoutStore.getState().layout;

  it('brings back each vault’s own layout, with widths, open sides and the properties window', () => {
    loadVaultWorkspace('A');
    setAreaWidth('left', 320);
    toggleArea('left');
    setSideView({ type: 'view', id: 'journal' });
    toggleRail();
    setPropertiesPanel('main', { open: false, width: 400, height: 300 });
    loadVaultWorkspace('B');
    expect(findArea(layout().root, 'left')?.width).toBe(226);
    expect(findArea(layout().root, 'left')?.view).toEqual({ type: 'view', id: 'all' });
    expect(layout().rail).toBe(true);
    loadVaultWorkspace('A');
    expect(findArea(layout().root, 'left')?.width).toBe(320);
    expect(findArea(layout().root, 'left')?.open).toBe(false);
    expect(findArea(layout().root, 'left')?.view).toEqual({ type: 'view', id: 'journal' });
    expect(layout().rail).toBe(false);
    expect(panelOf(layout(), 'main')).toEqual({ open: false, width: 400, height: 300 });
  });

  it('bundles a layout change with the tabs into one write', () => {
    loadVaultWorkspace('A');
    openTab({ type: 'entry', id: '1' });
    toggleArea('left');
    vi.advanceTimersByTime(300);
    expect(storage.writes).toEqual(['vault-workspace:A']);
    expect(saved('A').layout.root.children[0].open).toBe(false);
  });

  it('"Reset layout" returns to the default and keeps the tabs', () => {
    loadVaultWorkspace('A');
    openTab({ type: 'entry', id: '1' });
    setAreaWidth('left', 400);
    setSideView({ type: 'tasks' });
    resetLayout();
    flushVaultWorkspace();
    expect(saved('A').layout.root.children[0].width).toBe(226);
    expect(saved('A').layout.root.children[0].view).toEqual({ type: 'view', id: 'all' });
    expect(savedIds('A')).toEqual(['1']);
  });

  it('brings back the split areas, their shares, the main area, hidden strips and each area’s tabs', () => {
    loadVaultWorkspace('A');
    const a = openTab({ type: 'entry', id: '1' });
    openTab({ type: 'entry', id: '2' });
    const side = splitWithTab(a, 'main', 'right')!;
    const centre = centreOf(layout().root);
    setSplitSizes(centre.id, [0.7, 0.3]);
    setMainArea(side);
    setTabBarShown('main', false);
    loadVaultWorkspace('B');
    expect(tabAreaIds(centreOf(layout().root))).toEqual(['main']);
    loadVaultWorkspace('A');
    const restored = centreOf(layout().root);
    expect(tabAreaIds(restored)).toEqual(['main', side]);
    expect(restored.kind === 'split' && restored.sizes).toEqual([0.7, 0.3]);
    expect(layout().main).toBe(side);
    expect(findArea(layout().root, 'main')?.tabBar).toBe(false);
    expect(areaOfTab(useTabStore.getState(), a)).toBe(side);
  });

  it('brings back a lock', () => {
    loadVaultWorkspace('A');
    const a = openTab({ type: 'entry', id: '1' });
    openTab({ type: 'entry', id: '2' });
    const side = splitWithTab(a, 'main', 'left')!;
    setAreaLocked(side, true);
    loadVaultWorkspace('B');
    expect(findArea(layout().root, side)).toBeUndefined();
    loadVaultWorkspace('A');
    expect(findArea(layout().root, side)?.locked).toBe(true);
    expect(areaOfTab(useTabStore.getState(), a)).toBe(side);
  });

  it('writes no stacks or links, and drops a lock on the main area', () => {
    loadVaultWorkspace('A');
    openTab({ type: 'entry', id: '1' });
    vi.runAllTimers();
    expect(saved('A').v).toBe(3);
    expect(saved('A').layout).not.toHaveProperty('stacks');
    const base = { kind: 'split', id: 'root', direction: 'row' };
    storage.data.set('vault-workspace:D', JSON.stringify({
      v: 3,
      layout: {
        rail: true, main: 'main', panels: {},
        root: { ...base, children: [
          { kind: 'area', id: 'left', content: 'view', width: 226, open: true, view: { type: 'tasks' } },
          { kind: 'area', id: 'main', content: 'tabs', locked: true, link: 'nowhere' },
        ] },
      },
      tabs: { areas: {}, focused: 'main' },
    }));
    loadVaultWorkspace('D');
    expect(findArea(layout().root, 'main')?.locked).toBeUndefined();
    expect(findArea(layout().root, 'main')).not.toHaveProperty('link');
    // The rest of the saved layout stays: it was one this version can show.
    expect(findArea(layout().root, 'left')?.view).toEqual({ type: 'tasks' });
  });

  it('drops a workspace saved before stacks and links went — with its tabs', () => {
    storage.data.set('vault-workspace:E', JSON.stringify({
      v: 2,
      layout: { rail: false, main: 'main', panels: {}, stacks: { st: { sections: [] } }, root: { kind: 'split', id: 'root', direction: 'row', children: [
        { kind: 'area', id: 'left', content: 'view', width: 300, open: true, view: { type: 'tasks' } },
        { kind: 'area', id: 'main', content: 'tabs' },
      ] } },
      tabs: { areas: { main: { tabs: [{ id: 't', view: { type: 'stack', id: 'st' } }], active: 't' } }, focused: 'main' },
    }));
    loadVaultWorkspace('E');
    expect(layout().rail).toBe(true);
    expect(titles()).toEqual([]);
  });

  it('starts from the default when the saved layout is not one this version can show', () => {
    storage.data.set('vault-workspace:C', JSON.stringify({
      v: 3,
      layout: { rail: false, root: { kind: 'area', id: 'main', content: 'tabs' }, panels: {} },
      tabs: { areas: { main: { tabs: [{ id: 't', view: { type: 'entry', id: '9' } }], active: 't' } }, focused: 'main' },
    }));
    loadVaultWorkspace('C');
    expect(layout().rail).toBe(true);
    expect(findArea(layout().root, 'left')?.open).toBe(true);
    expect(titles()).toEqual(['9']);
  });
});
