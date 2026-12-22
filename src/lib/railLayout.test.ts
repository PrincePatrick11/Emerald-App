import { describe, expect, it } from 'vitest';
import {
  RAIL_GROUPS_MAX, RAIL_GROUP_NAME_MAX, RAIL_ITEM_IDS, addGroup, defaultRailLayout, groupOf, isDefaultRailLayout, normalizeRailLayout, placeGroup, placeItem,
  railIconFiles, railRows, railRuns, removeGroup, renameGroup, renameRailIconFiles, setGroupIcon, setItemGroup, toggleHidden,
  type RailLayout, type RailSlot,
} from './railLayout';

/** A layout written short: `views`, `[content: entries tasks]`. */
const short = (layout: RailLayout) => layout.slots
  .map((s: RailSlot) => ('group' in s ? `[${s.group}: ${s.items.join(' ')}]` : s.item))
  .join(' ');

const rowIndex = (layout: RailLayout, id: string) => railRows(layout).findIndex((r) => r.id === id);

describe('rail layout', () => {
  it('starts with the default arrangement, every button once', () => {
    const layout = defaultRailLayout();
    expect(short(layout)).toBe(
      'views templates blocks [content: entries tasks] [collections: tags categories images symbols lexicon] trash settings',
    );
    const ids = railRows(layout).filter((r) => r.kind === 'item').map((r) => r.id);
    expect([...ids].sort()).toEqual([...RAIL_ITEM_IDS].sort());
  });

  it('reads something unreadable as the default', () => {
    expect(normalizeRailLayout(null)).toEqual(defaultRailLayout());
    expect(normalizeRailLayout({ slots: 'x' })).toEqual(defaultRailLayout());
  });

  it('drops unknown and repeated ids, adds what is missing, never hides Settings', () => {
    const layout = normalizeRailLayout({
      slots: [{ item: 'trash' }, { item: 'nope' }, { item: 'trash' }, { group: 'content', items: ['tasks', 'tasks', 'x'] }],
      hidden: ['settings', 'trash', 'trash', 'nope'],
    });
    expect(short(layout)).toBe(
      'trash [content: tasks entries] views templates blocks tags categories images symbols lexicon settings',
    );
    expect(layout.hidden).toEqual(['trash']);
    expect(toggleHidden(layout, 'settings')).toBe(layout);
  });

  it('knows the default', () => {
    expect(isDefaultRailLayout(defaultRailLayout())).toBe(true);
    expect(isDefaultRailLayout(toggleHidden(defaultRailLayout(), 'trash'))).toBe(false);
  });

  it('moves a button into a group by where it lands', () => {
    const start = defaultRailLayout();
    // Above Tasks: into Content.
    const moved = placeItem(start, 'trash', rowIndex(start, 'tasks'));
    expect(groupOf(moved, 'trash')).toBe('content');
    expect(short(moved)).toContain('[content: entries trash tasks]');
    // Right under the Collections heading: its first member.
    const first = placeItem(start, 'views', rowIndex(start, 'collections'));
    expect(short(first)).toContain('[collections: views tags');
  });

  it('after a group: stays in it when it came from it, on its own otherwise', () => {
    const start = defaultRailLayout();
    // Tasks is the last member of Content: dropped where it is, it stays.
    expect(groupOf(placeItem(start, 'tasks', rowIndex(start, 'tasks')), 'tasks')).toBe('content');
    // Trash dropped right after Tasks (before the Collections heading) stands on its own.
    const after = placeItem(start, 'trash', rowIndex(start, 'collections'));
    expect(groupOf(after, 'trash')).toBeNull();
    expect(short(after)).toContain('[content: entries tasks] trash [collections:');
  });

  it('moves a group with its members', () => {
    const moved = placeGroup(defaultRailLayout(), 'collections', 0);
    expect(short(moved).startsWith('[collections: tags categories images symbols lexicon] views')).toBe(true);
  });

  it('puts a button into a group at its end, and out of it right after the group', () => {
    const into = setItemGroup(defaultRailLayout(), 'settings', 'content');
    expect(short(into)).toContain('[content: entries tasks settings]');
    const out = setItemGroup(defaultRailLayout(), 'tags', null);
    expect(short(out)).toContain('[collections: categories images symbols lexicon] tags trash');
  });

  it('shows runs of buttons and runs of groups apart, hidden ones left out', () => {
    const runs = (layout: RailLayout) => railRuns(layout)
      .map((run) => run.map((s) => ('group' in s ? s.group : s.item)).join(' '))
      .join(' | ');
    expect(runs(defaultRailLayout())).toBe('views templates blocks | content collections | trash settings');
    let layout = toggleHidden(defaultRailLayout(), 'entries');
    layout = toggleHidden(layout, 'tasks');
    // Content has nothing left to show: gone, and so is its run's split.
    expect(runs(layout)).toBe('views templates blocks | collections | trash settings');
  });

  describe('own groups', () => {
    const PICTURE = `${'a'.repeat(64)}.png`;
    /** A new group with a name, a symbol and Trash in it. */
    const withOwn = () => {
      const { layout, group } = addGroup(defaultRailLayout());
      const named = setGroupIcon(renameGroup(layout, group, '  Magic  '), group, 'symbol:moon');
      return { layout: setItemGroup(named, 'trash', group), group };
    };
    const slotOf = (layout: RailLayout, group: string) => layout.slots.find((s) => 'group' in s && s.group === group);

    it('come after the last group, empty and not in the rail yet', () => {
      const { layout, group } = addGroup(defaultRailLayout());
      expect(short(layout)).toContain(`lexicon] [${group}: ] trash`);
      expect(JSON.stringify(railRuns(layout))).not.toContain(group);
    });

    it('keep name and symbol when read back, moved and shown', () => {
      const { layout, group } = withOwn();
      const own = { group, name: 'Magic', icon: 'symbol:moon', items: ['trash'] };
      expect(slotOf(layout, group)).toEqual(own);
      expect(normalizeRailLayout(JSON.parse(JSON.stringify(layout)))).toEqual(layout);
      expect(slotOf(placeItem(layout, 'views', 0), group)).toEqual(own);
      expect(slotOf(placeGroup(layout, group, 0), group)).toEqual(own);
      expect(railRuns(layout).flat()).toContainEqual(own);
    });

    it('lose what cannot be shown: a name too long, an unknown symbol, a foreign id', () => {
      const { layout, group } = withOwn();
      const read = normalizeRailLayout({
        ...layout,
        slots: [{ group: 'nope', items: ['views'] }, { group, name: 'x'.repeat(100), icon: 'symbol:nope', items: [] }],
      });
      expect(slotOf(read, group)).toEqual({ group, name: 'x'.repeat(RAIL_GROUP_NAME_MAX), items: [] });
      expect(groupOf(read, 'views')).toBeNull();
      expect(slotOf(normalizeRailLayout({ slots: [{ group, icon: 'data:image/png;base64,AAAAAAAAAAAAAAAAAAAA' }] }), group)).toEqual({ group, items: [] });
    });

    it('never end in half an emoji, which could not be saved', () => {
      const { layout, group } = withOwn();
      expect(slotOf(renameGroup(layout, group, `${'x'.repeat(39)}😀`), group)).toMatchObject({ name: 'x'.repeat(39) });
      expect(slotOf(renameGroup(layout, group, `${'x'.repeat(38)}😀`), group)).toMatchObject({ name: `${'x'.repeat(38)}😀` });
    });

    it('are limited in number, no button lost', () => {
      const slots = Array.from({ length: 1000 }, () => ({ group: crypto.randomUUID(), items: [] as string[] }));
      slots[999].items = ['settings'];
      const read = normalizeRailLayout({ slots });
      expect(read.slots.filter((s) => 'group' in s)).toHaveLength(RAIL_GROUPS_MAX);
      expect(railRows(read).filter((r) => r.kind === 'item')).toHaveLength(RAIL_ITEM_IDS.length);
    });

    it('are equal to the default ones: renamed, and back to the default name', () => {
      const renamed = renameGroup(defaultRailLayout(), 'content', 'Mine');
      expect(isDefaultRailLayout(renamed)).toBe(false);
      expect(isDefaultRailLayout(renameGroup(renamed, 'content', ' '))).toBe(true);
    });

    it('leave their members on their own when deleted, and stay deleted', () => {
      const without = removeGroup(defaultRailLayout(), 'content');
      expect(short(without)).toBe(
        'views templates blocks entries tasks [collections: tags categories images symbols lexicon] trash settings',
      );
      expect(normalizeRailLayout(without)).toEqual(without);
      expect(isDefaultRailLayout(without)).toBe(false);
    });

    it('name their pictures, and follow them into another vault', () => {
      const layout = setGroupIcon(withOwn().layout, 'content', PICTURE);
      expect(railIconFiles(layout)).toEqual([PICTURE]);
      const other = `${'b'.repeat(64)}.png`;
      expect(railIconFiles(renameRailIconFiles(layout, new Map([[PICTURE, other]])))).toEqual([other]);
      expect(slotOf(renameRailIconFiles(layout, new Map()), 'content')).toEqual({ group: 'content', items: ['entries', 'tasks'] });
    });
  });
});
