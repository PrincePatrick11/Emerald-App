/**
 * Tab layer of the module registry: view type → what its tab shows.
 *
 * The tab bar knows no kind of view; it asks this table. Each entry is a hook
 * that subscribes to exactly the one record its tab shows — the selectors
 * return the object itself, which only changes when exactly this record
 * changes, so a rename reaches the tab at once while an autosave elsewhere
 * redraws nothing. (A stable getter like `getEntry` would subscribe to
 * nothing: its identity never changes.)
 *
 * A tab mounts the hook keyed by its view's type (`TabTitle` in `tabs/TabItem.tsx`), so a tab whose
 * page changes kind swaps hooks cleanly.
 */
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { entryIcon } from '../../lib/entryIcon';
import { displayTitle } from '../../lib/entryTitle';
import { isImageIcon } from '../../lib/helpers';
import { iconSrc } from '../../lib/icons';
import { definitionLabel, templateLabel } from '../../lib/blocks/blockAttrs';
import { dashboardLabel } from '../../lib/dashboards';
import { AUX_VIEWS, ENTRY_ICON, TASKS_VIEW, type ViewId } from '../../lib/modules';
import { findEntry, useEntryStore } from '../../store/entryStore';
import { useTaskStore } from '../../store/taskStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useBlockDefinitionStore } from '../../store/blockDefinitionStore';
import { useTemplateStore } from '../../store/templateStore';
import { useLexiconStore } from '../../store/lexiconStore';
import { dashboardOrAll, useDashboardStore } from '../../store/dashboardStore';
import DashboardGlyph from '../ui/DashboardGlyph';
import { useStackTitles } from '../views/stack/stackTitles';
import type { ActiveView } from '../../types';

/** What a tab shows of its page. */
export interface TabLabel {
  title: string;
  icon: ReactNode;
  /** The page is being edited — the tab carries a dot. */
  editing: boolean;
}

export type TabLabelHook = (view: ActiveView) => TabLabel;

const ICON_SIZE = 14;

function iconValue(icon: string | null | undefined, fallback: ReactNode): ReactNode {
  if (!icon) return fallback;
  // Not draggable: a native image drag would cancel dragging the tab.
  if (isImageIcon(icon)) return <img src={iconSrc(icon)} alt="" draggable={false} className="h-3.5 w-3.5 rounded-md object-cover" />;
  return <span className="text-sm leading-none">{icon}</span>;
}

/** A view without a record of its own: its name and glyph. */
function plainLabel({ icon: Icon, navLabelKey }: { icon: LucideIcon; navLabelKey: string }): TabLabelHook {
  return (view) => {
    const { t } = useTranslation();
    return { title: t(navLabelKey), icon: <Icon size={ICON_SIZE} />, editing: view.mode === 'edit' };
  };
}

/**
 * A library page (block, template, language): the record's name and icon, the
 * library's while it has none. `alwaysEditing`: blocks and templates have no
 * read view, their page is always a draft — as long as the record still exists
 * (a deleted one falls back to the list).
 */
function libraryLabel<T extends { name: string; icon?: string | null }>(
  meta: { icon: LucideIcon; navLabelKey: string },
  useRecord: (id: string | undefined) => T | undefined,
  label: (t: TFunction, record: T) => string,
  alwaysEditing: boolean,
): TabLabelHook {
  return (view) => {
    const { t } = useTranslation();
    const record = useRecord(view.id);
    const Icon = meta.icon;
    return {
      title: record ? label(t, record) : t(meta.navLabelKey),
      icon: view.id ? iconValue(record?.icon, <Icon size={ICON_SIZE} />) : <Icon size={ICON_SIZE} />,
      editing: view.mode === 'edit' || (alwaysEditing && !!record),
    };
  };
}

const useEntryLabel: TabLabelHook = (view) => {
  const { t } = useTranslation();
  const entry = useEntryStore((s) => (view.id ? findEntry(s.entries, view.id) : undefined));
  const categoryId = entry?.category_id;
  const category = useCategoryStore((s) => (categoryId ? s.categories.find((c) => c.id === categoryId) : undefined));
  return {
    title: displayTitle(t, 'entry', entry?.title),
    icon: entry ? iconValue(entryIcon(entry, category), null) : <ENTRY_ICON size={ICON_SIZE} />,
    editing: view.mode === 'edit',
  };
};

/** A dashboard's list by name, as renamed. A deleted one shows "All entries" — and so does the tab. */
const useDashboardLabel: TabLabelHook = (view) => {
  const { t } = useTranslation();
  const dashboard = useDashboardStore((s) => dashboardOrAll(s.dashboards, view.id ?? 'all'));
  const Icon = AUX_VIEWS.dashboard.icon;
  return {
    title: dashboard ? dashboardLabel(t, dashboard) : t(AUX_VIEWS.dashboard.navLabelKey),
    icon: dashboard ? <DashboardGlyph dashboard={dashboard} size={ICON_SIZE} /> : <Icon size={ICON_SIZE} />,
    editing: view.mode === 'edit',
  };
};

const useTasksLabel: TabLabelHook = (view) => {
  const { t } = useTranslation();
  const task = useTaskStore((s) => (view.id ? s.tasks.find((candidate) => candidate.id === view.id) : undefined));
  const Icon = TASKS_VIEW.icon;
  return {
    title: view.id ? displayTitle(t, 'task', task?.title) : t(TASKS_VIEW.navLabelKey),
    icon: <Icon size={ICON_SIZE} />,
    editing: view.mode === 'edit',
  };
};

/** A stack: the names of its sections, the first two; "Stack" while it has none. */
const useStackLabel: TabLabelHook = (view) => {
  const { t } = useTranslation();
  const titles = useStackTitles(view.id);
  const Icon = AUX_VIEWS.stack.icon;
  const shown = titles.slice(0, 2).join(' · ') + (titles.length > 2 ? ' …' : '');
  return { title: shown || t(AUX_VIEWS.stack.navLabelKey), icon: <Icon size={ICON_SIZE} />, editing: false };
};

export const TAB_LABELS: Record<ViewId, TabLabelHook> = {
  dashboard: useDashboardLabel,
  entry: useEntryLabel,
  tasks: useTasksLabel,
  blocks: libraryLabel(
    AUX_VIEWS.blocks,
    (id) => useBlockDefinitionStore((s) => (id ? s.definitions.find((d) => d.id === id) : undefined)),
    definitionLabel,
    true,
  ),
  templates: libraryLabel(
    AUX_VIEWS.templates,
    (id) => useTemplateStore((s) => (id ? s.templates.find((tpl) => tpl.id === id) : undefined)),
    templateLabel,
    true,
  ),
  lexicon: libraryLabel(
    AUX_VIEWS.lexicon,
    (id) => useLexiconStore((s) => (id ? s.languages.find((l) => l.id === id) : undefined)),
    (_t, language) => language.name,
    false,
  ),
  tags: plainLabel(AUX_VIEWS.tags),
  categories: plainLabel(AUX_VIEWS.categories),
  images: plainLabel(AUX_VIEWS.images),
  symbols: plainLabel(AUX_VIEWS.symbols),
  trash: plainLabel(AUX_VIEWS.trash),
  stack: useStackLabel,
};

/** Should a view type ever slip through unknown: a neutral tab instead of a crash. */
export const FALLBACK_TAB_LABEL: TabLabelHook = () => ({ title: '', icon: <MoreHorizontal size={ICON_SIZE} />, editing: false });
