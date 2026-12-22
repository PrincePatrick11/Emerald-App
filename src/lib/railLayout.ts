import { Folder, Layers, LibraryBig, Settings, type LucideIcon } from './emeraldIconSet';
import { MAX_EMOJI_LENGTH, UUID_PATTERN, generateId, isImageIcon, isRecord } from './helpers';
import { AUX_VIEWS, TASKS_VIEW, type ViewId } from './modules';
import { isSymbolIconValue, viewSymbol } from './viewSymbols';

/**
 * The buttons at the bottom of the left rail — the one list of them. The rail
 * (`LeftSidebarRail`) and its settings section (`RailSettings`) both read it,
 * so a new collection is added in this file and nowhere else: its id, its
 * entry in `RAIL_ITEMS`, its place in `defaultRailLayout`. Every vault arranges
 * them for itself: order, groups, hidden, as `rail.layout` in its
 * `settings.json`.
 */

/** Each button's fixed id — what `settings.json` stores. */
export const RAIL_ITEM_IDS = [
  'views', 'templates', 'blocks', 'entries', 'tasks', 'tags', 'categories', 'images', 'symbols', 'lexicon', 'trash', 'settings',
] as const;
export type RailItemId = (typeof RAIL_ITEM_IDS)[number];


interface RailItem {
  icon: LucideIcon;
  labelKey: string;
  view?: ViewId;
}

const viewItem = (view: ViewId, { icon, navLabelKey }: { icon: LucideIcon; navLabelKey: string }): RailItem => (
  { icon, labelKey: navLabelKey, view }
);

/**
 * A button's symbol and name, and the page it opens (`view`); Settings opens
 * the settings page instead. Symbols and names are the views' own
 * (`modules.ts`); a symbol of the rail's own is set here, over that one.
 */
export const RAIL_ITEMS: Record<RailItemId, RailItem> = {
  views: viewItem('views', AUX_VIEWS.views),
  templates: viewItem('templates', AUX_VIEWS.templates),
  blocks: viewItem('blocks', AUX_VIEWS.blocks),
  entries: viewItem('entries', AUX_VIEWS.entries),
  tasks: viewItem('tasks', TASKS_VIEW),
  tags: viewItem('tags', AUX_VIEWS.tags),
  categories: viewItem('categories', AUX_VIEWS.categories),
  images: viewItem('images', AUX_VIEWS.images),
  symbols: viewItem('symbols', AUX_VIEWS.symbols),
  lexicon: viewItem('lexicon', AUX_VIEWS.lexicon),
  trash: viewItem('trash', AUX_VIEWS.trash),
  settings: { icon: Settings, labelKey: 'nav.settings' },
};

interface RailGroupDefault { icon: LucideIcon; labelKey: string }

/** The groups of the default arrangement; a vault can rename and delete them like its own. */
const DEFAULT_GROUPS: ReadonlyMap<string, RailGroupDefault> = new Map([
  ['content', { icon: Layers, labelKey: 'rail.groupContent' }],
  ['collections', { icon: LibraryBig, labelKey: 'rail.groupCollections' }],
]);
const OWN_GROUP: RailGroupDefault = { icon: Folder, labelKey: 'rail.groupNew' };

/** What a group is called and shows as long as it has no name or symbol of its own. */
export const railGroupDefault = (group: string): RailGroupDefault => DEFAULT_GROUPS.get(group) ?? OWN_GROUP;

/** The longest a group's own name gets. */
export const RAIL_GROUP_NAME_MAX = 40;

/** The most groups a rail has — against bloated files, not for the UI. */
export const RAIL_GROUPS_MAX = 50;

/**
 * Text cut to a group name's length, without half an emoji at the end: Rust
 * refuses to write a `settings.json` that holds one.
 */
export const cutGroupName = (text: string): string => text.slice(0, RAIL_GROUP_NAME_MAX).replace(/\p{Surrogate}/gu, '');

/** The one button that cannot be hidden: without it, the way to this setting is gone. */
export const RAIL_ALWAYS_SHOWN: RailItemId = 'settings';

/**
 * A group: a button that opens a menu of its members, in order. `group` is
 * its id: a default group's word, or a UUID. `name` and `icon` are there once
 * the user has set them (`railGroupDefault` otherwise); the icon is a value
 * like a view's: a line symbol, an emoji or a file in the vault's `icons/`.
 */
export interface RailGroupSlot { group: string; name?: string; icon?: string; items: RailItemId[] }
/** A place at the bottom of the rail: a button of its own, or a group. */
export type RailSlot = { item: RailItemId } | RailGroupSlot;

export interface RailLayout {
  slots: RailSlot[];
  /** Hidden buttons keep their place: shown again, they are back where they were. */
  hidden: RailItemId[];
}

export const isGroupSlot = (slot: RailSlot): slot is RailGroupSlot => 'group' in slot;

const groupSlot = (slots: readonly RailSlot[], group: string) =>
  slots.find((s): s is RailGroupSlot => isGroupSlot(s) && s.group === group);

/** The group a button is in, `null` on its own. */
export function groupOf(layout: RailLayout, id: RailItemId): string | null {
  return layout.slots.filter(isGroupSlot).find((s) => s.items.includes(id))?.group ?? null;
}

export function defaultRailLayout(): RailLayout {
  return {
    slots: [
      { item: 'views' }, { item: 'templates' }, { item: 'blocks' },
      { group: 'content', items: ['entries', 'tasks'] },
      { group: 'collections', items: ['tags', 'categories', 'images', 'symbols', 'lexicon'] },
      { item: 'trash' }, { item: 'settings' },
    ],
    hidden: [],
  };
}

const isItemId = (value: unknown): value is RailItemId => (RAIL_ITEM_IDS as readonly unknown[]).includes(value);
const OWN_GROUP_ID_RE = new RegExp(`^${UUID_PATTERN}$`);
const isGroupId = (value: unknown): value is string =>
  typeof value === 'string' && (DEFAULT_GROUPS.has(value) || OWN_GROUP_ID_RE.test(value));

const groupName = (value: unknown): string => (typeof value === 'string' ? cutGroupName(value.trim()).trim() : '');

/** An icon value that can be shown: a known line symbol, a stored file's name, or something as short as an emoji. */
const isGroupIcon = (value: unknown): value is string => typeof value === 'string' && value !== ''
  && (isSymbolIconValue(value) ? viewSymbol(value) !== null : isImageIcon(value) || (value.length <= MAX_EMOJI_LENGTH && !/\p{Surrogate}/u.test(value)));

/** A group with only what is set: no key for a name or an icon it does not have. */
const makeGroup = (group: string, name: string, icon: string | undefined, items: RailItemId[]): RailGroupSlot => (
  { group, ...(name && { name }), ...(icon && { icon }), items }
);

/**
 * Whatever was read, as a valid layout: unknown and repeated ids drop out,
 * a button missing (one added in a later version) joins its default group or,
 * where that is deleted, stands at the end, Settings is never hidden.
 * Something unreadable is the default.
 */
export function normalizeRailLayout(raw: unknown): RailLayout {
  if (!isRecord(raw) || !Array.isArray(raw.slots)) return defaultRailLayout();
  const seenItems = new Set<RailItemId>();
  const seenGroups = new Set<string>();
  const slots: RailSlot[] = [];
  for (const slot of raw.slots) {
    if (!isRecord(slot)) continue;
    if (isItemId(slot.item) && !seenItems.has(slot.item)) {
      seenItems.add(slot.item);
      slots.push({ item: slot.item });
    } else if (isGroupId(slot.group) && !seenGroups.has(slot.group) && seenGroups.size < RAIL_GROUPS_MAX) {
      seenGroups.add(slot.group);
      const items = (Array.isArray(slot.items) ? slot.items : []).filter((id): id is RailItemId => {
        if (!isItemId(id) || seenItems.has(id)) return false;
        seenItems.add(id);
        return true;
      });
      slots.push(makeGroup(slot.group, groupName(slot.name), isGroupIcon(slot.icon) ? slot.icon : undefined, items));
    }
  }
  for (const id of RAIL_ITEM_IDS) {
    if (seenItems.has(id)) continue;
    const group = groupOf(defaultRailLayout(), id);
    const home = group && groupSlot(slots, group);
    if (home) home.items.push(id);
    else slots.push({ item: id });
  }
  const hidden = [...new Set((Array.isArray(raw.hidden) ? raw.hidden : []).filter(isItemId))]
    .filter((id) => id !== RAIL_ALWAYS_SHOWN);
  return { slots, hidden };
}

export function isDefaultRailLayout(layout: RailLayout): boolean {
  return JSON.stringify(normalizeRailLayout(layout)) === JSON.stringify(defaultRailLayout());
}

// ── The list in the settings: one row per button and per group ───────────────

export type RailRow =
  | { kind: 'item'; id: RailItemId; group: string | null }
  | { kind: 'group'; id: string };

/** The layout as the settings list shows it: each group's heading, its members below it. */
export function railRows(layout: RailLayout): RailRow[] {
  return layout.slots.flatMap((slot): RailRow[] => (isGroupSlot(slot)
    ? [{ kind: 'group', id: slot.group }, ...slot.items.map((id): RailRow => ({ kind: 'item', id, group: slot.group }))]
    : [{ kind: 'item', id: slot.item, group: null }]));
}

/** The rows of `layout`, moved, back into a layout; a member follows its group's heading. */
function fromRows(rows: RailRow[], layout: RailLayout): RailLayout {
  const slots: RailSlot[] = [];
  for (const row of rows) {
    if (row.kind === 'group') slots.push({ ...groupSlot(layout.slots, row.id)!, items: [] });
    else {
      const home = row.group && groupSlot(slots, row.group);
      if (home) home.items.push(row.id);
      else slots.push({ item: row.id });
    }
  }
  return { ...layout, slots };
}

/**
 * A button moved to `index` of the list without it. Its group follows from
 * where it lands: above a member, or right under a heading, it joins that
 * group. After a group's last member it stays in the group if it came from
 * it, and stands on its own after the group otherwise.
 */
export function placeItem(layout: RailLayout, id: RailItemId, index: number): RailLayout {
  const from = groupOf(layout, id);
  const rows = railRows(layout).filter((r) => !(r.kind === 'item' && r.id === id));
  const at = Math.max(0, Math.min(index, rows.length));
  const prev = rows[at - 1];
  const next = rows[at];
  let group: string | null = null;
  if (next?.kind === 'item' && next.group) group = next.group;
  else if (prev?.kind === 'group') group = prev.id;
  else if (prev?.kind === 'item' && prev.group && prev.group === from) group = prev.group;
  rows.splice(at, 0, { kind: 'item', id, group });
  return fromRows(rows, layout);
}

/** A group, with its members, moved to `index` among the other places. */
export function placeGroup(layout: RailLayout, group: string, index: number): RailLayout {
  const slot = groupSlot(layout.slots, group);
  if (!slot) return layout;
  const slots = layout.slots.filter((s) => s !== slot);
  slots.splice(Math.max(0, Math.min(index, slots.length)), 0, slot);
  return { ...layout, slots };
}

/**
 * A button into a group (at its end), or out of one (`null`: on its own,
 * right after the group it left).
 */
export function setItemGroup(layout: RailLayout, id: RailItemId, group: string | null): RailLayout {
  const from = groupOf(layout, id);
  if (from === group) return layout;
  const without = layout.slots
    .filter((s) => isGroupSlot(s) || s.item !== id)
    .map((s) => (isGroupSlot(s) ? { ...s, items: s.items.filter((i) => i !== id) } : s));
  if (group) {
    return { ...layout, slots: without.map((s) => (isGroupSlot(s) && s.group === group ? { ...s, items: [...s.items, id] } : s)) };
  }
  const after = without.findIndex((s) => isGroupSlot(s) && s.group === from);
  without.splice(after + 1, 0, { item: id });
  return { ...layout, slots: without };
}

/** A new, empty group after the last one (at the end without any), and its id. */
export function addGroup(layout: RailLayout): { layout: RailLayout; group: string } {
  const group = generateId();
  const last = layout.slots.filter(isGroupSlot).pop();
  const slots = [...layout.slots];
  slots.splice(last ? slots.indexOf(last) + 1 : slots.length, 0, { group, items: [] });
  return { layout: { ...layout, slots }, group };
}

const changeGroup = (layout: RailLayout, group: string, change: (slot: RailGroupSlot) => RailGroupSlot): RailLayout => (
  { ...layout, slots: layout.slots.map((s) => (isGroupSlot(s) && s.group === group ? change(s) : s)) }
);

/** A group's own name; an empty one takes it away again (`railGroupDefault`). */
export const renameGroup = (layout: RailLayout, group: string, name: string): RailLayout => (
  changeGroup(layout, group, (s) => makeGroup(s.group, groupName(name), s.icon, s.items))
);

/** A group's own symbol; `''` takes it away again (`railGroupDefault`). */
export const setGroupIcon = (layout: RailLayout, group: string, icon: string): RailLayout => (
  changeGroup(layout, group, (s) => makeGroup(s.group, s.name ?? '', icon, s.items))
);

/** Deletes a group; its members stand on their own where it stood. */
export function removeGroup(layout: RailLayout, group: string): RailLayout {
  return {
    ...layout,
    slots: layout.slots.flatMap((s): RailSlot[] => (isGroupSlot(s) && s.group === group ? s.items.map((item) => ({ item })) : [s])),
  };
}

/** The icon files the groups show — like an icon column, but in `settings.json`, for the cleanup and the backup. */
export const railIconFiles = (layout: RailLayout): string[] =>
  layout.slots.flatMap((s) => (isGroupSlot(s) && s.icon && isImageIcon(s.icon) ? [s.icon] : []));

/** The icon files under their names in another vault; a group whose file did not come along shows its default symbol. */
export const renameRailIconFiles = (layout: RailLayout, names: ReadonlyMap<string, string>): RailLayout =>
  railIconFiles(layout).length === 0 ? layout : {
    ...layout,
    slots: layout.slots.map((s) => (isGroupSlot(s) && isImageIcon(s.icon)
      ? makeGroup(s.group, s.name ?? '', names.get(s.icon!), s.items) : s)),
  };

export function toggleHidden(layout: RailLayout, id: RailItemId): RailLayout {
  if (id === RAIL_ALWAYS_SHOWN) return layout;
  const hidden = layout.hidden.includes(id) ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id];
  return { ...layout, hidden };
}

// ── The rail ──────────────────────────────────────────────────────────────────

/**
 * What the rail shows, in runs set apart by space: buttons of their own that
 * follow each other form one run, groups that follow each other another —
 * by default Views · Templates · Blocks | Content · Collections | Trash ·
 * Settings. Hidden buttons are left out, a group without a shown member too.
 */
export function railRuns(layout: RailLayout): RailSlot[][] {
  const shown = (id: RailItemId) => !layout.hidden.includes(id);
  const visible = layout.slots
    .map((s): RailSlot | null => {
      if (!isGroupSlot(s)) return shown(s.item) ? s : null;
      const items = s.items.filter(shown);
      return items.length ? { ...s, items } : null;
    })
    .filter((s): s is RailSlot => s !== null);
  const runs: RailSlot[][] = [];
  for (const slot of visible) {
    const last = runs[runs.length - 1];
    if (last && isGroupSlot(last[0]) === isGroupSlot(slot)) last.push(slot);
    else runs.push([slot]);
  }
  return runs;
}
