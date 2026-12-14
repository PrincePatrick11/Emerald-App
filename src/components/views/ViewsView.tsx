import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlignLeft, CalendarPlus, Clock, Eye, Home, MoreHorizontal, PanelLeft, Palette, Plus, Smile, X,
} from 'lucide-react';
import { useViewStore, viewById } from '../../store/viewStore';
import { createViewAndOpen, holdViewEdit } from '../../store/viewActions';
import { useCategoryStore } from '../../store/categoryStore';
import { useTagStore } from '../../store/tagStore';
import { useDeviceStore, useThemeBase } from '../../store/deviceStore';
import { useOwnView, useShowHere } from '../layout/areas/AreaContext';
import { viewPageActions } from '../layout/viewMenu';
import { useCollapsedSet } from '../../hooks/useCollapsedSet';
import { useOpenInNewTabAction } from '../../hooks/useOpenInNewTabAction';
import { useShrunkIcon } from '../../hooks/useShrunkIcon';
import { AUX_VIEWS } from '../../lib/modules';
import { categoryLabel } from '../../lib/categories';
import { formatDateTime } from '../../lib/formatDate';
import { tabColorById, tabColorLabel, tabColorSwatches } from '../../lib/tabColors';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import {
  activeConditions, mainSection, ruleAlive, viewCategoryIds, viewLabel, withMainSection,
} from '../../lib/views';
import CollectionList, { useCollectionState } from './CollectionList';
import { SectionConditions, SectionSortSelect, useSortLabel, useValueCatalog } from './SectionValueRules';
import { useViewEntries } from '../../hooks/useViewEntries';
import CollapsibleGroupHeader from '../ui/CollapsibleGroupHeader';
import LibraryPageFrame from '../ui/LibraryPageFrame';
import Button from '../ui/Button';
import ContextMenu, { type ContextMenuEntry } from '../ui/ContextMenu';
import ColorSwatches from '../ui/ColorSwatches';
import SegmentedControl from '../ui/SegmentedControl';
import TagInput from '../ui/TagInput';
import { CHIP_CLASS } from '../ui/ChipLine';
import ViewGlyph, { useViewColor } from '../ui/ViewGlyph';
import { Switch } from '../ui/Switch';
import { PropertiesSection } from '../sidebar/fields/EntryReadSections';
import { EditPropertyRow, EditSidebarBody, MediaPropertyRow } from '../sidebar/fields/EditProperties';
import { SidebarPropertyRow } from '../sidebar/fields/SidebarSection';
import type { View, ViewDisplay, ViewSection } from '../../types';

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
  const categories = useCategoryStore((s) => s.categories);
  const sortLabel = useSortLabel();
  const { offers } = useValueCatalog();
  return (savedView) => {
    if (savedView.sections.length > 1) return t('views.sectionCount', { count: savedView.sections.length });
    const section = mainSection(savedView);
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
  const create = () => void createViewAndOpen();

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
      matchesSearch={(d, query) => d.description.toLowerCase().includes(query)}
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
 * last key, when the page goes, and before the view is copied or deleted
 * (`holdViewEdit`) — so a name is not one write per letter. Only what was
 * typed here and is not written yet goes out: a page open twice never
 * writes an older text over a newer one.
 */
function useSavedText(viewId: string, stored: string, save: (value: string) => void): [string, (value: string) => void] {
  const [value, setValue] = useState(stored);
  const pending = useRef<string | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  const flush = useCallback(() => {
    if (pending.current === null) return;
    const next = pending.current;
    pending.current = null;
    saveRef.current(next);
  }, []);
  const type = useCallback((next: string) => {
    pending.current = next;
    setValue(next);
  }, []);
  useEffect(() => {
    if (pending.current === null) return;
    const timer = window.setTimeout(flush, 400);
    return () => window.clearTimeout(timer);
  }, [value, flush]);
  useEffect(() => {
    const release = holdViewEdit(viewId, flush);
    return () => { release(); flush(); };
  }, [viewId, flush]);
  return [value, type];
}

/**
 * A view's page (`LibraryPageFrame`, like a template): icon and name as
 * title, below it its section — which entries, in which order, in which
 * look — and in the properties window icon, colour, rail, start view,
 * description and dates. Every change is saved at once; "Open" shows the
 * view, ⋯ duplicates and deletes it.
 */
function ViewEditor({ savedView }: { savedView: View }) {
  const { t } = useTranslation();
  const setActiveView = useShowHere();
  const updateView = useViewStore((s) => s.updateView);
  const [name, setName] = useSavedText(savedView.id, savedView.name, (next) => void updateView(savedView.id, { name: next }));
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const color = useViewColor(savedView.color);

  const openMenu = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setMenu({ x: box.right, y: box.bottom + 4 });
  };

  return (
    <LibraryPageFrame
      backLabel={t('nav.views')}
      onBack={() => setActiveView({ type: 'views' })}
      name={name}
      nameLabel={t('views.name')}
      namePlaceholder={t('views.unnamed')}
      onNameChange={setName}
      titleIcon={(
        <span className="view-page-icon" style={color ? { color } : undefined}>
          <ViewGlyph savedView={savedView} size={20} />
        </span>
      )}
      lead={(
        <Button tone="neutral" onClick={() => setActiveView({ type: 'view', id: savedView.id })} title={t('views.openHint')}>
          <Eye size={14} />
          <span>{t('views.open')}</span>
        </Button>
      )}
      trail={(
        <>
          <Button tone="neutral" compact onClick={openMenu} title={t('views.menu')} aria-label={t('views.menu')} aria-haspopup="menu">
            <MoreHorizontal size={14} />
          </Button>
          {menu && <ContextMenu align="right" x={menu.x} y={menu.y} actions={viewPageActions(t, savedView)} onClose={() => setMenu(null)} />}
        </>
      )}
      sidebar={<ViewProperties savedView={savedView} />}
    >
      <SectionCard savedView={savedView} section={mainSection(savedView)} />
    </LibraryPageFrame>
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

/**
 * A section of the view as a card: which categories and tags it shows (none
 * chosen: every one), the conditions on block values, its sort, its look and
 * the info line of its rows and cards. Built for several below each other;
 * this step shows the one.
 */
function SectionCard({ savedView, section }: { savedView: View; section: ViewSection }) {
  const { t } = useTranslation();
  const updateView = useViewStore((s) => s.updateView);
  const categories = useCategoryStore((s) => s.categories);
  const liveTags = useTagStore((s) => s.tags);
  const [adding, setAdding] = useState<{ x: number; y: number } | null>(null);
  // The section shown is the first: what it shows now, with everything it filters by.
  const matchCount = useViewEntries(savedView.id).length;

  const change = (patch: Partial<Omit<ViewSection, 'id' | 'kind'>>) =>
    void updateView(savedView.id, { sections: withMainSection(savedView, patch) });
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
    <section className="view-section-card panel" aria-label={t('views.section')}>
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
          filter={section.filter}
          matchCount={matchCount}
          onChange={(conditions) => {
            const { blocks: _dropped, ...rest } = section.filter;
            change({ filter: conditions.length ? { ...rest, blocks: conditions } : rest });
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
    </section>
  );
}

/** A view's colour as a property: a dot and its name; the tab colours to pick from, and none. */
function ColorPropertyRow({ savedView }: { savedView: View }) {
  const { t } = useTranslation();
  const updateView = useViewStore((s) => s.updateView);
  const palette = useDeviceStore((s) => s.settings.tabColors);
  const base = useThemeBase();
  const fill = useViewColor(savedView.color);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const def = tabColorById(savedView.color, palette);
  const text = def ? tabColorLabel(def, palette.indexOf(def), t) : t('views.noColor');
  const swatches = tabColorSwatches(palette, base, t);

  return (
    <EditPropertyRow icon={<Palette size={14} />} label={t('views.color')}>
      <button
        type="button"
        className={`prop-value-btn${def ? '' : ' prop-value-btn--muted'}`}
        aria-haspopup="menu"
        aria-label={`${t('views.color')}: ${text}`}
        onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); setMenu({ x: box.right, y: box.bottom + 4 }); }}
      >
        {fill && <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: fill }} aria-hidden />}
        <span className="min-w-0 truncate">{text}</span>
      </button>
      {menu && (
        <ContextMenu
          align="right"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          actions={[{
            label: t('views.color'),
            row: (close) => (
              <ColorSwatches
                roving
                columns={6}
                options={swatches}
                current={def ? savedView.color : null}
                noneLabel={t('views.noColor')}
                onPick={(color) => { void updateView(savedView.id, { color }); close(); }}
              />
            ),
          }]}
        />
      )}
    </EditPropertyRow>
  );
}

/** The properties window of a view's page. */
function ViewProperties({ savedView }: { savedView: View }) {
  const { t } = useTranslation();
  const updateView = useViewStore((s) => s.updateView);
  const setStartView = useViewStore((s) => s.setStartView);
  const setIcon = useShrunkIcon((icon) => updateView(savedView.id, { icon }), 'ViewsView');
  const [description, setDescription] = useSavedText(
    savedView.id,
    savedView.description,
    (next) => void updateView(savedView.id, { description: next }),
  );

  return (
    <EditSidebarBody>
      <PropertiesSection>
        <MediaPropertyRow
          rowIcon={<Smile size={14} />}
          label={t('properties.symbol')}
          kind="icon"
          symbols
          value={savedView.icon}
          onChange={(icon) => void setIcon(icon)}
          onRemove={() => void updateView(savedView.id, { icon: '' })}
        />
        <ColorPropertyRow savedView={savedView} />
        <EditPropertyRow icon={<PanelLeft size={14} />} label={t('views.inRail')}>
          <Switch checked={savedView.in_rail} onChange={(in_rail) => void updateView(savedView.id, { in_rail })} />
        </EditPropertyRow>
        <EditPropertyRow icon={<Home size={14} />} label={t('views.startView')}>
          {/* Off is not a choice: exactly one view is start — another one takes it over. */}
          <Switch
            checked={savedView.is_start}
            disabled={savedView.is_start}
            onChange={(on) => { if (on) void setStartView(savedView.id); }}
          />
        </EditPropertyRow>
        {/* 9px: the start of an `EditPropertyRow`'s icon, so hint and field line up under the rows. */}
        {savedView.is_start && <p className="pl-[9px] pr-3 pb-1 text-xs text-subtle">{t('views.startCannotGo')}</p>}
        <EditPropertyRow icon={<AlignLeft size={14} />} label={t('views.description')}>{null}</EditPropertyRow>
        <div className="pl-[9px] pr-3 pb-1">
          <textarea
            className={`${OP_PROP_SELECT_CLASSES} selectable w-full min-h-[60px] resize-y`}
            value={description}
            placeholder={t('views.descriptionPlaceholder')}
            aria-label={t('views.description')}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <SidebarPropertyRow icon={<CalendarPlus size={14} />} label={t('listView.dateCreated')} value={formatDateTime(new Date(savedView.created_at))} />
        <SidebarPropertyRow icon={<Clock size={14} />} label={t('listView.dateUpdated')} value={formatDateTime(new Date(savedView.updated_at))} />
      </PropertiesSection>
    </EditSidebarBody>
  );
}
