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
 * The window's state beside the tabs: which panels are open, the list
 * preferences, the edit actions of the open page. What is shown and where
 * one came from is the tabs' business (`tabStore`).
 */
interface UIState {
  /** Persistent like `railOpen` and `leftListOpen` (localStorage). Only what
   *  the user toggles themself is saved — the forced expansion in
   *  `setActiveView` is not. */
  rightSidebarOpen: boolean;
  /** The portal target that the right sidebar provides in list views.
   *  Dashboard portals its complete header (title, actions, toolbar,
   *  filters) into it; `null` means sidebar closed or detail view — then
   *  Dashboard has no header. Invariant: exactly ONE writer (the host div in
   *  RightSidebar's list branch) and exactly one reader at a time (`SidebarPortal`
   *  — from Dashboard or the page of a custom block); MainArea renders
   *  only one view at a time, so never more than one portals.
   *  Deliberately not persisted (DOM node). */
  listHeaderHost: HTMLElement | null;
  /** Whether a `Dashboard` is currently mounted — it registers itself.
   *  RightSidebar provides the portal target based on this, instead of
   *  guessing from `activeView.id`: tasks show their list even with an id (jump target, no
   *  open entry), and the id of a deleted entry makes the entry page
   *  fall back to its dashboard's list. */
  dashboardMounted: boolean;
  editActions: EditActions | null;
  /** A Cancel is writing the entry back right now (`withEditLock`): Done,
   *  Delete and Cancel are locked, and the page cannot be left — a click in between would hit the
   *  view that is being torn down, and the confirmation would apply to it. */
  editLocked: boolean;
  /** The rail on the far left. Persistent (localStorage), like `leftListOpen`. */
  railOpen: boolean;
  leftListOpen: boolean;
  /** "Lock view": the sidebar widths can no longer be
   *  dragged. Persistent (localStorage), like the widths themselves. */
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
  toggleRightSidebar: () => void;
  setListHeaderHost: (el: HTMLElement | null) => void;
  setDashboardMounted: (mounted: boolean) => void;
  setEditActions: (actions: EditActions | null) => void;
  toggleRail: () => void;
  toggleLeftList: () => void;
  toggleViewLock: () => void;
  /** Shows rail, left list and right sidebar again — part of "Reset view". */
  showAllPanels: () => void;
  setSearchQuery: (q: string) => void;
  setTrashPrefs: (p: Partial<ListPrefs>) => void;
  setTagEntriesPrefs: (p: Partial<ListPrefs>) => void;
  setCollectionPrefs: (id: CollectionId, p: Partial<ListPrefs>) => void;
}

const RAIL_OPEN_KEY = 'rail-open';
const LEFT_LIST_OPEN_KEY = 'left-list-open';
const RIGHT_SIDEBAR_OPEN_KEY = 'right-sidebar-open';
const VIEW_LOCKED_KEY = 'view-locked';

/** The three sidebars start open as long as nothing else is saved. */
function loadOpenFlag(key: string): boolean {
  return localStorage.getItem(key) !== '0';
}

function saveOpenFlag(key: string, open: boolean) {
  localStorage.setItem(key, open ? '1' : '0');
}


export const useUIStore = create<UIState>((set) => ({
  // A restored tab in edit mode opens it on top (`tabStore.restoreTabs`).
  rightSidebarOpen: loadOpenFlag(RIGHT_SIDEBAR_OPEN_KEY),
  listHeaderHost: null,
  dashboardMounted: false,
  editActions: null,
  editLocked: false,
  railOpen: loadOpenFlag(RAIL_OPEN_KEY),
  leftListOpen: loadOpenFlag(LEFT_LIST_OPEN_KEY),
  // Unlike the sidebars: off as long as nothing is saved.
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

  toggleRightSidebar: () => set((s) => {
    const rightSidebarOpen = !s.rightSidebarOpen;
    saveOpenFlag(RIGHT_SIDEBAR_OPEN_KEY, rightSidebarOpen);
    return { rightSidebarOpen };
  }),

  // Meant as a ref callback: React calls it with `null` on unmount,
  // whereby the dashboard header disappears with the sidebar.
  setListHeaderHost: (el) => set((s) => (s.listHeaderHost === el ? s : { listHeaderHost: el })),
  setDashboardMounted: (mounted) => set((s) => (s.dashboardMounted === mounted ? s : { dashboardMounted: mounted })),
  setEditActions: (actions) => set({ editActions: actions }),
  toggleRail: () => set((s) => {
    const railOpen = !s.railOpen;
    saveOpenFlag(RAIL_OPEN_KEY, railOpen);
    return { railOpen };
  }),
  toggleLeftList: () => set((s) => {
    const leftListOpen = !s.leftListOpen;
    saveOpenFlag(LEFT_LIST_OPEN_KEY, leftListOpen);
    return { leftListOpen };
  }),
  toggleViewLock: () => set((s) => {
    const viewLocked = !s.viewLocked;
    localStorage.setItem(VIEW_LOCKED_KEY, viewLocked ? '1' : '0');
    return { viewLocked };
  }),
  showAllPanels: () => {
    saveOpenFlag(RAIL_OPEN_KEY, true);
    saveOpenFlag(LEFT_LIST_OPEN_KEY, true);
    saveOpenFlag(RIGHT_SIDEBAR_OPEN_KEY, true);
    set({ railOpen: true, leftListOpen: true, rightSidebarOpen: true });
  },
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
 * Locks editing while `run` writes (`editLocked`): the sidebar's buttons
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
