import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntrySection, View } from '../types';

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
    id, name: id, icon: '', color: null, description: '', in_rail: true, is_start: id === 'a', position,
    sections: [{ id: 's0', kind: 'entries', title: '', filter: {}, sort: { by: 'updated', dir: 'desc' }, display: {} as EntrySection['display'] }],
    created_at: '', updated_at: '', deleted_at: null,
  };
}

const initial = [savedView('a', 0), savedView('b', 1), savedView('c', 2)];

beforeEach(() => {
  db.fail = false;
  const write = async () => {
    if (db.fail) throw new Error('disk full');
    return { rowsAffected: 1, lastInsertId: 0 };
  };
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

describe('the start view', () => {
  it('cannot be deleted', async () => {
    expect(await useViewStore.getState().deleteView('a')).toBe(false);
    expect(useViewStore.getState().savedViews).toEqual(initial);
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('moves to another view, which leaves exactly one', async () => {
    await useViewStore.getState().setStartView('c');
    const starts = useViewStore.getState().savedViews.filter((d) => d.is_start).map((d) => d.id);
    expect(starts).toEqual(['c']);
    // Then the old one can go.
    expect(await useViewStore.getState().deleteView('a')).toBe(true);
  });

  it('puts a view that was out of the rail into it', async () => {
    useViewStore.setState({ savedViews: initial.map((d) => (d.id === 'c' ? { ...d, in_rail: false } : d)) });
    await useViewStore.getState().setStartView('c');
    expect(useViewStore.getState().savedViews.find((d) => d.id === 'c')?.in_rail).toBe(true);
  });

  it('leaves it out of the rail again when the write fails', async () => {
    const outOfRail = initial.map((d) => (d.id === 'c' ? { ...d, in_rail: false } : d));
    useViewStore.setState({ savedViews: outOfRail });
    db.fail = true;
    await useViewStore.getState().setStartView('c');
    expect(useViewStore.getState().savedViews).toEqual(outOfRail);
  });

  it('stays when the database refuses the delete', async () => {
    db.execute.mockResolvedValueOnce({ rowsAffected: 0, lastInsertId: 0 });
    expect(await useViewStore.getState().deleteView('b')).toBe(false);
    expect(useViewStore.getState().savedViews.map((d) => d.id)).toContain('b');
  });

  it('stays where it was when the write fails', async () => {
    db.fail = true;
    await useViewStore.getState().setStartView('c');
    expect(useViewStore.getState().savedViews).toEqual(initial);
    expect(useSaveNoticeStore.getState().notice).not.toBeNull();
  });

  it('a copy is never the start view and comes right after the original', async () => {
    const copy = await useViewStore.getState().duplicateView('a', 'a copy');
    expect(copy?.is_start).toBe(false);
    expect(useViewStore.getState().savedViews.map((d) => d.name)).toEqual(['a', 'a copy', 'b', 'c']);
  });
});
