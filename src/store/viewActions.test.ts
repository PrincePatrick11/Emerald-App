import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { View } from '../types';

const tabs = vi.hoisted(() => ({ setAreaView: vi.fn(), areasShowing: vi.fn(() => ['main']) }));
vi.mock('./tabStore', () => ({ ...tabs, getFocusedArea: () => 'main', useTabStore: { subscribe: () => () => {} } }));
vi.mock('./uiStore', () => ({ useUIStore: { getState: () => ({}) } }));
vi.mock('../lib/db', () => ({ getDb: async () => ({}) }));

import { useViewStore } from './viewStore';
import { discardNewView } from './viewActions';
import { useViewEditStore } from './viewEdit';

const view = { id: 'new', name: '', icon: '', color: null, in_rail: true, is_start: false, position: 1, sections: [], created_at: '', updated_at: '', deleted_at: null } as View;

beforeEach(() => {
  tabs.setAreaView.mockClear();
  useViewEditStore.setState({ baselines: {} });
});

describe('Cancel on a view just made', () => {
  it('that cannot be deleted keeps its page and stays new, for another try', async () => {
    useViewStore.setState({ savedViews: [view], deleteView: async () => false });
    await discardNewView('new');
    expect(tabs.setAreaView).not.toHaveBeenCalled();
    expect(useViewEditStore.getState().baselines.new.isNew).toBe(true);
  });

  it('deletes it for good and leaves its page', async () => {
    const purged = vi.fn(async () => {});
    useViewStore.setState({ savedViews: [view], deleteView: async () => { useViewStore.setState({ savedViews: [] }); return true; }, permanentlyDeleteView: purged });
    await discardNewView('new');
    expect(purged).toHaveBeenCalledWith('new');
    expect(tabs.setAreaView).toHaveBeenCalledWith('main', { type: 'views' });
  });
});
