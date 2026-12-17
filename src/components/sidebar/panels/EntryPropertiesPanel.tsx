import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Link, SlidersHorizontal, SquareCheckBig, Tag } from 'lucide-react';
import { useOwnView } from '../../layout/areas/AreaContext';
import { findEntry, useEntryStore } from '../../../store/entryStore';
import TagsField, { TagsSection } from '../fields/TagsField';
import LinkedEntriesField, { LinkedEntriesSection } from '../fields/LinkedEntriesField';
import LinkedTasksSection from '../fields/LinkedTasksSection';
import { CategoryPropertyRow, PropertiesSection } from '../fields/EntryReadSections';
import LinkedFromSection from '../fields/LinkedFromSection';
import CategoryIconCoverRows from '../fields/CategoryIconCoverRows';
import { BlockPropertyRows, useEntryBlockSources } from '../fields/BlockSourced';
import BlockSidebarArea, { BlockReadActions, useBlocksSectionShows } from '../../blocks/BlockSidebarArea';
import type { PropertiesSectionDef } from '../../ui/PropertiesFrame';
import { tagListChange } from '../../../lib/tagRefs';
import type { Entry } from '../../../types';

/**
 * The properties of every entry, as the sections of its properties window
 * (`PropertiesFrame`) — the strip of a narrow area shows one icon per
 * section:
 *
 * - General: category, icon and cover image, and the rows the entry's
 *   blocks add (the moon phase of its day, a sigil's target date);
 * - Links: the entry's own and the entries linking here; the tasks
 *   linking here; tags;
 * - Blocks: the actions they offer while reading, and their list.
 *
 * What a block suggests or gives (icon, cover, rows, tags) is marked as the
 * block's (`useEntryBlockSources`). Everything else (status, sigil, charge
 * …) is blocks in the content and brings its own settings. What an entry is
 * follows from its category — changing it here is all there is to "moving"
 * an entry. Each section reads the open entry itself.
 */
export function useEntryPropertiesSections(): PropertiesSectionDef[] {
  const { t } = useTranslation();
  const blocksShow = useBlocksSectionShows();
  return useMemo(() => [
    { id: 'general', icon: SlidersHorizontal, label: t('properties.general'), content: <GeneralSection /> },
    { id: 'links', icon: Link, label: t('properties.linkedEntries'), content: <LinksSection /> },
    { id: 'tasks', icon: SquareCheckBig, label: t('properties.linkedTasks'), content: <TasksSection /> },
    { id: 'tags', icon: Tag, label: t('properties.tags'), content: <TagsPart /> },
    {
      id: 'blocks',
      icon: Box,
      label: t('blocks.sidebarTitle'),
      content: <><BlockReadActions /><BlockSidebarArea /></>,
    },
  ].filter((s) => s.id !== 'blocks' || blocksShow), [t, blocksShow]);
}

/** The open entry of the area and whether it is being edited; no entry while it is still loading or gone. */
function useOpenEntry(): { entry: Entry | undefined; isEditing: boolean } {
  const activeView = useOwnView();
  const entry = useEntryStore((s) => (activeView.id ? findEntry(s.entries, activeView.id) : undefined));
  return { entry, isEditing: activeView.mode === 'edit' };
}

function GeneralSection() {
  const { t } = useTranslation();
  const { entry, isEditing } = useOpenEntry();
  if (!entry) return <p className="text-xs text-subtle px-2 py-3">{t('properties.noEntry')}</p>;
  return <GeneralRows entry={entry} isEditing={isEditing} />;
}

function GeneralRows({ entry, isEditing }: { entry: Entry; isEditing: boolean }) {
  const updateEntry = useEntryStore((s) => s.updateEntry);
  const blocks = useEntryBlockSources(entry);
  return (
    <PropertiesSection>
      {isEditing
        ? <CategoryIconCoverRows entry={entry} update={(patch) => updateEntry(entry.id, patch)} blocks={blocks} />
        : <CategoryPropertyRow categoryId={entry.category_id} />}
      <BlockPropertyRows sources={blocks} />
    </PropertiesSection>
  );
}

function LinksSection() {
  const { entry, isEditing } = useOpenEntry();
  if (!entry) return null;
  return (
    <>
      {isEditing ? <LinkedEntriesField content={entry.content} /> : <LinkedEntriesSection content={entry.content} />}
      <LinkedFromSection target={{ kind: 'entry', id: entry.id }} />
    </>
  );
}

function TasksSection() {
  const { entry, isEditing } = useOpenEntry();
  if (!entry) return null;
  return <LinkedTasksSection key={entry.id} entryId={entry.id} editing={isEditing} />;
}

function TagsPart() {
  const updateEntry = useEntryStore((s) => s.updateEntry);
  const { entry, isEditing } = useOpenEntry();
  if (!entry) return null;
  // Saved at once, one change after another: what this list adds and removes against the one it
  // was made from, applied to the tags as every earlier save left them — a quick second change
  // never overwrites a first one still being saved.
  const onChange = (tags: string[], picked?: string) => {
    const change = tagListChange(entry.tags ?? [], tags, picked);
    void updateEntry(entry.id, (current) => ({ tags: change(current.tags ?? []) }));
  };
  return <TagsPartOf entry={entry} isEditing={isEditing} onChange={onChange} />;
}

function TagsPartOf({ entry, isEditing, onChange }: { entry: Entry; isEditing: boolean; onChange: (tags: string[], picked?: string) => void }) {
  const { blockTags } = useEntryBlockSources(entry);
  return isEditing
    ? <TagsField tags={entry.tags ?? []} onChange={onChange} blockTags={blockTags} />
    : <TagsSection tags={entry.tags ?? []} blockTags={blockTags} />;
}
