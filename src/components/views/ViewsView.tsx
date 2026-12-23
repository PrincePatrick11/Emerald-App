import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Reorder, useDragControls } from 'framer-motion';
import {
  Files, GripVertical, Home, MoreHorizontal, PanelLeft, Palette, Plus, SlidersHorizontal, Smile, Trash2, X,
} from '../../lib/emeraldIconSet';
import { useViewStore, viewById } from '../../store/viewStore';
import { createViewAndOpen, deleteViewWithUndo, discardNewView, discardViewEdits, holdViewEdit } from '../../store/viewActions';
import { beginViewEdit, cancelViewEdit, endViewEdit, useViewEditStore, useViewUnsaved, viewCancels } from '../../store/viewEdit';
import { useCategoryStore } from '../../store/categoryStore';
import { useUndoStore } from '../../store/undoStore';
import { useTagStore } from '../../store/tagStore';
import { useDeviceStore, useThemeBase } from '../../store/deviceStore';
import { useNewItemArea, useOwnView, useShowHere } from '../layout/areas/AreaContext';
import { viewPageActions } from '../layout/viewMenu';
import { useCollapsedSet } from '../../hooks/useCollapsedSet';
import { useOpenInNewTabAction } from '../../hooks/useOpenInNewTabAction';
import { useShrunkIcon } from '../../hooks/useShrunkIcon';
import { AUX_VIEWS, TASKS_VIEW } from '../../lib/modules';
import { REORDER_SPRING } from '../../lib/motion';
import { generateId } from '../../lib/helpers';
import { registerPendingAdd } from '../../lib/pendingAdds';
import { categoryLabel } from '../../lib/categories';
import { tabColorById, tabColorLabel, tabColorSwatches } from '../../lib/tabColors';
import {
  activeConditions, isCompositePage, newCollectionSection, newSection, ruleAlive, viewCategoryIds, viewLabel, withSection,
} from '../../lib/views';
import CollectionList, { useCollectionState } from './CollectionList';
import { SectionConditions, SectionSortSelect, useSortLabel, useValueCatalog } from './SectionValueRules';
import { useSectionEntries } from '../../hooks/useViewEntries';
import { useSectionLabel } from './SectionPage';
import { CollectionSectionFilter } from './SectionCollections';
import CollapseChevron from '../ui/CollapseChevron';
import CollapsibleGroupHeader from '../ui/CollapsibleGroupHeader';
import LibraryPageFrame from '../ui/LibraryPageFrame';
import ContextMenu, { type ContextMenuEntry } from '../ui/ContextMenu';
import ColorSwatches from '../ui/ColorSwatches';
import SegmentedControl from '../ui/SegmentedControl';
import TagInput from '../ui/TagInput';
import { CHIP_CLASS } from '../ui/ChipLine';
import ViewGlyph, { useViewColor } from '../ui/ViewGlyph';
import { Switch } from '../ui/Switch';
import PageHead, { HeadToggleChip, PageHeadIcon, PageHeadSub, PageHeadTitle } from '../ui/PageHead';
import { EditActionButtons } from '../ui/EditActions';
import { PropertiesSection } from '../sidebar/fields/EntryReadSections';
import { SidebarPropertyRow } from '../sidebar/fields/SidebarSection';
import type { CollectionSection, EntrySection, View, ViewDisplay, ViewSection } from '../../types';

/**
 * The rail view "Views", built like "Templates": the collection of views in
 * the shared scaffold, grouped into those in the rail and the rest, the
 * start view marked. A click opens the view as a page of its own
 * (`{ type: 'views', id }`), where it is built; "Open" shows it
 * (`{ type: 'view', id }`). Every change saves at once.
 */
export default function ViewsView() {
  const activeView = useOwnView();
  // An id without a view (deleted, another vault in the remembered tab) falls back to the list.
  const selected = useViewStore((s) => viewById(s.savedViews, activeView.id));
  return selected ? <ViewEditor key={selected.id} savedView={selected} /> : <ViewList />;
}

// ── The collection ───────────────────────────────────────────────────────────

/** The look's words for a section's display. */
const DISPLAY_LABEL_KEYS: Record<ViewDisplay['view'], string> = {
  list: 'listView.list',
  cards: 'listView.cards',
  cards_wide: 'listView.cardsWide',
  timeline: 'listView.timeline',
};

/** A view's row in the collection: what it shows in a few words — look, order, categories. */
function useSummary(): (savedView: View) => string {
  const { t } = useTranslation();
  const sectionSummary = useSectionSummary();
  return (savedView) => (isCompositePage(savedView)
    ? t('views.sectionCount', { count: savedView.sections.length })
    : sectionSummary(savedView.sections[0]));
}

/** A section in a few words: look, order, categories, conditions — or the collection's look. */
function useSectionSummary(): (section: ViewSection) => string {
  const { t } = useTranslation();
  const categories = useCategoryStore((s) => s.categories);
  const sortLabel = useSortLabel();
  const { offers } = useValueCatalog();
  return (section) => {
    if (section.kind === 'collection') {
      const parts = [t(`nav.${section.collection}`), t(section.view === 'cards' ? 'listView.cards' : 'listView.list')];
      if (section.collection === 'tasks' && section.openOnly) parts.push(t('views.openOnly'));
      return parts.join(' · ');
    }
    const names = (section.filter.categories ?? [])
      .map((id) => categories.find((c) => c.id === id))
      .filter((c) => !!c)
      .map((c) => categoryLabel(t, c));
    const parts = [t(DISPLAY_LABEL_KEYS[section.display.view]), sortLabel(section.sort)];
    if (names.length) parts.push(names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', '));
    // Only conditions that filter: one still waiting for its value is no filter.
    const conditions = activeConditions(section.filter, offers).length;
    if (conditions) parts.push(t('views.conditions.count', { count: conditions }));
    return parts.join(' · ');
  };
}

/** The mark of the start view in its row. */
function StartBadge() {
  const { t } = useTranslation();
  return <span className={`${CHIP_CLASS} view-start-badge flex-shrink-0`}>{t('views.startBadge')}</span>;
}

/** The views as a collection: in the rail's order, grouped "In the rail" / "More". */
function ViewList() {
  const { t } = useTranslation();
  const savedViews = useViewStore((s) => s.savedViews);
  const categories = useCategoryStore((s) => s.categories);
  const state = useCollectionState('views');
  const openInNewTabAction = useOpenInNewTabAction();
  const summary = useSummary();
  const { isCollapsed, toggle } = useCollapsedSet('views');
  const newItemArea = useNewItemArea();
  const create = () => void createViewAndOpen({ areaId: newItemArea() });

  // The categories some view filters by: one filter chip each.
  const usedCategories = categories.filter((c) => savedViews.some((d) => viewCategoryIds(d).includes(c.id)));

  return (
    <CollectionList<View>
      state={state}
      title={t('nav.views')}
      primaryAction={{ label: t('views.newView'), onClick: create }}
      items={savedViews}
      itemKey={(d) => d.id}
      itemTitle={(d) => viewLabel(t, d)}
      itemDate={(d) => d.updated_at}
      noTimeline
      manualOrder
      filter={{
        label: t('nav.categories'),
        chips: usedCategories.map((c) => ({
          value: c.id, label: categoryLabel(t, c), emoji: c.emoji, test: (d: View) => viewCategoryIds(d).includes(c.id),
        })),
      }}
      groupItems={(items) => [
        { key: 'rail', label: t('views.groupRail'), items: items.filter((d) => d.in_rail) },
        { key: 'more', label: t('views.groupMore'), items: items.filter((d) => !d.in_rail) },
      ]}
      renderGroupHeader={(group) => (
        <CollapsibleGroupHeader
          label={group.label}
          collapsed={isCollapsed(group.key!)}
          onToggleCollapse={() => toggle(group.key!)}
        />
      )}
      isGroupCollapsed={(group) => isCollapsed(group.key!)}
      describe={(d) => ({
        icon: <ViewGlyph savedView={d} size={14} />,
        cardIcon: <ViewGlyph savedView={d} size={20} />,
        title: viewLabel(t, d),
        meta: summary(d),
        trailing: d.is_start && <StartBadge />,
        view: { type: 'views', id: d.id },
      })}
      contextActions={(d) => [openInNewTabAction({ type: 'views', id: d.id }), ...viewPageActions(t, d)]}
      emptyState={{
        icon: AUX_VIEWS.views.icon,
        title: t('emptyState.views.title'),
        description: t('emptyState.views.description'),
        actionLabel: t('views.newView'),
        onAction: create,
      }}
    />
  );
}

// ── A view's page ────────────────────────────────────────────────────────────

/**
 * A text the page saves while typing: kept here, written a moment after the
 * last key, when the page goes, before the view is copied or deleted
 * (`holdViewEdit`), and before the app closes (`registerPendingAdd`) — so a name is not one write per letter. Only what was
 * typed here and is not written yet goes out: a page open twice never
 * writes an older text over a newer one, and its field follows a text saved
 * elsewhere (Cancel in another area) while nothing typed here is pending.
 * Cancel drops what is pending (`discardViewEdits`).
 */
function useSavedText(viewId: string, stored: string, save: (value: string) => Promise<unknown> | undefined): [string, (value: string) => void] {
  const [value, setValue] = useState(stored);
  const pending = useRef<string | null>(null);
  /** What this field wrote last: saved trimmed, it must not take the space just typed. */
  const written = useRef<string | null>(null);
  const storedRef = useRef(stored);
  storedRef.current = stored;
  const saveRef = useRef(save);
  saveRef.current = save;
  const flush = useCallback(() => {
    if (pending.current === null) return;
    const next = pending.current;
    pending.current = null;
    written.current = next;
    return saveRef.current(next);
  }, []);
  const type = useCallback((next: string) => {
    pending.current = next;
    setValue(next);
  }, []);
  useEffect(() => {
    if (pending.current === null) return;
    const timer = window.setTimeout(() => void flush(), 400);
    return () => window.clearTimeout(timer);
  }, [value, flush]);
  useEffect(() => {
    if (pending.current !== null || written.current?.trim() === stored.trim()) return;
    written.current = null;
    setValue(stored);
  }, [stored]);
  useEffect(() => {
    const discard = () => {
      if (pending.current === null) return;
      pending.current = null;
      setValue(storedRef.current);
    };
    const release = holdViewEdit(viewId, { flush, discard });
    const unregister = registerPendingAdd(async () => { await flush(); });
    return () => { release(); unregister(); void flush(); };
  }, [viewId, flush]);
  return [value, type];
}

/**
 * A view's page (`LibraryPageFrame`, like a template): its head (`ViewHead`)
 * — icon and colour, name, rail and start view — and below it its sections:
 * which entries, in which order, in which look. The properties window only
 * shows. Every change is saved at once, like an entry being edited: the page
 * keeps how the view was when it opened (`viewEdit`), and the head row has
 * what a template's has — "Done" keeps the changes and shows the view, Cancel
 * puts the view back as it was — one just made goes for good — and returns to
 * the collection, the bin deletes it (not the start view); duplicating is in
 * the collection's right-click menu. Changes since the page opened show as the dot for unsaved changes
 * (`UnsavedDot`).
 */
function ViewEditor({ savedView }: { savedView: View }) {
  const { t } = useTranslation();
  const setActiveView = useShowHere();
  const updateView = useViewStore((s) => s.updateView);
  const [name, setName] = useSavedText(savedView.id, savedView.name, (next) => updateView(savedView.id, { name: next }));
  const unsaved = useViewUnsaved(savedView.id);
  // Opened, or still shown when another area's Done or Cancel ended the
  // baseline: a new one from what is saved now.
  const hasBaseline = useViewEditStore((s) => savedView.id in s.baselines);
  useEffect(() => { if (!hasBaseline) beginViewEdit(savedView.id); }, [savedView.id, hasBaseline]);

  const done = () => {
    endViewEdit(savedView.id);
    setActiveView({ type: 'view', id: savedView.id });
  };
  const cancel = async () => {
    discardViewEdits(savedView.id);
    const isNew = useViewEditStore.getState().baselines[savedView.id]?.isNew;
    // Not saved: the page stays, the notice says why.
    if (!(await cancelViewEdit(savedView.id))) return;
    if (isNew) await discardNewView(savedView.id);
    else setActiveView({ type: 'views' });
  };

  return (
    <LibraryPageFrame
      backLabel={t('nav.views')}
      onBack={() => setActiveView({ type: 'views' })}
      head={<ViewHead savedView={savedView} name={name} onNameChange={setName} />}
      actions={(
        <EditActionButtons
          onDone={done}
          doneTitle={t('views.openHint')}
          onDelete={() => void deleteViewWithUndo(savedView.id)}
          deleteBlocked={savedView.is_start ? t('views.startNoDelete') : undefined}
          onCancel={() => void cancel()}
          unsaved={unsaved}
        />
      )}
      sections={[{ id: 'general', icon: SlidersHorizontal, label: t('properties.general'), content: <ViewProperties savedView={savedView} /> }]}
    >
      <ViewSections savedView={savedView} />
    </LibraryPageFrame>
  );
}

/** The properties window of a view's page: only shown, everything is changed in the head. */
function ViewProperties({ savedView }: { savedView: View }) {
  const { t } = useTranslation();
  const palette = useDeviceStore((s) => s.settings.tabColors);
  const fill = useViewColor(savedView.color);
  const def = tabColorById(savedView.color, palette);
  const onOff = (on: boolean) => t(on ? 'properties.on' : 'properties.off');
  return (
    <PropertiesSection>
      <SidebarPropertyRow icon={<Smile size={14} />} label={t('properties.symbol')} value={<ViewGlyph savedView={savedView} size={16} />} />
      <SidebarPropertyRow
        icon={<Palette size={14} />}
        label={t('views.color')}
        value={def ? (
          <>
            {fill && <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: fill }} aria-hidden />}
            <span className="truncate">{tabColorLabel(def, palette.indexOf(def), t)}</span>
          </>
        ) : t('views.noColor')}
        muted={!def}
      />
      <SidebarPropertyRow icon={<PanelLeft size={14} />} label={t('views.inRail')} value={onOff(savedView.in_rail)} muted={!savedView.in_rail} />
      <SidebarPropertyRow icon={<Home size={14} />} label={t('views.startView')} value={onOff(savedView.is_start)} muted={!savedView.is_start} />
    </PropertiesSection>
  );
}

/** One line of a section card: its name on the left, the control beside it. */
function SectionRow({ label, children, top }: { label: string; children: React.ReactNode; top?: boolean }) {
  return (
    <div className={`view-section-row${top ? ' view-section-row--top' : ''}`}>
      <span className="view-section-label">{label}</span>
      <div className="min-w-0 flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

/** What "Add section" offers: entries, then the collections. */
const SECTION_KINDS = [
  { kind: 'entries', icon: Files, labelKey: 'views.sectionKind.entries' },
  { kind: 'tasks', icon: TASKS_VIEW.icon, labelKey: 'nav.tasks' },
  { kind: 'tags', icon: AUX_VIEWS.tags.icon, labelKey: 'nav.tags' },
  { kind: 'images', icon: AUX_VIEWS.images.icon, labelKey: 'nav.images' },
] as const;

/**
 * The sections of a view's page: one section of entries is the card as it
 * always was; several are cards below each other that fold, are named,
 * dragged into another order and removed. "Add section" below them adds
 * entries or a collection.
 */
function ViewSections({ savedView }: { savedView: View }) {
  const { t } = useTranslation();
  const updateView = useViewStore((s) => s.updateView);
  const pushUndo = useUndoStore((s) => s.push);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set([savedView.sections[0]?.id]));
  // The order while a card is dragged; written when it is let go.
  const [order, setOrder] = useState<string[] | null>(null);
  const [adding, setAdding] = useState<{ x: number; y: number } | null>(null);
  const { sections } = savedView;
  const single = !isCompositePage(savedView);
  const byId = new Map(sections.map((section) => [section.id, section]));
  const ids = order?.filter((id) => byId.has(id)) ?? sections.map((section) => section.id);

  const save = (next: ViewSection[]) => void updateView(savedView.id, { sections: next });
  const commitOrder = () => {
    if (!order) return;
    setOrder(null);
    const next = [...order.flatMap((id) => byId.get(id) ?? []), ...sections.filter((section) => !order.includes(section.id))];
    if (next.some((section, i) => section !== sections[i])) save(next);
  };
  const add = (kind: (typeof SECTION_KINDS)[number]['kind']) => {
    const id = generateId();
    save([...sections, kind === 'entries' ? newSection(id) : newCollectionSection(id, kind)]);
    setOpen((prev) => new Set(prev).add(id));
  };
  // Gone at once, with Undo — as everything removed in the app.
  // Undo puts back only that section, at its place, into the sections as they
  // are by then — edits made after the removal stay. After Cancel, which has
  // put the sections back itself, it does nothing.
  const remove = (id: string) => {
    const index = sections.findIndex((section) => section.id === id);
    const removed = sections[index];
    if (!removed) return;
    save(sections.filter((section) => section.id !== id));
    const cancels = viewCancels(savedView.id);
    pushUndo({
      id: generateId(),
      description: t('undo.sectionRemoved'),
      undo: async () => {
        if (viewCancels(savedView.id) !== cancels) return;
        const current = useViewStore.getState().savedViews.find((v) => v.id === savedView.id);
        if (!current || current.sections.some((section) => section.id === id)) return;
        const next = [...current.sections];
        next.splice(Math.min(index, next.length), 0, removed);
        await updateView(savedView.id, { sections: next });
      },
    });
  };
  const toggle = (id: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <div className="view-sections">
      {single ? (
        <section className="view-section-card panel" aria-label={t('views.section')}>
          <EntrySectionFields savedView={savedView} section={sections[0] as EntrySection} />
        </section>
      ) : (
        <Reorder.Group as="div" axis="y" values={ids} onReorder={setOrder} className="view-sections">
          {ids.map((id) => (
            <SectionItem
              key={id}
              savedView={savedView}
              section={byId.get(id)!}
              open={open.has(id)}
              onToggle={() => toggle(id)}
              onDragEnd={commitOrder}
              onRemove={sections.length > 1 ? () => remove(id) : undefined}
            />
          ))}
        </Reorder.Group>
      )}
      <button
        type="button"
        className="view-section-add"
        aria-haspopup="menu"
        // Centred below the button: 90 is about half the menu's width.
        onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); setAdding({ x: box.left + box.width / 2 - 90, y: box.bottom + 4 }); }}
      >
        <Plus size={14} />
        {t('views.addSection')}
      </button>
      {adding && (
        <ContextMenu
          x={adding.x}
          y={adding.y}
          onClose={() => setAdding(null)}
          actions={SECTION_KINDS.map(({ kind, icon: Icon, labelKey }) => ({
            label: t(labelKey),
            icon: <Icon size={14} />,
            onClick: () => add(kind),
          }))}
        />
      )}
    </div>
  );
}

/**
 * A section as a card among several: grip, name and — folded — what it shows
 * in a few words; ⋯ removes it. Unfolded, the rows of its kind.
 */
function SectionItem({ savedView, section, open, onToggle, onDragEnd, onRemove }: {
  savedView: View;
  section: ViewSection;
  open: boolean;
  onToggle: () => void;
  onDragEnd: () => void;
  /** Missing on the last section: a view always has one. */
  onRemove?: () => void;
}) {
  const { t } = useTranslation();
  const controls = useDragControls();
  const updateView = useViewStore((s) => s.updateView);
  // Unnamed, a section is called after what it shows.
  const placeholder = useSectionLabel()({ ...section, title: '' });
  const summary = useSectionSummary()(section);
  const [title, setTitle] = useSavedText(
    savedView.id,
    section.title,
    (next) => {
      const current = useViewStore.getState().savedViews.find((d) => d.id === savedView.id);
      return current && updateView(savedView.id, { sections: withSection(current, section.id, { title: next }) });
    },
  );
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const shown = title || placeholder;

  return (
    <Reorder.Item
      as="section"
      value={section.id}
      dragListener={false}
      dragControls={controls}
      transition={REORDER_SPRING}
      onDragEnd={onDragEnd}
      // Only the place animates: folding a card must not stretch it.
      layout="position"
      style={{ position: 'relative' }}
      className="view-section-card panel"
      aria-label={shown}
    >
      <div className="view-section-head">
        <span
          onPointerDown={(e) => controls.start(e)}
          className="block-row-action cursor-grab active:cursor-grabbing touch-none"
          title={t('views.dragSection')}
        >
          <GripVertical size={14} />
        </span>
        <input
          className="view-section-name selectable"
          value={title}
          placeholder={placeholder}
          aria-label={t('views.sectionName')}
          // As wide as its text, so the summary follows right after it.
          style={{ width: `${Math.max(shown.length, 4) + 1}ch` }}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="button" className="view-section-summary" onClick={onToggle} tabIndex={-1}>
          {!open && summary}
        </button>
        {onRemove && (
          <button
            type="button"
            className="block-row-action"
            title={t('views.sectionMenu')}
            aria-label={t('views.sectionMenu')}
            aria-haspopup="menu"
            onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); setMenu({ x: box.right, y: box.bottom + 4 }); }}
          >
            <MoreHorizontal size={14} />
          </button>
        )}
        <CollapseChevron collapsed={!open} onToggle={onToggle} />
      </div>
      {menu && onRemove && (
        <ContextMenu
          align="right"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          actions={[{ label: t('views.removeSection'), icon: <Trash2 size={14} />, danger: true, onClick: onRemove }]}
        />
      )}
      {open && (section.kind === 'entries'
        ? <EntrySectionFields savedView={savedView} section={section} />
        : <CollectionSectionFields savedView={savedView} section={section} />)}
    </Reorder.Item>
  );
}

/** The rows of a section showing a collection: which one, its filter (the collection's own lists), its look, and for tasks "Only open ones". */
function CollectionSectionFields({ savedView, section }: { savedView: View; section: CollectionSection }) {
  const { t } = useTranslation();
  const updateView = useViewStore((s) => s.updateView);
  const change = (patch: Partial<Omit<CollectionSection, 'id' | 'kind'>>) =>
    void updateView(savedView.id, { sections: withSection<'collection'>(savedView, section.id, patch) });
  return (
    <>
      <SectionRow label={t('views.sectionShows')}>
        <span className="text-xs text-soft">{t(`nav.${section.collection}`)}</span>
      </SectionRow>
      <CollectionSectionFilter
        section={section}
        onChange={(filter) => change({ filter })}
        wrap={(button) => <SectionRow label={t('viewHeader.filter')}>{button}</SectionRow>}
      />
      {section.collection === 'tasks' ? (
        <SectionRow label={t('views.openOnly')}>
          <Switch checked={section.openOnly} onChange={(openOnly) => change({ openOnly })} />
        </SectionRow>
      ) : (
        <SectionRow label={t('listView.view')}>
          <SegmentedControl<CollectionSection['view']>
            options={(['list', 'cards'] as const).map((value) => ({ value, label: t(DISPLAY_LABEL_KEYS[value]) }))}
            value={section.view}
            onChange={(view) => change({ view })}
            ariaLabel={t('listView.view')}
          />
        </SectionRow>
      )}
    </>
  );
}

/**
 * The rows of a section of entries: which categories and tags it shows (none
 * chosen: every one), the conditions on block values, its sort, its look and
 * the info line of its rows and cards.
 */
function EntrySectionFields({ savedView, section }: { savedView: View; section: EntrySection }) {
  const { t } = useTranslation();
  const updateView = useViewStore((s) => s.updateView);
  const categories = useCategoryStore((s) => s.categories);
  const liveTags = useTagStore((s) => s.tags);
  const [adding, setAdding] = useState<{ x: number; y: number } | null>(null);
  // What the section shows now, with everything it filters by.
  const matchCount = useSectionEntries(section).length;

  const change = (patch: Partial<Omit<EntrySection, 'id' | 'kind'>>) =>
    void updateView(savedView.id, { sections: withSection<'entries'>(savedView, section.id, patch) });
  // An emptied rule is no rule: the section then shows every category or tag.
  const setRule = (key: 'categories' | 'tags', ids: string[]) => {
    const { [key]: _dropped, ...rest } = section.filter;
    change({ filter: ids.length ? { ...rest, [key]: ids } : rest });
  };

  const chosen = section.filter.categories ?? [];
  const shown = categories.filter((c) => chosen.includes(c.id));
  const rest = categories.filter((c) => !chosen.includes(c.id));
  // A rule whose categories or tags are all gone shows nothing — said, until it is changed.
  const categoriesGone = !ruleAlive(section.filter.categories, new Set(categories.map((c) => c.id)));
  const tagsGone = !ruleAlive(section.filter.tags, new Set(liveTags.map((tag) => tag.id)));

  const addMenu: ContextMenuEntry[] = rest.map((c) => ({
    label: `${c.emoji} ${categoryLabel(t, c)}`,
    onClick: () => setRule('categories', [...chosen.filter((id) => categories.some((x) => x.id === id)), c.id]),
  }));

  return (
    <>
      <SectionRow label={t('views.filterCategories')}>
        {shown.map((c) => (
          <span key={c.id} className={`${CHIP_CLASS} view-chip--on`}>
            <span className="mr-1">{c.emoji}</span>
            {categoryLabel(t, c)}
            <button
              type="button"
              className="tag-chip-remove ml-1"
              aria-label={t('views.removeCategory', { name: categoryLabel(t, c) })}
              title={t('views.removeCategory', { name: categoryLabel(t, c) })}
              onClick={() => setRule('categories', chosen.filter((id) => id !== c.id))}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        {!section.filter.categories && <span className="text-xs text-subtle">{t('views.allCategories')}</span>}
        {rest.length > 0 && (
          <button
            type="button"
            className={`${CHIP_CLASS} view-chip--add`}
            aria-haspopup="menu"
            onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); setAdding({ x: box.left, y: box.bottom + 4 }); }}
          >
            <Plus size={12} className="mr-1" />
            {t('views.addCategoryChip')}
          </button>
        )}
        {adding && <ContextMenu x={adding.x} y={adding.y} actions={addMenu} onClose={() => setAdding(null)} />}
        {categoriesGone && <p className="view-section-gone" role="alert">{t('views.categoriesGone')}</p>}
      </SectionRow>
      <SectionRow label={t('views.filterTags')}>
        <div className="w-full">
          <TagInput tags={section.filter.tags ?? []} onChange={(next) => setRule('tags', next)} flush existingOnly openable={false} />
        </div>
        {tagsGone && <p className="view-section-gone" role="alert">{t('views.tagsGone')}</p>}
      </SectionRow>
      <SectionRow label={t('views.filterBlocks')} top>
        <SectionConditions
          tree={section.filter.blocks}
          matchCount={matchCount}
          onChange={(tree) => {
            const { blocks: _dropped, ...rest } = section.filter;
            change({ filter: tree ? { ...rest, blocks: tree } : rest });
          }}
        />
      </SectionRow>
      <SectionRow label={t('listView.sort')}>
        <SectionSortSelect sort={section.sort} onChange={(sort) => change({ sort })} />
      </SectionRow>
      <SectionRow label={t('listView.view')}>
        <SegmentedControl<ViewDisplay['view']>
          options={(['list', 'cards', 'cards_wide', 'timeline'] as const).map((value) => ({ value, label: t(DISPLAY_LABEL_KEYS[value]) }))}
          value={section.display.view}
          onChange={(view) => change({ display: { ...section.display, view } })}
          ariaLabel={t('listView.view')}
        />
      </SectionRow>
      <SectionRow label={t('views.onCard')}>
        <SegmentedControl<ViewDisplay['info']>
          options={[
            { value: 'short', label: t('views.infoShort') },
            { value: 'long', label: t('views.infoLong') },
          ]}
          value={section.display.info}
          onChange={(info) => change({ display: { ...section.display, info } })}
          ariaLabel={t('views.onCard')}
        />
        <p className="w-full text-xs text-subtle">{t('views.infoLineHint')}</p>
      </SectionRow>
    </>
  );
}

/**
 * A view's head (Z56, way A), built like an entry's: the icon field holds its
 * symbol, tinted in its colour, and opens the icon menu with the colours in
 * it; beside it the name, and under it "In the rail" and "Start view" as
 * switch chips. The start view cannot be given up here — another view takes
 * it over — so its chip stays on, and so does "In the rail": the start view
 * always stands in the rail.
 */
function ViewHead({ savedView, name, onNameChange }: { savedView: View; name: string; onNameChange: (name: string) => void }) {
  const { t } = useTranslation();
  const updateView = useViewStore((s) => s.updateView);
  const setStartView = useViewStore((s) => s.setStartView);
  // A picture still being shrunk when Cancel puts the view back writes nothing.
  const pickedAt = useRef(0);
  const shrinkIcon = useShrunkIcon((icon) => (viewCancels(savedView.id) === pickedAt.current ? updateView(savedView.id, { icon }) : undefined), 'ViewsView');
  const setIcon = (value: string) => {
    pickedAt.current = viewCancels(savedView.id);
    return shrinkIcon(value);
  };
  const palette = useDeviceStore((s) => s.settings.tabColors);
  const base = useThemeBase();
  const color = useViewColor(savedView.color);
  const current = tabColorById(savedView.color, palette) ? savedView.color : null;
  // Only while on: a start view from older data that is out of the rail can still be put back.
  const railLocked = savedView.is_start && savedView.in_rail;

  return (
    <PageHead
      isEditing
      icon={(
        <PageHeadIcon
          label={t('views.changeSymbol')}
          glyph={<ViewGlyph savedView={savedView} size={24} />}
          value={savedView.icon}
          symbols
          onChange={(icon) => void setIcon(icon)}
          onRemove={() => void updateView(savedView.id, { icon: '' })}
          tone={color}
          extraActions={[{
            label: t('views.color'),
            separator: true,
            row: (close) => (
              <ColorSwatches
                roving
                columns={6}
                options={tabColorSwatches(palette, base, t)}
                current={current}
                noneLabel={t('views.noColor')}
                onPick={(next) => { void updateView(savedView.id, { color: next }); close(); }}
              />
            ),
          }]}
        />
      )}
      title={<PageHeadTitle value={name} onChange={onNameChange} placeholder={t('views.unnamed')} ariaLabel={t('views.name')} />}
      sub={(
        <PageHeadSub fields>
          <HeadToggleChip
            label={t('views.inRail')}
            title={railLocked ? t('views.startStaysInRail') : undefined}
            checked={savedView.in_rail}
            disabled={railLocked}
            onChange={(in_rail) => void updateView(savedView.id, { in_rail })}
          />
          <HeadToggleChip
            label={t('views.startView')}
            title={savedView.is_start ? t('views.startChipHint') : undefined}
            checked={savedView.is_start}
            disabled={savedView.is_start}
            onChange={(on) => { if (on) void setStartView(savedView.id); }}
          />
        </PageHeadSub>
      )}
    />
  );
}
