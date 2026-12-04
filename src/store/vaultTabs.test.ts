import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => {
  const data = new Map<string, string>([['open-tabs', '[]'], ['active-tab-id', 'x']]);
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

import { getActiveView, openTab, openTabs, resetTabs, selectTab, setActiveView, setTabColor, setTabPinned } from './tabStore';
import { detachVaultTabs, flushVaultTabs, forgetVaultTabs, loadVaultTabs } from './vaultTabs';

const titles = () => openTabs().map((tab) => tab.view.id);
const savedIds = (vaultId: string) =>
  (JSON.parse(storage.data.get(`vault-tabs:${vaultId}`) ?? '{"tabs":[]}') as { tabs: { view: { id?: string } }[] }).tabs.map((t) => t.view.id);

beforeEach(() => {
  vi.useFakeTimers();
  detachVaultTabs();
  for (const key of [...storage.data.keys()]) if (key.startsWith('vault-tabs:')) storage.data.delete(key);
  storage.writes.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('tabs per vault', () => {
  it('drops the app-wide tabs of earlier versions', () => {
    expect(storage.data.has('open-tabs')).toBe(false);
    expect(storage.data.has('active-tab-id')).toBe(false);
  });

  it('bundles the writes of a burst into one', () => {
    loadVaultTabs('A');
    openTab({ type: 'entry', id: '1' });
    openTab({ type: 'entry', id: '2' });
    setActiveView({ type: 'entry', id: '3' });
    expect(storage.writes).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(storage.writes).toEqual(['vault-tabs:A']);
    expect(savedIds('A')).toEqual(['1', '3']);
  });

  it('writes a pending change at once when asked to (closing the window, an update)', () => {
    loadVaultTabs('A');
    openTab({ type: 'entry', id: '1' });
    flushVaultTabs();
    expect(savedIds('A')).toEqual(['1']);
    vi.advanceTimersByTime(1000);
    expect(storage.writes).toHaveLength(1);
  });

  it('a switch brings back each vault’s own tabs, with the active one', () => {
    loadVaultTabs('A');
    const a1 = openTab({ type: 'entry', id: 'a1' });
    openTab({ type: 'entry', id: 'a2' });
    selectTab(a1);
    // Switching right away: the pending change still goes to A.
    loadVaultTabs('B');
    expect(titles()).toEqual([]);
    expect(getActiveView()).toEqual({ type: 'dashboard', id: 'all' });
    openTab({ type: 'tasks', id: 'b1' });
    loadVaultTabs('A');
    expect(titles()).toEqual(['a1', 'a2']);
    expect(getActiveView().id).toBe('a1');
    loadVaultTabs('B');
    expect(titles()).toEqual(['b1']);
  });

  it('pinned tabs stay pinned across a switch', () => {
    loadVaultTabs('A');
    openTab({ type: 'entry', id: 'a1' });
    const a2 = openTab({ type: 'entry', id: 'a2' });
    setTabPinned(a2, true);
    loadVaultTabs('B');
    loadVaultTabs('A');
    expect(titles()).toEqual(['a2', 'a1']);
    expect(openTabs().map((tab) => !!tab.pinned)).toEqual([true, false]);
  });

  it('colours stay across a switch, and each vault keeps its own', () => {
    loadVaultTabs('A');
    const a1 = openTab({ type: 'entry', id: 'a1' });
    setTabColor(a1, 'violet');
    loadVaultTabs('B');
    const b1 = openTab({ type: 'entry', id: 'b1' });
    setTabColor(b1, 'lime');
    loadVaultTabs('A');
    expect(openTabs().map((tab) => tab.color)).toEqual(['violet']);
    loadVaultTabs('B');
    expect(openTabs().map((tab) => tab.color)).toEqual(['lime']);
  });

  it('loading writes nothing back', () => {
    loadVaultTabs('A');
    openTab({ type: 'entry', id: '1' });
    loadVaultTabs('B');
    storage.writes.length = 0;
    loadVaultTabs('A');
    vi.advanceTimersByTime(1000);
    expect(storage.writes).toEqual([]);
  });

  it('a replace import drops the vault’s tabs', () => {
    loadVaultTabs('A');
    openTab({ type: 'entry', id: '1' });
    flushVaultTabs();
    resetTabs();
    vi.advanceTimersByTime(300);
    loadVaultTabs('B');
    loadVaultTabs('A');
    expect(titles()).toEqual([]);
  });

  it('a removed vault takes its tabs along, and nothing is written for it afterwards', () => {
    loadVaultTabs('A');
    openTab({ type: 'entry', id: '1' });
    flushVaultTabs();
    openTab({ type: 'entry', id: '2' });
    forgetVaultTabs('A');
    vi.advanceTimersByTime(1000);
    expect(storage.data.has('vault-tabs:A')).toBe(false);
  });

  it('without a vault nothing is written', () => {
    loadVaultTabs('A');
    detachVaultTabs();
    openTab({ type: 'entry', id: '1' });
    vi.advanceTimersByTime(1000);
    expect(storage.writes).toEqual([]);
  });
});
