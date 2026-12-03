import { describe, expect, it } from 'vitest';
import type { ActiveView } from '../types';
import { isContentView } from './modules';
import {
  MAX_HISTORY_LENGTH, freshHistory, moveInOrder, parseSavedTabs, pushHistory, serializeTabs,
  stepPage, stripSessionFlags, successorOf, type Tab,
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

  it('does not count the same page again, but takes over its dashboard', () => {
    const h = pushHistory(freshHistory(entry('a')), entry('b', { dashboard: 'journal' }));
    expect(pushHistory(h, entry('b', { dashboard: 'journal', mode: 'edit' }))).toBe(h);
    const moved = pushHistory(h, entry('b', { dashboard: 'knowledge' }));
    expect(moved.views).toHaveLength(2);
    expect(moved.views[1].dashboard).toBe('knowledge');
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
});

describe('saving', () => {
  const tab = (id: string, view: ActiveView): Tab => ({ id, view, history: freshHistory(view) });

  it('reads back what it wrote', () => {
    const a = tab('a', entry('1'));
    const b = { ...tab('b', entry('3')), history: pushHistory(freshHistory(entry('2')), entry('3')) };
    const saved = parseSavedTabs(serializeTabs([a, b], 'b'));
    expect(saved.activeTabId).toBe('b');
    expect(saved.tabs).toEqual([a, b]);
  });

  it('means no tabs when unreadable, old or foreign', () => {
    const empty = { tabs: [], activeTabId: null };
    expect(parseSavedTabs(null)).toEqual(empty);
    expect(parseSavedTabs('{nope')).toEqual(empty);
    // The app-wide format of earlier versions: a bare array.
    expect(parseSavedTabs(JSON.stringify([tab('a', entry('1'))]))).toEqual(empty);
    expect(parseSavedTabs(JSON.stringify({ v: 99, tabs: [tab('a', entry('1'))] }))).toEqual(empty);
  });

  it('keeps the position on its page when a saved history is too long', () => {
    const views = Array.from({ length: 60 }, (_, i) => entry(String(i)));
    const raw = JSON.stringify({ v: 1, tabs: [{ id: 'a', view: entry('55'), history: { views, index: 55 } }] });
    const { history } = parseSavedTabs(raw).tabs[0];
    expect(history.views).toHaveLength(MAX_HISTORY_LENGTH);
    expect(history.views[history.index].id).toBe('55');
  });

  it('drops what it cannot trust, tab by tab', () => {
    const raw = JSON.stringify({
      v: 1,
      active: 'gone',
      tabs: [
        { id: 'a', view: { type: 'entry', id: '1', isNew: true } },
        { id: 'a', view: { type: 'entry', id: '2' } },
        { id: 'b', view: { type: 'altar', id: '3' } },
        { view: { type: 'entry', id: '4' } },
        { id: 'c', view: { type: 'tags' }, history: { views: [{ type: 'altar' }, { type: 'tags' }], index: 1 } },
      ],
    });
    const saved = parseSavedTabs(raw);
    expect(saved.tabs.map((t) => t.id)).toEqual(['a', 'c']);
    expect(saved.tabs[0].view).toEqual(entry('1'));
    expect(saved.tabs[1].history).toEqual(freshHistory({ type: 'tags' }));
    expect(saved.activeTabId).toBe('a');
  });
});
