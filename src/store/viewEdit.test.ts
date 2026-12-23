import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntrySection, View } from '../types';

const db = vi.hoisted(() => ({
  execute: vi.fn(async () => ({ rowsAffected: 1, lastInsertId: 0 })),
  batch: vi.fn(async () => ({ rowsAffected: 1, lastInsertId: 0 })),
  select: vi.fn(async () => []),
}));

vi.mock('../lib/db', () => ({ getDb: async () => db }));
// The tabs only end baselines of pages no longer shown; not under test here.
vi.mock('./tabStore', () => ({ useTabStore: { subscribe: () => () => {} } }));

import { useViewStore } from './viewStore';
import { carryListPrefs } from './viewEditState';
import { beginViewEdit, cancelViewEdit, endViewEdit, rebaseViewEdits, useViewEditStore, viewCancels, viewEditIsDirty } from './viewEdit';

function savedView(id: string, position: number): View {
  return {
    id, name: id, icon: '', color: null, in_rail: true, is_start: id === 'a', position,
    sections: [{ id: 's0', kind: 'entries', title: '', filter: {}, sort: { by: 'updated', dir: 'desc' }, display: {} as EntrySection['display'] }],
    created_at: '', updated_at: '', deleted_at: null,
  };
}

const dirty = (id: string) => {
  const { savedViews } = useViewStore.getState();
  return viewEditIsDirty(savedViews.find((d) => d.id === id), savedViews, useViewEditStore.getState().baselines[id]);
};

beforeEach(() => {
  useViewStore.setState({ savedViews: [savedView('a', 0), savedView('b', 1)] });
  useViewEditStore.setState({ baselines: {} });
});

describe('a view page edit', () => {
  it('is clean on opening and dirty after a change', async () => {
    beginViewEdit('b');
    expect(dirty('b')).toBe(false);
    await useViewStore.getState().updateView('b', { name: 'renamed', color: 'red' });
    expect(dirty('b')).toBe(true);
  });

  it('of a view just made is new until Done, in whichever tab', () => {
    beginViewEdit('b');
    beginViewEdit('b', true);
    beginViewEdit('b');
    expect(useViewEditStore.getState().baselines.b.isNew).toBe(true);
    endViewEdit('b');
    beginViewEdit('b');
    expect(useViewEditStore.getState().baselines.b.isNew).toBeUndefined();
  });

  it('counts a moved start view as a change', async () => {
    beginViewEdit('b');
    await useViewStore.getState().setStartView('b');
    expect(dirty('b')).toBe(true);
  });

  it('Cancel puts fields and start view back', async () => {
    beginViewEdit('b');
    await useViewStore.getState().updateView('b', { name: 'renamed', in_rail: false });
    await useViewStore.getState().setStartView('b');
    await cancelViewEdit('b');
    const views = useViewStore.getState().savedViews;
    expect(views.find((d) => d.id === 'b')).toMatchObject({ name: 'b', in_rail: true, is_start: false });
    expect(views.find((d) => d.id === 'a')?.is_start).toBe(true);
    expect(useViewEditStore.getState().baselines.b).toBeUndefined();
  });

  it('Cancel keeps what a list toolbar changed meanwhile, and undoes only the page', async () => {
    beginViewEdit('b');
    const [section] = savedView('b', 1).sections as EntrySection[];
    const sort: EntrySection['sort'] = { by: 'title', dir: 'asc' };
    carryListPrefs('b', 's0', () => ({ sort }));
    await useViewStore.getState().updateView('b', { sections: [{ ...section, sort }] });
    expect(dirty('b')).toBe(false);
    await useViewStore.getState().updateView('b', { sections: [{ ...section, sort, title: 'typed' }] });
    await cancelViewEdit('b');
    const [after] = useViewStore.getState().savedViews.find((d) => d.id === 'b')!.sections as EntrySection[];
    expect(after).toMatchObject({ title: '', sort });
  });

  it('a list toolbar change adds only its own part to the baseline, and goes when it could not be saved', () => {
    beginViewEdit('b');
    const baseline = () => (useViewEditStore.getState().baselines.b.view.sections as EntrySection[])[0].sort;
    // The page's own change of the date field is not in the baseline, so it is not carried either.
    const takeBack = carryListPrefs('b', 's0', (section) => ({ sort: { ...section.sort, dir: 'asc' } }));
    expect(baseline()).toEqual({ by: 'updated', dir: 'asc' });
    takeBack();
    expect(baseline()).toEqual({ by: 'updated', dir: 'desc' });
  });

  it('Done keeps the changes and ends the edit', async () => {
    beginViewEdit('b');
    await useViewStore.getState().updateView('b', { name: 'renamed' });
    endViewEdit('b');
    expect(dirty('b')).toBe(false);
    expect(useViewStore.getState().savedViews.find((d) => d.id === 'b')?.name).toBe('renamed');
  });

  it('Cancel leaves a start view moved on another page alone', async () => {
    useViewStore.setState({ savedViews: [savedView('a', 0), savedView('b', 1), savedView('c', 2)] });
    beginViewEdit('b');
    await useViewStore.getState().setStartView('c');
    expect(dirty('b')).toBe(false);
    await cancelViewEdit('b');
    expect(useViewStore.getState().savedViews.find((d) => d.is_start)?.id).toBe('c');
  });

  it('Cancel keeps a view that stays the start view in the rail', async () => {
    useViewStore.setState({ savedViews: [savedView('a', 0), { ...savedView('b', 1), in_rail: false }] });
    beginViewEdit('b');
    await useViewStore.getState().setStartView('b');
    // The old start view is gone meanwhile: the start cannot go back.
    useViewStore.setState((s) => ({ savedViews: s.savedViews.filter((d) => d.id !== 'a') }));
    await cancelViewEdit('b');
    expect(useViewStore.getState().savedViews.find((d) => d.id === 'b')).toMatchObject({ is_start: true, in_rail: true });
  });

  it('is not dirty when a filter only changed its key order', async () => {
    beginViewEdit('b');
    const [section] = useViewStore.getState().savedViews[1].sections;
    if (section.kind !== 'entries') throw new Error('entries section expected');
    await useViewStore.getState().updateView('b', { sections: [{ ...section, filter: { tags: [], categories: [] } }] });
    useViewEditStore.setState((s) => ({ baselines: { b: { ...s.baselines.b, view: { ...s.baselines.b.view, sections: [{ ...section, filter: { categories: [], tags: [] } }] } } } }));
    expect(dirty('b')).toBe(false);
  });

  it('follows a merged category, so Cancel does not bring the old one back', async () => {
    const [section] = useViewStore.getState().savedViews[1].sections;
    if (section.kind !== 'entries') throw new Error('entries section expected');
    const withCategory = [{ ...section, filter: { categories: ['old'] } }];
    useViewStore.setState((s) => ({ savedViews: s.savedViews.map((d) => (d.id === 'b' ? { ...d, sections: withCategory } : d)) }));
    beginViewEdit('b');
    // The merge rewrites the view (as reassignViewCategoriesInMemory does) and the baseline.
    useViewStore.setState((s) => ({ savedViews: s.savedViews.map((d) => (d.id === 'b' ? { ...d, sections: [{ ...section, filter: { categories: ['new'] } }] } : d)) }));
    rebaseViewEdits('categories', new Set(['old']), 'new');
    expect(dirty('b')).toBe(false);
    await cancelViewEdit('b');
    const after = useViewStore.getState().savedViews.find((d) => d.id === 'b')!.sections[0];
    expect(after.kind === 'entries' && after.filter.categories).toEqual(['new']);
  });

  it('starts anew after Cancel, for a page still shown in another area', async () => {
    beginViewEdit('b');
    await useViewStore.getState().updateView('b', { name: 'renamed' });
    const picked = viewCancels('b');
    await cancelViewEdit('b');
    // A late icon write from before the Cancel knows it is outdated.
    expect(viewCancels('b')).not.toBe(picked);
    beginViewEdit('b');
    expect(dirty('b')).toBe(false);
    await useViewStore.getState().updateView('b', { name: 'again' });
    expect(dirty('b')).toBe(true);
    await cancelViewEdit('b');
    expect(useViewStore.getState().savedViews.find((d) => d.id === 'b')?.name).toBe('b');
  });

  it('keeps the baseline when Cancel could not be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    beginViewEdit('b');
    await useViewStore.getState().updateView('b', { name: 'renamed' });
    db.execute.mockRejectedValueOnce(new Error('disk full'));
    expect(await cancelViewEdit('b')).toBe(false);
    expect(dirty('b')).toBe(true);
    expect(await cancelViewEdit('b')).toBe(true);
    expect(useViewStore.getState().savedViews.find((d) => d.id === 'b')?.name).toBe('b');
  });

  it('does not count losing the start view to another page as a change', async () => {
    beginViewEdit('a');
    await useViewStore.getState().setStartView('b');
    expect(dirty('a')).toBe(false);
  });

  it('does not count another order of a collection\'s chips as a change', () => {
    const tasks = (filter: string[]) => [{ id: 's1', kind: 'collection', collection: 'tasks', title: '', view: 'list', openOnly: false, filter }] as unknown as View['sections'];
    const put = (filter: string[]) => useViewStore.setState((s) => ({ savedViews: s.savedViews.map((d) => (d.id === 'b' ? { ...d, sections: tasks(filter) } : d)) }));
    put(['tag:x', 'cat:c9', 'tag:gone']);
    beginViewEdit('b');
    // The database puts a rewritten rule's chips at the end.
    put(['cat:c9', 'tag:x']);
    rebaseViewEdits('tags', new Set(['gone']), null);
    expect(dirty('b')).toBe(false);
  });

  it('keeps the first baseline when the page opens again', async () => {
    beginViewEdit('b');
    await useViewStore.getState().updateView('b', { name: 'renamed' });
    beginViewEdit('b');
    expect(dirty('b')).toBe(true);
  });
});
