import { useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { useTranslation } from 'react-i18next';
import { lookupCategory } from '../../lib/categories';
import { DEFAULT_VIEW_ICON, TASKS_VIEW } from '../../lib/modules';
import { viewDateField, viewSort, entryDateOf, sortModeOf, viewLabel, mainSection, showsEverything } from '../../lib/views';
import { sortItems } from '../../lib/sortItems';
import { displayTitle } from '../../lib/entryTitle';
import { createEntryIn, createItem } from '../../lib/createItem';
import { CheckSquare, Square, Pencil, Plus, Trash2 } from '../../lib/emeraldIconSet';
import { openInMain, openInMainNewTab, useActiveView } from '../../store/tabStore';
import { setSideView, useSideView } from '../../store/layoutStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useEntryStore } from '../../store/entryStore';
import { useViewEntries } from '../../hooks/useViewEntries';
import { useViewPrefs } from '../../hooks/useViewPrefs';
import { viewOrStart, useViewStore } from '../../store/viewStore';
import { useTaskStore, useOpenTaskStore } from '../../store/taskStore';
import { useCategoryStore } from '../../store/categoryStore';
import { deleteTaskWithUndo } from '../../store/entryActions';
import { setDragItem } from '../../lib/dragState';
import { isImageIcon } from '../../lib/helpers';
import { iconSrc } from '../../lib/icons';
import type { ActiveView, Entry, Task, View } from '../../types';
import EntryListTab, { type EntryListTabProps } from '../ui/EntryListTab';
import ViewHeader, { HeaderMenuButton } from '../ui/ViewHeader';
import { MenuChoice, SortOptions } from '../ui/ListToolbar';
import ViewGlyph from '../ui/ViewGlyph';
import ContextMenu from '../ui/ContextMenu';
import { viewMenuActions, viewMenuPlace, type ViewMenuPlace } from './viewMenu';
import { useEntryRows } from '../../hooks/useEntryRows';
import { useAgeDate } from '../../hooks/useAgeDate';
import { useBlockSortLabel, useValueCatalog } from '../views/SectionValueRules';

/** How many values of an entry's info line the narrow left list shows. */
const LEFT_LIST_INFO_MAX = 2;

/**
 * The left side area: one view at a time — a view's entries (the start view
 * while none is chosen) or the tasks — under a compact head that switches it (the area's `view` in
 * the layout), creates in it and sorts it; the search and the list below.
 * Fixed, without tabs; the layout keeps the view like any area's, so the bar
 * can become a full area later without a new model.
 */
export default function LeftSidebarEntryList() {
  const sideView = useSideView();
  // Re-rendered per vault: "Show more" starts again at the limit there.
  const vaultId = useSettingsStore((s) => s.vaultId);
  const showsTasks = sideView.type === 'tasks';
  // A view that is gone shows the start view; until the views are loaded there is none.
  const savedView = useViewStore((s) => (showsTasks ? undefined : viewOrStart(s.savedViews, sideView.id)));

  // `flex-1 min-w-0`: the list fills the column and shrinks with it —
  // without `min-w-0` it would stay as wide as its longest title and run
  // under the sheet when narrowed.
  return (
    <div className="flex flex-col h-full flex-1 min-w-0">
      <SideHeader showsTasks={showsTasks} savedView={savedView} />
      {/* The rest of the column: the list's own `h-full` would otherwise add the head's height and push the column out of the bar. */}
      <div className="flex-1 min-h-0">
        <ActiveList key={`${vaultId}:${showsTasks ? 'tasks' : savedView?.id ?? ''}`} showsTasks={showsTasks} savedView={savedView} />
      </div>
    </div>
  );
}

/** The head of the side area: the view switch, the view's sorting, New. */
function SideHeader({ showsTasks, savedView }: { showsTasks: boolean; savedView: View | undefined }) {
  const { t } = useTranslation();
  const savedViews = useViewStore((s) => s.savedViews);
  const dateField = viewDateField(savedView && mainSection(savedView));
  const [{ sort }, setPrefs] = useViewPrefs(savedView, dateField);
  const blockSort = useBlockSortLabel(savedView && mainSection(savedView)?.sort);
  const TasksIcon = TASKS_VIEW.icon;
  // A view of collections only has no entries to sort or to make.
  const hasEntries = !!savedView && !!mainSection(savedView);
  // The views in their order, then the tasks — every view, also those without a rail button.
  const choices = savedViews;
  const pick = (next: ActiveView, close: () => void) => { setSideView(next); close(); };
  // A view's own menu, on right-clicking its row in the switch — as on its rail button.
  const [menu, setMenu] = useState<({ view: View } & ViewMenuPlace) | null>(null);

  const onNew = () => {
    const created = showsTasks ? createItem('tasks') : savedView ? createEntryIn(savedView.id) : null;
    created?.catch((e: unknown) => console.error('[LeftSidebar] creating failed:', e));
  };

  return (
    <>
      <ViewHeader
        variant="side"
        lead={(
          <HeaderMenuButton
            icon={showsTasks ? <TasksIcon size={14} /> : savedView ? <ViewGlyph savedView={savedView} size={14} /> : <DEFAULT_VIEW_ICON size={14} />}
            label={t('viewHeader.switchView')}
            text={showsTasks ? t('nav.tasks') : savedView ? viewLabel(t, savedView) : t('views.view')}
            wide
          >
            {(close) => (
              <>
                {choices.map((d) => (
                  <MenuChoice
                    key={d.id}
                    icon={<ViewGlyph savedView={d} size={14} />}
                    label={viewLabel(t, d)}
                    checked={!showsTasks && savedView?.id === d.id}
                    onPick={() => pick({ type: 'view', id: d.id }, close)}
                    onContextMenu={(event) => {
                      // Placed before the switch closes and takes the row with it.
                      const place = viewMenuPlace(event);
                      close();
                      setMenu({ view: d, ...place });
                    }}
                  />
                ))}
                <MenuChoice
                  icon={<TasksIcon size={14} className="flex-shrink-0" />}
                  label={t('nav.tasks')}
                  checked={showsTasks}
                  onPick={() => pick({ type: 'tasks' }, close)}
                />
              </>
            )}
          </HeaderMenuButton>
        )}
        sort={!showsTasks && hasEntries && (
          <SortOptions sort={sort} onSort={(s) => setPrefs({ sort: s })} sortDate={dateField} otherSort={blockSort} />
        )}
        extraActions={showsTasks || hasEntries ? [{
          label: showsTasks ? t('tasks.newTask') : t('views.newEntry'),
          icon: <Plus size={14} />,
          onClick: onNew,
        }] : []}
      />
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} actions={viewMenuActions(t, menu.view)} focusFirst={menu.keyboard} onClose={() => setMenu(null)} />
      )}
    </>
  );
}

function ActiveList({ showsTasks, savedView }: { showsTasks: boolean; savedView: View | undefined }) {
  const { offers } = useValueCatalog();
  if (showsTasks) return <TasksList />;
  if (!savedView) return null;
  // A view without a filter shows the tasks beside the entries, by the same date.
  if (showsEverything(mainSection(savedView), offers)) return <AllList savedView={savedView} />;
  return <ViewList id={savedView.id} />;
}

// ── All ──────────────────────────────────────────────────────────────────────
// One flat, type-erased row per entry and task, in the order of a view without a filter,
// so the combined list reuses each list's real handlers (duplicate,
// delete-with-undo, rename) instead of copying them. EntryListTab<T> is
// single-typed, so the erasure has to happen somewhere; the closures below
// are that seam. Two config fields cannot
// survive it and are dropped on purpose: renderRow (only Tasks has one — in
// "All" its rows fall back to the plain icon/title layout), plus emptyMessage,
// which "All" answers for itself.

/** A list's config, type-erased: its functions only get items of
 *  the same config back (`AllRow.item`), so the casts in `toAllRows` are
 *  safe. */
interface AllSource {
  kindLabel: (item: unknown) => string;
  cfg: EntryListTabProps<unknown>;
}

/** Deliberately lean: the list only computes title, date and icon for the
 *  rows it actually draws — with thousands of entries this would otherwise be
 *  the whole list on every click (new `activeView`). */
interface AllRow {
  id: string;
  sortDate: string;
  item: unknown;
  src: AllSource;
}

function toAllRows<T>(
  prefix: string,
  kindLabel: (item: T) => string,
  cfg: EntryListTabProps<T>,
  getSortDate: (item: T) => string,
): AllRow[] {
  const src: AllSource = { kindLabel: kindLabel as (item: unknown) => string, cfg: cfg as unknown as EntryListTabProps<unknown> };
  return cfg.items.map((item) => ({ id: `${prefix}:${cfg.getId(item)}`, sortDate: getSortDate(item), item, src }));
}

function AllList({ savedView }: { savedView: View }) {
  const { t } = useTranslation();
  // In the order of the view; tasks by the same date.
  const sort = viewSort(mainSection(savedView));
  const dateField = viewDateField({ sort });
  // A sort by a block value: the entries as the view sorts them, and the tasks
  // — which have no block values — after them, as an entry without the value.
  const byValue = sort.by === 'block';
  const storeEntries = useEntryStore((s) => s.entries);
  const sortedEntries = useViewEntries(byValue ? savedView.id : undefined);
  const entryConfig = useEntriesConfig(byValue ? sortedEntries : storeEntries, savedView.id);
  const tasks = useTasksConfig();
  const ageDate = useAgeDate();

  const sortKeys = {
    date: (r: AllRow) => r.sortDate,
    // The stored title, like the view: an untitled one sorts as empty, not as "Untitled …".
    title: (r: AllRow) => (r.src.cfg.getEditTitle ?? r.src.cfg.getTitle)(r.item),
  };
  // An entry is labelled by its category (in its own subtitle), a task as a task.
  const entryRows = toAllRows('entry', () => '', entryConfig, (e) => entryDateOf(e, dateField));
  const taskRows = toAllRows('task', () => t('nav.tasks'), tasks, (task) => entryDateOf(task, dateField));
  const allRows = byValue
    ? [...entryRows, ...sortItems(taskRows, 'date_desc', sortKeys)]
    : sortItems([...entryRows, ...taskRows], sortModeOf(sort), sortKeys);

  return (
    <EntryListTab
      items={allRows}
      getId={(r) => r.id}
      getTitle={(r) => r.src.cfg.getTitle(r.item)}
      getEditTitle={(r) => (r.src.cfg.getEditTitle ?? r.src.cfg.getTitle)(r.item)}
      // The date the view sorts by, the same for entries and tasks; the second
      // line is the list's own subtitle, the task label is what "All" adds on top.
      getDate={(r) => ageDate(r.sortDate)}
      getSubtitle={(r) => [r.src.kindLabel(r.item), r.src.cfg.getSubtitle?.(r.item)].filter(Boolean).join(' · ')}
      getInfo={(r) => r.src.cfg.getInfo?.(r.item)}
      getIcon={(r) => r.src.cfg.getIcon?.(r.item)}
      isActive={(r) => r.src.cfg.isActive?.(r.item) ?? false}
      onOpen={(r) => r.src.cfg.onOpen?.(r.item)}
      onOpenNewTab={(r) => r.src.cfg.onOpenNewTab?.(r.item)}
      onDragStart={(r) => r.src.cfg.onDragStart?.(r.item)}
      onRename={(r, title) => r.src.cfg.onRename(r.item, title)}
      contextMenuActions={(r, startRename) => r.src.cfg.contextMenuActions(r.item, startRename)}
      emptyMessage={t('sidebar.allEmpty')}
    />
  );
}

// ── Entries ──────────────────────────────────────────────────────────────────
/**
 * One config for every list of entries: each entry as the shared entry row
 * (`useEntryRows`), in the order and with the date of the view
 * `viewId`. It opens on the entry page inside that view.
 */
function useEntriesConfig(entries: readonly Entry[], viewId: string): EntryListTabProps<Entry> {
  const { t } = useTranslation();
  const activeView = useActiveView();
  const sort = viewSort(useViewStore((s) => { const d = viewOrStart(s.savedViews, viewId); return d && mainSection(d); }));
  const dateField = viewDateField({ sort });
  const rows = useEntryRows({ viewId, dateField });
  const ageDate = useAgeDate();

  return {
    // In the view's own order: the same list as in the main area.
    items: sortItems(entries, sortModeOf(sort), { date: rows.date }),
    getId: (e) => e.id,
    getTitle: rows.title,
    getEditTitle: rows.editTitle,
    // The date the view sorts by, at the right of the title; the second line is
    // the category, then the short info line — the first two values only (views show them all).
    getDate: (e) => ageDate(rows.date(e)),
    getSubtitle: rows.listCategory,
    getInfo: (e) => rows.info(e, 'short').slice(0, LEFT_LIST_INFO_MAX),
    getIcon: (e) => {
      const icon = rows.icon(e);
      return isImageIcon(icon)
        ? <img src={iconSrc(icon)} alt="" className="w-4 h-4 object-cover rounded-md flex-shrink-0" />
        : <span className="text-base leading-none flex-shrink-0">{icon}</span>;
    },
    isActive: (e) => activeView.type === 'entry' && activeView.id === e.id,
    onOpen: (e) => openInMain(rows.view(e)),
    onOpenNewTab: (e) => openInMainNewTab(rows.view(e)),
    onDragStart: rows.dragStart,
    onRename: rows.rename,
    contextMenuActions: rows.actions,
    emptyMessage: t('sidebar.viewEmpty'),
  };
}

/** The entries of one view; they open inside it. */
function ViewList({ id }: { id: string }) {
  return <EntryListTab {...useEntriesConfig(useViewEntries(id), id)} />;
}

// ── Tasks ────────────────────────────────────────────────────────────────────
function useTasksConfig(): EntryListTabProps<Task> {
  const { t } = useTranslation();
  const { tasks, updateTask, toggleComplete } = useTaskStore(
    useShallow((s) => ({ tasks: s.tasks, updateTask: s.updateTask, toggleComplete: s.toggleComplete }))
  );
  const categories = useCategoryStore((s) => s.categories);

  const openTaskId = useOpenTaskStore((s) => s.id);

  const catById = Object.fromEntries(categories.map((c) => [c.id, c]));

  /** Tasks have no page of their own; the id makes `TasksView` scroll to the
   *  row and open the task in its dialog. */
  const openTask = (id: string) => openInMain({ type: 'tasks', id });

  // One payload for both drag spots (default config for the "All" tab and
  // the hand grip in renderRow below), so they do not drift apart.
  const taskDragItem = (task: Task) =>
    setDragItem({ id: task.id, targetKind: 'task', label: displayTitle(t, 'task', task.title), category: lookupCategory(catById, task.category_id)?.emoji });

  const ageDate = useAgeDate();

  const categoryNameOf = (task: (typeof tasks)[number]) => lookupCategory(catById, task.category_id)?.name ?? '';

  const sorted = tasks.slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  // The checkbox needs to be clickable independently of the title, so the row
  // content is custom — search bar, empty-state and the context menu
  // popup itself still come from EntryListTab. getIcon/getSubtitle/onOpen go
  // unused behind renderRow here, but let the "All" tab render tasks plainly.
  return {
    items: sorted,
    getId: (task) => task.id,
    getTitle: (task) => displayTitle(t, 'task', task.title),
    getEditTitle: (task) => task.title,
    getSubtitle: categoryNameOf,
    getIcon: (task) => (task.completed
      ? <CheckSquare size={14} className="flex-shrink-0 text-subtle" />
      : <Square size={14} className="flex-shrink-0 text-subtle" />),
    isActive: (task) => task.id === openTaskId,
    onOpen: (task) => openTask(task.id),
    onDragStart: taskDragItem,
    onRename: (task, title) => updateTask(task.id, { title }),
    contextMenuActions: (task, startRename) => [
      { label: t('contextMenu.rename'), icon: <Pencil size={12} />, onClick: startRename },
      { label: t('contextMenu.delete'), icon: <Trash2 size={12} />, onClick: () => void deleteTaskWithUndo(task.id), danger: true },
    ],
    emptyMessage: t('sidebar.tasksEmpty'),
    renderRow: ({ item: task, isActive, isRenaming, renameValue, setRenameValue, commitRename, cancelRename, openCtxMenu }) => {
      const categoryName = categoryNameOf(task);

      if (isRenaming) {
        return (
          <div className={`sidebar-item ${isActive ? 'active' : ''}`}>
            <CheckSquare size={14} className="flex-shrink-0 text-subtle" />
            <div className="flex-1 min-w-0">
              <input
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') cancelRename(); }}
                className="w-full bg-transparent text-sm text-soft outline-none selectable truncate"
              />
              {categoryName && <div className="entry-list-sub text-xs">{categoryName}</div>}
            </div>
          </div>
        );
      }

      return (
        <div onContextMenu={openCtxMenu} className={`sidebar-item w-full text-left ${isActive ? 'active' : ''}`}>
          <button
            // Like the checkbox in the tasks view: with subtasks.
            onClick={(e) => { e.stopPropagation(); toggleComplete(task.id); }}
            className="flex-shrink-0 text-subtle hover:text-raise"
            title={task.completed ? t('tasks.markActive') : t('tasks.markCompleted')}
          >
            {task.completed ? <CheckSquare size={14} /> : <Square size={14} />}
          </button>
          <button
            // renderRow bypasses EntryListTabs' central drag wiring, hence
            // the same pointerdown handler here as there: it only sets the drag
            // channel, the click to open still fires normally. The channel
            // is only cleared by the pointerup of a mounted text editor host — after
            // a mere click the value stays around without consequence.
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              taskDragItem(task);
            }}
            onClick={() => openTask(task.id)}
            className="flex-1 min-w-0 text-left cursor-grab active:cursor-grabbing"
          >
            <div className="flex items-baseline gap-2">
              <div className={`entry-list-title truncate flex-1 min-w-0 ${task.completed ? 'line-through text-subtle' : ''}`}>{displayTitle(t, 'task', task.title)}</div>
              <span className="entry-list-when text-xs">{ageDate(task.updated_at)}</span>
            </div>
            {categoryName && <div className="entry-list-sub text-xs truncate">{categoryName}</div>}
          </button>
        </div>
      );
    },
  };
}

function TasksList() {
  return <EntryListTab {...useTasksConfig()} />;
}
