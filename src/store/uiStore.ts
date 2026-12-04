import { create } from 'zustand';
import type { CollectionId } from '../lib/modules';

export const VIEW_MODES = ['list', 'cards', 'cards_wide', 'timeline'] as const;
export type ViewMode = (typeof VIEW_MODES)[number];
/** `count_desc` = "most frequent first" — only collections with something to
 *  count offer it (`CollectionDashboard`'s `itemCount`). `manual` = the
 *  hand-dragged order of the categories. `due_asc` = "due soonest first",
 *  undated last — only collections with a due date (`itemDue`). */
export const SORT_MODES = ['date_desc', 'date_asc', 'alpha_asc', 'alpha_desc', 'count_desc', 'manual', 'due_asc'] as const;
export type SortMode = (typeof SORT_MODES)[number];
/** Grouping as its own axis beside view and sorting (a grouping inside the
 *  sort would cost the sorting). `grouped` is the view's primary grouping —
 *  by category, by type in the trash; `due` groups by due date, only in a
 *  collection that offers it (`groupings`). */
export const GROUPING_MODES = ['grouped', 'flat', 'due'] as const;
export type GroupingMode = (typeof GROUPING_MODES)[number];
export interface ListPrefs { view: ViewMode; sort: SortMode; grouping: GroupingMode; }


/** What a vault without saved preferences shows — and what an invalid saved value falls back to. */
const DEFAULT_COLLECTION_PREFS: Record<CollectionId, ListPrefs> = {
  tags: { view: 'list', sort: 'alpha_asc', grouping: 'flat' },
  categories: { view: 'list', sort: 'manual', grouping: 'flat' },
  images: { view: 'cards', sort: 'alpha_asc', grouping: 'flat' },
  templates: { view: 'list', sort: 'alpha_asc', grouping: 'flat' },
  blocks: { view: 'list', sort: 'alpha_asc', grouping: 'flat' },
  lexicon: { view: 'list', sort: 'alpha_asc', grouping: 'flat' },
  symbols: { view: 'cards', sort: 'date_desc', grouping: 'flat' },
  tasks: { view: 'list', sort: 'date_desc', grouping: 'grouped' },
};

export interface EditActions {
  onSave: () => void | Promise<void>;
  onCancel: () => void | Promise<void>;
  onDelete?: () => void | Promise<void>;
}

/**
 * The window's state beside the tabs and the layout: the list preferences, the
 * edit actions of the open page, the view lock. What is shown and where one
 * came from is the tabs' business (`tabStore`); which areas are open and how
 * wide is the layout's (`layoutStore`).
 */
interface UIState {
  /** The portal target that the right side area provides in list views.
   *  Dashboard portals its header (actions, toolbar, filters) into it;
   *  `null` means the side area is closed or no area shows a list —
   *  then Dashboard has no header there. Invariant: exactly ONE writer (the
   *  host div in RightSidebar) and exactly one reader at a time: the
   *  `Dashboard` of `listToolsArea` (`SidebarPortal`). Deliberately not persisted (DOM node). */
  listHeaderHost: HTMLElement | null;
  /** The area whose list the right side area serves: the list worked with
   *  last (`pickListToolsArea`); `null` while no area shows one. */
  listToolsArea: string | null;
  /** Per area: whether a `Dashboard` is mounted there — it registers itself.
   *  The right side area follows this, instead of guessing from
   *  `activeView.id`: tasks show their list even with an id (jump target, no
   *  open entry), and the id of a deleted entry makes the entry page
   *  fall back to its dashboard's list. */
  dashboardMounted: Readonly<Record<string, boolean>>;
  /** How many properties windows (`PropertiesFrame`) are mounted per area —
   *  they register themselves. The View menu's "Properties" is only enabled
   *  where one is: an entry or a library page, not a list. A count, since a
   *  page swap mounts the next frame before the last one unmounts. */
  propertiesFrames: Readonly<Record<string, number>>;
  /** Per area: Save/Cancel/Delete of the page being edited there (`useEditActions`). */
  editActions: Readonly<Record<string, EditActions>>;
  /** A Cancel is writing the entry back right now (`withEditLock`): Done,
   *  Delete and Cancel are locked, and the page cannot be left — a click in between would hit the
   *  view that is being torn down, and the confirmation would apply to it. */
  editLocked: boolean;
  /** "Lock view": the widths of the side areas and the properties window can
   *  no longer be dragged. Per installation (localStorage), whatever vault is open. */
  viewLocked: boolean;
  searchQuery: string;
  trashPrefs: ListPrefs;
  /** The order of the entries under each tag in "Tags" (only `sort` is used). */
  tagEntriesPrefs: ListPrefs;
  /** View, sorting and grouping of each collection (`grouping` only where the
   *  collection offers `groupings` — Tasks). */
  collectionPrefs: Record<CollectionId, ListPrefs>;
  /** The groups per module that deviate from the default (see hooks/useCollapsedSet):
   *  collapsed ones — or, in scopes that start collapsed, expanded ones.
   *  In the store rather than view-local, because MainArea unmounts the views
   *  on module switch. */
  collapsedGroups: Record<string, ReadonlySet<string>>;
  /** Which sections are expanded or collapsed (`usePersistedFlag`), per key. */
  flags: Record<string, boolean>;

  toggleCollapsedGroup: (scope: string, id: string) => void;
  /** Removes the ids from the set of a scope. */
  removeCollapsedGroups: (scope: string, ids: string[]) => void;
  /** Puts the ids into the set of a scope — the counterpart to removeCollapsedGroups. */
  addCollapsedGroups: (scope: string, ids: string[]) => void;
  setFlag: (key: string, value: boolean) => void;
  setListHeaderHost: (el: HTMLElement | null) => void;
  setDashboardMounted: (areaId: string, mounted: boolean) => void;
  setListToolsArea: (areaId: string | null) => void;
  countPropertiesFrame: (areaId: string, delta: 1 | -1) => void;
  setEditActions: (areaId: string, actions: EditActions | null) => void;
  toggleViewLock: () => void;
  setSearchQuery: (q: string) => void;
  setTrashPrefs: (p: Partial<ListPrefs>) => void;
  setTagEntriesPrefs: (p: Partial<ListPrefs>) => void;
  setCollectionPrefs: (id: CollectionId, p: Partial<ListPrefs>) => void;
}

const VIEW_LOCKED_KEY = 'view-locked';


export const useUIStore = create<UIState>((set) => ({
  listHeaderHost: null,
  listToolsArea: null,
  dashboardMounted: {},
  propertiesFrames: {},
  editActions: {},
  editLocked: false,
  // Off as long as nothing is saved.
  viewLocked: localStorage.getItem(VIEW_LOCKED_KEY) === '1',
  searchQuery: '',
  // Dashboards keep view, sorting and grouping in their
  // dashboard's row (`useDashboardPrefs`), not here.
  trashPrefs: { view: 'list', sort: 'date_desc', grouping: 'flat' },
  tagEntriesPrefs: { view: 'list', sort: 'date_desc', grouping: 'flat' },
  collectionPrefs: DEFAULT_COLLECTION_PREFS,
  collapsedGroups: {},
  flags: {},

  setFlag: (key, value) => set((s) => (s.flags[key] === value ? s : { flags: { ...s.flags, [key]: value } })),

  toggleCollapsedGroup: (scope, id) => set((s) => {
    const next = new Set(s.collapsedGroups[scope] ?? []);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return { collapsedGroups: { ...s.collapsedGroups, [scope]: next } };
  }),

  removeCollapsedGroups: (scope, ids) => set((s) => {
    const prev = s.collapsedGroups[scope];
    if (!prev || !ids.some((id) => prev.has(id))) return s;
    const next = new Set(prev);
    for (const id of ids) next.delete(id);
    return { collapsedGroups: { ...s.collapsedGroups, [scope]: next } };
  }),

  addCollapsedGroups: (scope, ids) => set((s) => {
    const prev = s.collapsedGroups[scope];
    if (prev && ids.every((id) => prev.has(id))) return s;
    const next = new Set(prev ?? []);
    for (const id of ids) next.add(id);
    return { collapsedGroups: { ...s.collapsedGroups, [scope]: next } };
  }),

  // Meant as a ref callback: React calls it with `null` on unmount,
  // whereby the dashboard header disappears with the side area.
  setListHeaderHost: (el) => set((s) => (s.listHeaderHost === el ? s : { listHeaderHost: el })),
  setDashboardMounted: (areaId, mounted) => set((s) => {
    if (!!s.dashboardMounted[areaId] === mounted) return s;
    const { [areaId]: _was, ...rest } = s.dashboardMounted;
    return { dashboardMounted: mounted ? { ...rest, [areaId]: true } : rest };
  }),
  setListToolsArea: (areaId) => set((s) => (s.listToolsArea === areaId ? s : { listToolsArea: areaId })),
  countPropertiesFrame: (areaId, delta) => set((s) => {
    const count = Math.max(0, (s.propertiesFrames[areaId] ?? 0) + delta);
    return { propertiesFrames: { ...s.propertiesFrames, [areaId]: count } };
  }),
  setEditActions: (areaId, actions) => set((s) => {
    const { [areaId]: _was, ...rest } = s.editActions;
    return { editActions: actions ? { ...rest, [areaId]: actions } : rest };
  }),
  toggleViewLock: () => set((s) => {
    const viewLocked = !s.viewLocked;
    localStorage.setItem(VIEW_LOCKED_KEY, viewLocked ? '1' : '0');
    return { viewLocked };
  }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  setTrashPrefs: (p) => set((s) => ({ trashPrefs: { ...s.trashPrefs, ...p } })),
  setTagEntriesPrefs: (p) => set((s) => ({ tagEntriesPrefs: { ...s.tagEntriesPrefs, ...p } })),
  setCollectionPrefs: (id, p) => set((s) => ({
    collectionPrefs: { ...s.collectionPrefs, [id]: { ...s.collectionPrefs[id], ...p } },
  })),
}));

/** How many `withEditLock` calls are running right now. */
let editLocks = 0;
/** How many have ever begun. */
let editLocksStarted = 0;

/**
 * Counts every lock that has begun. Anyone reading across several awaits (the
 * automatic backup) can tell from it that a Cancel has written in
 * between — even if `editLocked` is off again at the end.
 */
export function editLockEpoch(): number {
  return editLocksStarted;
}

/**
 * Locks editing while `run` writes (`editLocked`): the editing buttons
 * and leaving the page. Counted, not toggled: Cancels in two tabs can
 * overlap — whichever finishes first does not release the other's lock.
 */
export async function withEditLock<T>(run: () => Promise<T>): Promise<T> {
  editLocksStarted++;
  if (++editLocks === 1) useUIStore.setState({ editLocked: true });
  try {
    return await run();
  } finally {
    if (--editLocks === 0) useUIStore.setState({ editLocked: false });
  }
}

/** Does area `areaId` show a properties window (`PropertiesFrame`) right now? */
export const hasPropertiesFrame = (s: UIState, areaId: string): boolean => (s.propertiesFrames[areaId] ?? 0) > 0;
