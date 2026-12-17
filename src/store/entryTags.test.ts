import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '../types';

const db = vi.hoisted(() => ({
  execute: vi.fn(),
  batch: vi.fn(),
  select: vi.fn(),
}));

vi.mock('../lib/db', () => ({ getDb: async () => db }));

import { useEntryStore } from './entryStore';
import { tagListChange } from '../lib/tagRefs';

function entry(tags: string[]): Entry {
  return {
    id: 'e1', title: 'E', content: '', tags, category_id: null,
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
  } as unknown as Entry;
}

/** The tag IDs the last tag write linked, in order — the tag is the second bound value of each insert (`tagInsertStatements`). */
function lastWrittenTags(): string[] {
  const batches = db.batch.mock.calls.map((call) => call[0] as [string, unknown[]][]);
  const last = [...batches].reverse().find((statements) => statements.some(([sql]) => sql.includes('entry_tags')))!;
  return last.filter(([sql]) => sql.includes('INSERT')).flatMap(([, params]) => params.slice(1) as string[]);
}

/** What the sidebar does on a change: the edit as a change against the list it was made from. */
function sidebarChange(base: string[], next: string[], picked?: string): Promise<void> {
  const change = tagListChange(base, next, picked);
  return useEntryStore.getState().updateEntry('e1', (current) => ({ tags: change(current.tags ?? []) }));
}

beforeEach(() => {
  db.execute.mockReset().mockResolvedValue({ rowsAffected: 1 });
  db.select.mockReset().mockResolvedValue([]);
  // Saving made slow on purpose, as in the repro of #264: the second change comes while the first is still being written.
  db.batch.mockReset().mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 30)));
  useEntryStore.setState({ entries: [entry(['old', 'gone'])] });
});

describe('the sidebar\'s tags, saved one change after another (#264)', () => {
  it('keeps a new tag when another is removed while the first save is still running', async () => {
    // Both edits are made from the list as it was shown: the add does not know the removal, nor the removal the add.
    const shown = ['old', 'gone'];
    const adding = sidebarChange(shown, [...shown, 'new']);
    const removing = sidebarChange(shown, ['old']);
    await Promise.all([adding, removing]);
    expect(useEntryStore.getState().entries[0].tags).toEqual(['old', 'new']);
    expect(lastWrittenTags()).toEqual(['old', 'new']);
  });

  it('keeps a removal when a tag created meanwhile is added from the older list', async () => {
    const shown = ['old', 'gone'];
    const removing = sidebarChange(shown, ['old']);
    // The new tag was still being created when the removal happened; its list still has "gone".
    const adding = sidebarChange(shown, [...shown, 'new']);
    await Promise.all([removing, adding]);
    expect(useEntryStore.getState().entries[0].tags).toEqual(['old', 'new']);
  });

  it('a tag fetched back from the trash is added, though the shown list still named it', async () => {
    // "gone" was in the trash and still linked; fetching it back by name took it off the entry meanwhile.
    useEntryStore.setState({ entries: [entry(['old'])] });
    const shown = ['old', 'gone'];
    await sidebarChange(shown, shown, 'gone');
    expect(useEntryStore.getState().entries[0].tags).toEqual(['old', 'gone']);
  });

  it('Cancel still sets the tags back to the state before editing', async () => {
    await sidebarChange(['old', 'gone'], ['old', 'gone', 'new']);
    await useEntryStore.getState().updateEntry('e1', { tags: ['old', 'gone'] });
    expect(useEntryStore.getState().entries[0].tags).toEqual(['old', 'gone']);
    expect(lastWrittenTags()).toEqual(['old', 'gone']);
  });
});
