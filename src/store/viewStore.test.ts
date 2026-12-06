import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { View } from '../types';

const db = vi.hoisted(() => ({
  fail: false,
  execute: vi.fn(),
  batch: vi.fn(),
  select: vi.fn(),
}));

vi.mock('../lib/db', () => ({ getDb: async () => db }));

import { useViewStore } from './viewStore';
import { useSaveNoticeStore } from './saveNoticeStore';

function savedView(id: string, position: number): View {
  return {
    id, builtin: null, name: id, icon: '', position, filter: {},
    sort: { by: 'updated', dir: 'desc' }, display: {} as View['display'],
    created_at: '', updated_at: '', deleted_at: null,
  };
}

const initial = [savedView('a', 0), savedView('b', 1), savedView('c', 2)];

beforeEach(() => {
  db.fail = false;
  const write = async () => { if (db.fail) throw new Error('disk full'); };
  db.execute.mockImplementation(write);
  db.batch.mockImplementation(write);
  db.select.mockResolvedValue([{ max: 2 }]);
  useViewStore.setState({ savedViews: initial });
  useSaveNoticeStore.setState({ notice: null });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('a failing write', () => {
  it('rename: puts the old name back and shows the notice', async () => {
    db.fail = true;
    await useViewStore.getState().updateView('b', { name: 'New' });
    expect(useViewStore.getState().savedViews).toEqual(initial);
    expect(useSaveNoticeStore.getState().notice).not.toBeNull();
  });

  it('reorder: puts the old order back and shows the notice', async () => {
    db.fail = true;
    await useViewStore.getState().reorderViews(['c', 'a', 'b']);
    expect(useViewStore.getState().savedViews).toEqual(initial);
    expect(useSaveNoticeStore.getState().notice).not.toBeNull();
  });

  it('delete: keeps the view and shows the notice', async () => {
    db.fail = true;
    await useViewStore.getState().deleteView('b');
    expect(useViewStore.getState().savedViews).toEqual(initial);
    expect(useSaveNoticeStore.getState().notice).not.toBeNull();
  });

  it('create: adds nothing and shows the notice', async () => {
    db.fail = true;
    const created = await useViewStore.getState().createView('New');
    expect(created).toBeNull();
    expect(useViewStore.getState().savedViews).toEqual(initial);
    expect(useSaveNoticeStore.getState().notice).not.toBeNull();
  });
});

describe('a working write', () => {
  it('rename: keeps the change', async () => {
    await useViewStore.getState().updateView('b', { name: 'New' });
    expect(useViewStore.getState().savedViews[1].name).toBe('New');
    expect(useSaveNoticeStore.getState().notice).toBeNull();
  });
});
