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
import { MoreHorizontal, type LucideIcon } from '../../lib/emeraldIconSet';
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { entryIcon } from '../../lib/entryIcon';
import { displayTitle } from '../../lib/entryTitle';
import { isImageIcon } from '../../lib/helpers';
import { iconSrc } from '../../lib/icons';
import { definitionLabel, templateLabel } from '../../lib/blocks/blockAttrs';
import { viewLabel } from '../../lib/views';
import { AUX_VIEWS, ENTRY_ICON, TASKS_VIEW, type ViewId } from '../../lib/modules';
import { findEntry, useEntryStore } from '../../store/entryStore';
import { useTaskStore } from '../../store/taskStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useBlockDefinitionStore } from '../../store/blockDefinitionStore';
import { useTemplateStore } from '../../store/templateStore';
import { useLexiconStore } from '../../store/lexiconStore';
import { viewById, viewOrStart, useViewStore } from '../../store/viewStore';
import ViewGlyph from '../ui/ViewGlyph';
import { useBlockDraftStore, useLanguageDraftStore, useTemplateDraftStore, type DraftStore } from '../../store/draftStore';
import { useViewUnsaved } from '../../store/viewEdit';
import { useDraftUnsaved, useEditUnsaved } from '../../hooks/useUnsaved';
import type { ActiveView } from '../../types';

/** What a tab shows of its page. */
export interface TabLabel {
  title: string;
  icon: ReactNode;
  /** The page carries unsaved changes — the tab carries the dot (`UnsavedDot`). */
  unsaved: boolean;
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
  return () => {
    const { t } = useTranslation();
    return { title: t(navLabelKey), icon: <Icon size={ICON_SIZE} />, unsaved: false };
  };
}

/**
 * A library page (block, template, language): the record's name and icon, the
 * library's while it has none. Unsaved while its draft store keeps a draft —
 * as long as the record still exists (a deleted one falls back to the list).
 * `alwaysEditing`: blocks and templates have no read view; a language's draft
 * counts only on its edit page.
 */
function libraryLabel<T extends { name: string; icon?: string | null }, D>(
  meta: { icon: LucideIcon; navLabelKey: string },
  useRecord: (id: string | undefined) => T | undefined,
  label: (t: TFunction, record: T) => string,
  drafts: DraftStore<D>,
  alwaysEditing: boolean,
): TabLabelHook {
  return (view) => {
    const { t } = useTranslation();
    const record = useRecord(view.id);
    const unsaved = useDraftUnsaved(drafts, record && view.id, alwaysEditing || view.mode === 'edit');
    const Icon = meta.icon;
    return {
      title: record ? label(t, record) : t(meta.navLabelKey),
      icon: view.id ? iconValue(record?.icon, <Icon size={ICON_SIZE} />) : <Icon size={ICON_SIZE} />,
      unsaved,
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
    unsaved: useEditUnsaved(view),
  };
};

/** A view's list by name, as renamed. A deleted one shows the start view — and so does the tab. */
const useViewLabel: TabLabelHook = (view) => {
  const { t } = useTranslation();
  const savedView = useViewStore((s) => viewOrStart(s.savedViews, view.id));
  const Icon = AUX_VIEWS.view.icon;
  return {
    title: savedView ? viewLabel(t, savedView) : t(AUX_VIEWS.view.navLabelKey),
    icon: savedView ? <ViewGlyph savedView={savedView} size={ICON_SIZE} /> : <Icon size={ICON_SIZE} />,
    unsaved: false,
  };
};

/** The collection of views, or a view's own page there: its name and glyph, the dot for changes since the page opened. */
const useViewsLabel: TabLabelHook = (view) => {
  const { t } = useTranslation();
  const savedView = useViewStore((s) => viewById(s.savedViews, view.id));
  const unsaved = useViewUnsaved(view.id);
  const Icon = AUX_VIEWS.views.icon;
  return {
    title: savedView ? viewLabel(t, savedView) : t(AUX_VIEWS.views.navLabelKey),
    icon: savedView ? <ViewGlyph savedView={savedView} size={ICON_SIZE} /> : <Icon size={ICON_SIZE} />,
    unsaved,
  };
};

const useTasksLabel: TabLabelHook = (view) => {
  const { t } = useTranslation();
  const task = useTaskStore((s) => (view.id ? s.tasks.find((candidate) => candidate.id === view.id) : undefined));
  const Icon = TASKS_VIEW.icon;
  return {
    title: task ? displayTitle(t, 'task', task.title) : t(TASKS_VIEW.navLabelKey),
    icon: <Icon size={ICON_SIZE} />,
    unsaved: useEditUnsaved(view),
  };
};

export const TAB_LABELS: Record<ViewId, TabLabelHook> = {
  view: useViewLabel,
  views: useViewsLabel,
  entry: useEntryLabel,
  tasks: useTasksLabel,
  blocks: libraryLabel(
    AUX_VIEWS.blocks,
    (id) => useBlockDefinitionStore((s) => (id ? s.definitions.find((d) => d.id === id) : undefined)),
    definitionLabel,
    useBlockDraftStore,
    true,
  ),
  templates: libraryLabel(
    AUX_VIEWS.templates,
    (id) => useTemplateStore((s) => (id ? s.templates.find((tpl) => tpl.id === id) : undefined)),
    templateLabel,
    useTemplateDraftStore,
    true,
  ),
  lexicon: libraryLabel(
    AUX_VIEWS.lexicon,
    (id) => useLexiconStore((s) => (id ? s.languages.find((l) => l.id === id) : undefined)),
    (_t, language) => language.name,
    useLanguageDraftStore,
    false,
  ),
  entries: plainLabel(AUX_VIEWS.entries),
  tags: plainLabel(AUX_VIEWS.tags),
  categories: plainLabel(AUX_VIEWS.categories),
  images: plainLabel(AUX_VIEWS.images),
  symbols: plainLabel(AUX_VIEWS.symbols),
  trash: plainLabel(AUX_VIEWS.trash),
};

/** Should a view type ever slip through unknown: a neutral tab instead of a crash. */
export const FALLBACK_TAB_LABEL: TabLabelHook = () => ({ title: '', icon: <MoreHorizontal size={ICON_SIZE} />, unsaved: false });

function LabelOf({ view, children }: { view: ActiveView; children: (label: TabLabel) => ReactNode }) {
  return <>{children((TAB_LABELS[view.type] ?? FALLBACK_TAB_LABEL)(view))}</>;
}

/**
 * The label of `view` — title, icon, the dot for unsaved changes — handed to `children`, for
 * whatever shows a page the way its tab does (a folded area's rail button, a
 * window naming its area). Keyed by the view's type inside, so a page that
 * changes kind swaps the label hook cleanly.
 */
export function TabLabelOf({ view, children }: { view: ActiveView; children: (label: TabLabel) => ReactNode }) {
  return <LabelOf key={view.type} view={view}>{children}</LabelOf>;
}
