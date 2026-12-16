import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useShowHere } from '../layout/areas/AreaContext';
import { useViewEntries, useSectionEntries } from '../../hooks/useViewEntries';
import { useCollapsedSet } from '../../hooks/useCollapsedSet';
import {
  entrySections, SECTION_LIMIT, sortModeOf, viewDateField, viewLabel,
} from '../../lib/views';
import ListPage, { ListBody } from '../ui/ListPage';
import CollapsibleGroupHeader from '../ui/CollapsibleGroupHeader';
import Button from '../ui/Button';
import CollectionSectionView from './SectionCollections';
import { useEntryBody, useEntryFilters } from './ViewEntryList';
import type { CollectionSection, Entry, EntrySection, View } from '../../types';

/** The name a section shows: its own, else what it shows. */
export function useSectionLabel(): (section: EntrySection | CollectionSection) => string {
  const { t } = useTranslation();
  return (section) => section.title.trim() || (section.kind === 'entries'
    ? t('views.sectionKind.entries')
    : t(`nav.${section.collection}`));
}

interface SectionFrameProps {
  label: string;
  /** How many items the section has after the page's search and filter. */
  total: number;
  collapsed: boolean;
  onToggle: () => void;
  add?: { title: string; onClick: () => void };
  /** Shows the rest: in place, or in the collection. Only while there are more than shown. */
  showAll?: () => void;
  children: ReactNode;
}

/** One section on the page: the heading of a group, its items, "Show all (n)" below them. */
function SectionFrame({ label, total, collapsed, onToggle, add, showAll, children }: SectionFrameProps) {
  const { t } = useTranslation();
  return (
    <section className="view-page-section" aria-label={label}>
      <CollapsibleGroupHeader level="section" label={label} count={total} collapsed={collapsed} onToggleCollapse={onToggle} add={add} />
      {!collapsed && children}
      {!collapsed && showAll && (
        <Button tone="neutral" small className="mt-2" onClick={showAll}>{t('views.showAll', { count: total })}</Button>
      )}
    </section>
  );
}

/** An empty section: one quiet line — nothing there, or nothing the search and filter leave. */
function SectionNothing({ narrowed }: { narrowed: boolean }) {
  const { t } = useTranslation();
  return <p className="text-xs text-subtle px-1">{t(narrowed ? 'views.sectionNoResults' : 'views.sectionEmpty')}</p>;
}

interface EntrySectionViewProps {
  savedView: View;
  section: EntrySection;
  narrow: (list: readonly Entry[]) => Entry[];
  filterCatIds: readonly string[];
  /** Search or filter active: an empty section says "No results" rather than "nothing here". */
  narrowed: boolean;
  collapsed: boolean;
  onToggle: () => void;
  newLabel: string;
  onNew: (categoryId?: string, sectionId?: string) => void;
}

/** A section of entries: its selection in its own order and look, the first ten until "Show all". */
function EntrySectionView({ savedView, section, narrow, filterCatIds, narrowed, collapsed, onToggle, newLabel, onNew }: EntrySectionViewProps) {
  const label = useSectionLabel()(section);
  const entries = useSectionEntries(section);
  const filtered = narrow(entries);
  const [all, setAll] = useState(false);
  const { sorted, renderItem, listGrouping, menu } = useEntryBody({
    viewId: savedView.id,
    scope: `view:${savedView.id}:${section.id}`,
    dateField: viewDateField(section),
    info: section.display.info,
    entries,
    filtered,
    filterCatIds,
    view: section.display.view,
    sort: sortModeOf(section.sort),
    // The section's heading is the grouping on a page: no category groups inside it.
    grouping: 'flat',
    newLabel,
    // A "+" inside the body makes the entry in this section too.
    onNew: (categoryId?: string) => onNew(categoryId, section.id),
    limit: all ? undefined : SECTION_LIMIT,
  });

  return (
    <SectionFrame
      label={label}
      total={filtered.length}
      collapsed={collapsed}
      onToggle={onToggle}
      add={{ title: newLabel, onClick: () => onNew(undefined, section.id) }}
      showAll={!all && filtered.length > SECTION_LIMIT ? () => setAll(true) : undefined}
    >
      {filtered.length === 0 ? <SectionNothing narrowed={narrowed} /> : (
        <ListBody<Entry>
          view={section.display.view}
          items={sorted}
          itemKey={(e) => e.id}
          renderItem={renderItem}
          grouping={listGrouping}
          isEmpty={false}
          hasNoResults={false}
          noResults={null}
        />
      )}
      {menu}
    </SectionFrame>
  );
}

/** A section showing a collection; "Show all" opens the collection itself. */
function CollectionSectionFrame({ section, query, collapsed, onToggle }: {
  section: CollectionSection;
  query: string;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const label = useSectionLabel()(section);
  const showHere = useShowHere();
  return (
    <CollectionSectionView section={section} query={query} limit={SECTION_LIMIT}>
      {({ total, body, dialogs }) => (
        <>
        <SectionFrame
          label={label}
          total={total}
          collapsed={collapsed}
          onToggle={onToggle}
          showAll={total > SECTION_LIMIT ? () => showHere({ type: section.collection }) : undefined}
        >
          {total === 0 ? <SectionNothing narrowed={!!query} /> : body}
        </SectionFrame>
        {dialogs}
        </>
      )}
    </CollectionSectionView>
  );
}

/**
 * A view of several sections — or of a collection alone — opened: its
 * sections below each other, each under a heading, in its own look. The head
 * keeps the search (over every section), the category filter and "New entry"
 * (for the entry sections); layout and sort are each section's, set on the
 * view's page.
 */
export default function SectionPage({ savedView, newLabel, onNew }: {
  savedView: View;
  newLabel: string;
  onNew: (categoryId?: string, sectionId?: string) => void;
}) {
  const { t } = useTranslation();
  const scope = `view:${savedView.id}` as const;
  const entries = useViewEntries(savedView.id);
  const { search, setSearch, query, filterCatIds, narrow, filters } = useEntryFilters(scope, entries);
  const { isCollapsed, toggle } = useCollapsedSet(`view:${savedView.id}:sections`);
  const hasEntries = entrySections(savedView).length > 0;
  const narrowed = !!query || filterCatIds.length > 0;

  return (
    <ListPage<Entry>
      title={viewLabel(t, savedView)}
      primaryAction={hasEntries ? { label: newLabel, onClick: () => onNew() } : undefined}
      search={search}
      onSearch={setSearch}
      filters={hasEntries ? filters : undefined}
      items={[]}
      itemKey={(e) => e.id}
      grouping={{
        mode: 'custom',
        render: () => (
          <div className="view-page-sections">
            {savedView.sections.map((section) => (section.kind === 'entries'
              ? (
                <EntrySectionView
                  key={section.id}
                  savedView={savedView}
                  section={section}
                  narrow={narrow}
                  filterCatIds={filterCatIds}
                  narrowed={narrowed}
                  collapsed={isCollapsed(section.id)}
                  onToggle={() => toggle(section.id)}
                  newLabel={newLabel}
                  onNew={onNew}
                />
              )
              : (
                <CollectionSectionFrame
                  key={section.id}
                  section={section}
                  query={query}
                  collapsed={isCollapsed(section.id)}
                  onToggle={() => toggle(section.id)}
                />
              )))}
          </div>
        ),
      }}
    />
  );
}
