/**
 * The views (table `views`): pages of sections over the entries, in their
 * order. All are the user's — the four a fresh vault brings included — and
 * all can be renamed, changed and deleted (into the trash), except that
 * the start view cannot go: exactly one view is it, and another has to
 * become start first (`setStartView`). The store also keeps the category
 * IDs in their filters in step with the categories.
 *
 * Create, update, delete and reorder: a failed write puts the state back (or
 * never sets it) and reports through `saveNoticeStore` instead of throwing.
 * Restore and permanent delete throw — the trash and undo handle their errors.
 *
 * Import rule: imports no other store except the leaf `saveNoticeStore`.
 */
import { create } from 'zustand';
import { getDb } from '../lib/db';
import { generateId, nowIso } from '../lib/helpers';
import { fromRow, toInt, type DbRow } from '../lib/row';
import { reportSaveError } from './saveNoticeStore';
import { CATEGORY_CHIP, mapCollectionChips, newSection, startViewOf } from '../lib/views';
import type { View, ViewSection } from '../types';

/** What can be changed on a view besides its place and the start mark. */
export interface ViewPatch {
  name?: string;
  icon?: string;
  color?: string | null;
  description?: string;
  in_rail?: boolean;
  sections?: ViewSection[];
}

interface ViewState {
  /** The active views in their order. */
  savedViews: View[];
  fetchViews: () => Promise<void>;
  /** `null` if it could not be saved. */
  createView: (name: string) => Promise<View | null>;
  /** A copy after the original, under `name`, never the start view. `null` if it could not be saved. */
  duplicateView: (id: string, name: string) => Promise<View | null>;
  updateView: (id: string, patch: ViewPatch) => Promise<void>;
  /** Makes `id` the one start view; the previous one stops being it. */
  setStartView: (id: string) => Promise<void>;
  /** Into the trash — not the start view. `false` if nothing was deleted or it could not be saved. */
  deleteView: (id: string) => Promise<boolean>;
  /** Out of the trash — to the end of the rail, or with `keepPlace` (Undo) where it was. */
  restoreView: (id: string, options?: { keepPlace?: boolean }) => Promise<void>;
  permanentlyDeleteView: (id: string) => Promise<void>;
  /** The new order of the views; `ids` in rail order. */
  reorderViews: (ids: string[]) => Promise<void>;
}

/** The columns a view row is written with, in the order of `INSERT_VIEW`. */
function rowValues(d: View): unknown[] {
  return [d.id, d.name, d.icon, d.color, d.description, toInt(d.in_rail), toInt(d.is_start), d.position,
    JSON.stringify(d.sections), d.created_at, d.updated_at];
}

const INSERT_VIEW = `INSERT INTO views (id, name, icon, color, description, in_rail, is_start, position, sections, created_at, updated_at)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`;

export const useViewStore = create<ViewState>((set, get) => ({
  savedViews: [],

  fetchViews: async () => {
    const db = await getDb();
    const rows = await db.select<DbRow[]>('SELECT * FROM views WHERE deleted_at IS NULL ORDER BY position ASC, id ASC');
    set({ savedViews: rows.map(fromRow.view) });
  },

  createView: async (name) => {
    try {
      const db = await getDb();
      const now = nowIso();
      // After every row.
      const [{ max }] = await db.select<{ max: number | null }[]>('SELECT MAX(position) AS max FROM views');
      const savedView: View = {
        id: generateId(),
        name: name.trim(),
        icon: '',
        color: null,
        description: '',
        in_rail: true,
        is_start: false,
        position: (max ?? 0) + 1,
        sections: [newSection(generateId())],
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };
      await db.execute(INSERT_VIEW, rowValues(savedView));
      // Only after the write: a view that is not in the database must not show.
      set((s) => ({ savedViews: [...s.savedViews, savedView] }));
      return savedView;
    } catch (err) {
      reportSaveError(err, 'views');
      return null;
    }
  },

  duplicateView: async (id, name) => {
    const source = get().savedViews.find((d) => d.id === id);
    if (!source) return null;
    try {
      const db = await getDb();
      const now = nowIso();
      const position = source.position + 1;
      const copy: View = {
        ...source,
        id: generateId(),
        name: name.trim(),
        is_start: false,
        position,
        sections: source.sections.map((section) => ({ ...section, id: generateId() })),
        created_at: now,
        updated_at: now,
      };
      // Room right after the original: everything behind it moves one place on.
      const shifted = get().savedViews.map((d) => (d.position >= position ? { ...d, position: d.position + 1 } : d));
      await db.batch([
        ['UPDATE views SET position = position + 1 WHERE position >= $1', [position]],
        [INSERT_VIEW, rowValues(copy)],
      ]);
      const savedViews = [...shifted, copy].sort((a, b) => a.position - b.position);
      set({ savedViews });
      return copy;
    } catch (err) {
      reportSaveError(err, 'views');
      return null;
    }
  },

  updateView: async (id, patch) => {
    const current = get().savedViews.find((d) => d.id === id);
    if (!current) return;
    const next: View = {
      ...current,
      ...patch,
      name: patch.name !== undefined ? patch.name.trim() : current.name,
      updated_at: nowIso(),
    };
    // First in memory: the page's controls and the toolbar answer at once.
    set((s) => ({ savedViews: s.savedViews.map((d) => (d.id === id ? next : d)) }));
    try {
      const db = await getDb();
      await db.execute(
        'UPDATE views SET name=$1, icon=$2, color=$3, description=$4, in_rail=$5, sections=$6, updated_at=$7 WHERE id=$8',
        [next.name, next.icon, next.color, next.description, toInt(next.in_rail), JSON.stringify(next.sections), next.updated_at, id],
      );
    } catch (err) {
      // Back to what the database still holds — unless a later change has replaced `next` meanwhile.
      set((s) => ({ savedViews: s.savedViews.map((d) => (d === next ? current : d)) }));
      reportSaveError(err, 'views');
    }
  },

  setStartView: async (id) => {
    const before = get().savedViews;
    const target = before.find((d) => d.id === id);
    // Compared with the stored mark, not `startViewOf`: a vault without one gets it here.
    if (!target || target.is_start) return;
    const previous = before.find((d) => d.is_start)?.id;
    const now = nowIso();
    set({ savedViews: before.map((d) => (d.id === id ? { ...d, is_start: true, updated_at: now } : d.is_start ? { ...d, is_start: false, updated_at: now } : d)) });
    try {
      const db = await getDb();
      // In this order: the unique index allows one start view at any moment.
      await db.batch([
        ['UPDATE views SET is_start = 0, updated_at = $1 WHERE is_start = 1', [now]],
        ['UPDATE views SET is_start = 1, updated_at = $1 WHERE id = $2', [now, id]],
      ]);
    } catch (err) {
      // Only the two marks go back: other changes made meanwhile stay.
      const was = new Map(before.filter((d) => d.id === id || d.id === previous).map((d) => [d.id, d]));
      set((s) => ({
        savedViews: s.savedViews.map((d) => {
          const old = was.get(d.id);
          return old ? { ...d, is_start: old.is_start, updated_at: old.updated_at } : d;
        }),
      }));
      reportSaveError(err, 'views');
    }
  },

  deleteView: async (id) => {
    const savedView = get().savedViews.find((d) => d.id === id);
    if (!savedView || savedView.is_start) return false;
    try {
      const db = await getDb();
      const { rowsAffected } = await db.execute('UPDATE views SET deleted_at=$1 WHERE id=$2 AND is_start = 0', [nowIso(), id]);
      // The database refused it (it holds this view as the start view): it stays.
      if (!rowsAffected) return false;
      set((s) => ({ savedViews: s.savedViews.filter((d) => d.id !== id) }));
      return true;
    } catch (err) {
      reportSaveError(err, 'views');
      return false;
    }
  },

  restoreView: async (id, { keepPlace = false } = {}) => {
    const db = await getDb();
    // A view comes back as an ordinary one: the vault has its start view meanwhile.
    if (keepPlace) {
      // Undo right after deleting: its place is still free.
      await db.execute('UPDATE views SET deleted_at=NULL, is_start=0 WHERE id=$1', [id]);
    } else {
      // From the trash, back at the end of the rail: its old place may be taken by now.
      await db.execute(
        'UPDATE views SET deleted_at=NULL, is_start=0, position=(SELECT COALESCE(MAX(position), 0) + 1 FROM views WHERE deleted_at IS NULL) WHERE id=$1',
        [id],
      );
    }
    await get().fetchViews();
  },

  permanentlyDeleteView: async (id) => {
    const db = await getDb();
    // Only from the trash, and never the start view.
    await db.execute('DELETE FROM views WHERE id=$1 AND deleted_at IS NOT NULL AND is_start = 0', [id]);
  },

  reorderViews: async (ids) => {
    const before = get().savedViews;
    const byId = new Map(before.map((d) => [d.id, d]));
    const ordered = ids.map((id) => byId.get(id)).filter((d): d is View => !!d);
    if (ordered.length !== before.length) return;
    const positioned = ordered.map((d, position) => ({ ...d, position }));
    set({ savedViews: positioned });
    try {
      const db = await getDb();
      await db.batch(positioned.map((d) => ['UPDATE views SET position=$1 WHERE id=$2', [d.position, d.id]] as const));
    } catch (err) {
      // Back to the old order — unless a later change has replaced it meanwhile.
      if (get().savedViews === positioned) set({ savedViews: before });
      reportSaveError(err, 'views');
    }
  },
}));

/** A live view by ID — `undefined` if it is deleted or unknown. */
export function viewById(savedViews: readonly View[], id: string | undefined): View | undefined {
  return id === undefined ? undefined : savedViews.find((d) => d.id === id);
}

/**
 * A live view by ID — the start view if there is no ID (`{ type: 'view' }`),
 * or it is deleted or unknown, which is what such a page shows.
 */
export function viewOrStart(savedViews: readonly View[], id: string | undefined): View | undefined {
  return viewById(savedViews, id) ?? startViewOf(savedViews);
}

/**
 * The same change to the loaded views as `reassignCategoryContent` made
 * in the database: category IDs out of the filters (`to` null) or moved to
 * `to`.
 */
export function reassignViewCategoriesInMemory(ids: ReadonlySet<string>, to: string | null): void {
  const moved = (c: string) => (ids.has(c) ? to : c);
  useViewStore.setState((s) => {
    let changed = false;
    const savedViews = s.savedViews.map((d) => {
      let touched = false;
      const sections = d.sections.map((section) => {
        if (section.kind === 'collection') {
          // Its `cat:` chips follow as in the database (`rewriteViewRule`).
          if (!section.filter.some((chip) => chip.startsWith(CATEGORY_CHIP) && ids.has(chip.slice(CATEGORY_CHIP.length)))) return section;
          touched = true;
          return mapCollectionChips(section, { tag: (id) => id, category: moved });
        }
        const categories = section.filter.categories;
        if (!categories?.some((c) => ids.has(c))) return section;
        touched = true;
        const next = [...new Set(categories.map(moved).filter((c): c is string => c !== null))];
        // An empty list stays: the section then shows nothing, as in the database.
        return { ...section, filter: { ...section.filter, categories: next } };
      });
      if (!touched) return d;
      changed = true;
      return { ...d, sections };
    });
    return changed ? { savedViews } : {};
  });
}
