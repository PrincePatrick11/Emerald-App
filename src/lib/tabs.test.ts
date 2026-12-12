import { describe, expect, it } from 'vitest';
import type { ActiveView } from '../types';
import { isContentView } from './modules';
import {
  MAX_HISTORY_LENGTH, freshHistory, moveInOrder, parseSavedTabs, pinnedCount, pinnedFirst, pushHistory,
  serializeTabs, stepPage, stripSessionFlags, successorOf, tabsToClose, type Tab,
} from './tabs';

const entry = (id: string, extra: Partial<ActiveView> = {}): ActiveView => ({ type: 'entry', id, ...extra });

describe('history', () => {
  it('appends after the position and drops what lay ahead', () => {
    let h = freshHistory(entry('a'));
    h = pushHistory(h, entry('b'));
    h = pushHistory(h, entry('c'));
    h = { ...h, index: 0 };
    h = pushHistory(h, entry('d'));
    expect(h.views.map((v) => v.id)).toEqual(['a', 'd']);
    expect(h.index).toBe(1);
  });

  it('does not count the same page again, but takes over its view', () => {
    const h = pushHistory(freshHistory(entry('a')), entry('b', { savedView: 'journal' }));
    expect(pushHistory(h, entry('b', { savedView: 'journal', mode: 'edit' }))).toBe(h);
    const moved = pushHistory(h, entry('b', { savedView: 'knowledge' }));
    expect(moved.views).toHaveLength(2);
    expect(moved.views[1].savedView).toBe('knowledge');
  });

  it('stays within its limit', () => {
    let h = freshHistory(entry('0'));
    for (let i = 1; i < MAX_HISTORY_LENGTH + 20; i++) h = pushHistory(h, entry(String(i)));
    expect(h.views).toHaveLength(MAX_HISTORY_LENGTH);
    expect(h.index).toBe(MAX_HISTORY_LENGTH - 1);
    expect(h.views[h.views.length - 1].id).toBe(String(MAX_HISTORY_LENGTH + 19));
  });

  it('keeps no session flag, and returns the very view when there is none', () => {
    const plain = entry('a');
    expect(stripSessionFlags(plain)).toBe(plain);
    expect(pushHistory(freshHistory(entry('x')), entry('a', { isNew: true })).views[1]).not.toHaveProperty('isNew');
  });

  it('steps within the history and not past its ends', () => {
    const page = { view: entry('b'), history: pushHistory(freshHistory(entry('a')), entry('b')) };
    expect(stepPage(page, 1)).toBeNull();
    const back = stepPage(page, -1);
    expect(back?.view.id).toBe('a');
    expect(back && stepPage(back, -1)).toBeNull();
    expect(back && stepPage(back, 1)?.view.id).toBe('b');
  });
});

describe('content views', () => {
  it('are pages with an id of their own', () => {
    expect(isContentView(entry('a'))).toBe(true);
    expect(isContentView({ type: 'templates', id: 't' })).toBe(true);
    expect(isContentView({ type: 'templates' })).toBe(false);
    expect(isContentView({ type: 'tags', id: 'x' })).toBe(false);
  });
});

describe('order', () => {
  it('moves one tab, clamped to the row', () => {
    expect(moveInOrder(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']);
    expect(moveInOrder(['a', 'b', 'c'], 'c', -5)).toEqual(['c', 'a', 'b']);
    const order = ['a', 'b'];
    expect(moveInOrder(order, 'a', 0)).toBe(order);
    expect(moveInOrder(order, 'z', 1)).toBe(order);
  });

  it('hands over to the right neighbour, else the left one', () => {
    expect(successorOf(['a', 'b', 'c'], 'b', new Set(['b']))).toBe('c');
    expect(successorOf(['a', 'b', 'c'], 'c', new Set(['c']))).toBe('b');
    expect(successorOf(['a', 'b', 'c'], 'b', new Set(['b', 'c']))).toBe('a');
    expect(successorOf(['a', 'b'], 'a', new Set(['b']))).toBe('a');
    expect(successorOf(['a'], 'a', new Set(['a']))).toBeNull();
  });

  const byId: Record<string, Tab> = Object.fromEntries(['a', 'b', 'c', 'd'].map((id) => [
    id, { id, view: entry(id), history: freshHistory(entry(id)), ...(id === 'a' || id === 'c' ? { pinned: true as const } : {}) },
  ]));

  it('puts the pinned tabs in front, each group in its own order', () => {
    expect(pinnedFirst(['b', 'a', 'd', 'c'], byId)).toEqual(['a', 'c', 'b', 'd']);
    const settled = ['a', 'c', 'b'];
    expect(pinnedFirst(settled, byId)).toBe(settled);
    expect(pinnedCount(settled, byId)).toBe(2);
  });

  it('closes beside a tab without the pinned ones', () => {
    const order = ['a', 'c', 'b', 'd'];
    expect(tabsToClose(order, byId, 'b', 'others')).toEqual(['d']);
    expect(tabsToClose(order, byId, 'a', 'right')).toEqual(['b', 'd']);
    expect(tabsToClose(order, byId, 'd', 'right')).toEqual([]);
    expect(tabsToClose(order, byId, 'gone', 'others')).toEqual([]);
  });
});

describe('saving', () => {
  const tab = (id: string, view: ActiveView): Tab => ({ id, view, history: freshHistory(view) });
  /** One area `main` with `tabs`, as it is saved. */
  const main = (tabs: unknown[], active?: string) => ({ areas: { main: { tabs, active } }, focused: 'main' });
  const read = (raw: unknown) => parseSavedTabs(raw, ['main']).areas.main;

  it('reads back what it wrote', () => {
    const a: Tab = { ...tab('a', entry('1')), pinned: true, color: 'amber' };
    const b = { ...tab('b', entry('3')), history: pushHistory(freshHistory(entry('2')), entry('3')) };
    const c = tab('c', entry('4'));
    const written = { areas: { main: { tabs: [a, b], activeTabId: 'b' }, side: { tabs: [c], activeTabId: 'c' } }, focused: 'side' };
    const saved = parseSavedTabs(JSON.parse(JSON.stringify(serializeTabs(written))), ['main', 'side']);
    expect(saved).toEqual(written);
  });

  it('means no tabs when unreadable or foreign', () => {
    const empty = { areas: { main: { tabs: [], activeTabId: null } }, focused: null };
    expect(parseSavedTabs(null, ['main'])).toEqual(empty);
    expect(parseSavedTabs([tab('a', entry('1'))], ['main'])).toEqual(empty);
    expect(parseSavedTabs({ areas: { main: 'x' } }, ['main'])).toEqual(empty);
  });

  it('keeps only the areas asked for, and a tab id in one of them only', () => {
    const raw = {
      areas: { gone: { tabs: [tab('x', entry('0'))] }, main: { tabs: [tab('a', entry('1'))] }, side: { tabs: [tab('a', entry('2')), tab('b', entry('3'))] } },
      focused: 'gone',
    };
    const saved = parseSavedTabs(raw, ['main', 'side']);
    expect(Object.keys(saved.areas)).toEqual(['main', 'side']);
    expect(saved.areas.side.tabs.map((t) => t.id)).toEqual(['b']);
    expect(saved.areas.side.activeTabId).toBe('b');
    expect(saved.focused).toBeNull();
  });

  it('keeps the position on its page when a saved history is too long', () => {
    const views = Array.from({ length: 60 }, (_, i) => entry(String(i)));
    const { history } = read(main([{ id: 'a', view: entry('55'), history: { views, index: 55 } }])).tabs[0];
    expect(history.views).toHaveLength(MAX_HISTORY_LENGTH);
    expect(history.views[history.index].id).toBe('55');
  });

  it('keeps only a valid pinned mark', () => {
    expect(read(main([{ ...tab('a', entry('1')), pinned: 'yes' }])).tabs[0]).not.toHaveProperty('pinned');
  });

  it('keeps a colour id, whether or not the list still has it, and drops anything else', () => {
    const [a, b, c] = read(main([
      { ...tab('a', entry('1')), color: 42 }, { ...tab('b', entry('2')), color: '' }, { ...tab('c', entry('3')), color: 'teal' },
    ])).tabs;
    expect(a).not.toHaveProperty('color');
    expect(b).not.toHaveProperty('color');
    expect(c.color).toBe('teal');
  });

  it('drops what it cannot trust, tab by tab', () => {
    const saved = read(main([
      { id: 'a', view: { type: 'entry', id: '1', isNew: true } },
      { id: 'a', view: { type: 'entry', id: '2' } },
      { id: 'b', view: { type: 'altar', id: '3' } },
      { view: { type: 'entry', id: '4' } },
      { id: 'c', view: { type: 'tags' }, history: { views: [{ type: 'altar' }, { type: 'tags' }], index: 1 } },
    ], 'gone'));
    expect(saved.tabs.map((t) => t.id)).toEqual(['a', 'c']);
    expect(saved.tabs[0].view).toEqual(entry('1'));
    expect(saved.tabs[1].history).toEqual(freshHistory({ type: 'tags' }));
    expect(saved.activeTabId).toBe('a');
  });
});
