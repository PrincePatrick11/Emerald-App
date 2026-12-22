import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Link, SlidersHorizontal, Smile, SquareCheckBig, Tag } from '../../../lib/emeraldIconSet';
import { useOwnView } from '../../layout/areas/AreaContext';
import { findEntry, useEntryStore } from '../../../store/entryStore';
import { TagsSection } from '../fields/TagsField';
import { LinkedEntriesSection } from '../fields/LinkedEntriesField';
import LinkedTasksSection from '../fields/LinkedTasksSection';
import { CategoryPropertyRow, PropertiesSection } from '../fields/EntryReadSections';
import LinkedFromSection from '../fields/LinkedFromSection';
import { SidebarPropertyRow } from '../fields/SidebarSection';
import { FaviconGlyph } from '../fields/Favicon';
import { BlockPropertyRows, useEntryBlockSources, type EntryBlockSources } from '../fields/BlockSourced';
import FromBlockMark from '../../ui/FromBlockMark';
import BlockSidebarArea, { BlockReadActions, useBlocksSectionShows } from '../../blocks/BlockSidebarArea';
import type { PropertiesSectionDef } from '../../ui/PropertiesFrame';
import { resolveProperty } from '../../../lib/blocks/entryProperties';
import type { Entry } from '../../../types';

/**
 * The properties of every entry, as the sections of its properties window
 * (`PropertiesFrame`) — the strip of a narrow area shows one icon per
 * section:
 *
 * - General: category and icon, and the rows the entry's
 *   blocks add (the moon phase of its day, a sigil's target date);
 * - Links: the entry's own and the entries linking here;
 * - Tasks: the tasks linking here;
 * - Tags;
 * - Blocks: the actions they offer while reading, and their list.
 *
 * Only shown, the same in reading and editing: category, icon and tags are
 * changed in the entry's head, links in the text, the blocks' settings in
 * their settings field. A task still ticks off here, as in the head.
 * What a block suggests or gives (icon, rows, tags) is marked as the
 * block's (`useEntryBlockSources`). Each section reads the open entry itself.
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

/** The open entry of the area; none while it is still loading or gone. */
function useOpenEntry(): { entry: Entry | undefined } {
  const activeView = useOwnView();
  const entry = useEntryStore((s) => (activeView.id ? findEntry(s.entries, activeView.id) : undefined));
  return { entry };
}

function GeneralSection() {
  const { t } = useTranslation();
  const { entry } = useOpenEntry();
  if (!entry) return <p className="text-xs text-subtle px-2 py-3">{t('properties.noEntry')}</p>;
  return <GeneralRows entry={entry} />;
}

function GeneralRows({ entry }: { entry: Entry }) {
  const blocks = useEntryBlockSources(entry);
  return (
    <PropertiesSection>
      <CategoryPropertyRow categoryId={entry.category_id} />
      <IconPropertyRow entry={entry} blocks={blocks} />
      <BlockPropertyRows sources={blocks} />
    </PropertiesSection>
  );
}

/** The entry's icon — its own, else the one a block suggests, marked as the block's. */
function IconPropertyRow({ entry, blocks }: { entry: Entry; blocks: EntryBlockSources }) {
  const { t } = useTranslation();
  const icon = resolveProperty(entry.icon, blocks.suggestions.icon, null);
  return (
    <SidebarPropertyRow
      icon={<Smile size={14} />}
      label={t('properties.icon')}
      value={icon ? (
        <>
          <FaviconGlyph value={icon.value} className="w-4 h-4 text-sm" />
          {icon.source === 'block' && <FromBlockMark name={blocks.blockName(icon.blockId ?? '')} />}
        </>
      ) : t('properties.noIcon')}
      muted={!icon}
    />
  );
}

function LinksSection() {
  const { entry } = useOpenEntry();
  if (!entry) return null;
  return (
    <>
      <LinkedEntriesSection content={entry.content} />
      <LinkedFromSection target={{ kind: 'entry', id: entry.id }} />
    </>
  );
}

function TasksSection() {
  const { entry } = useOpenEntry();
  if (!entry) return null;
  return <LinkedTasksSection key={entry.id} entryId={entry.id} />;
}

function TagsPart() {
  const { entry } = useOpenEntry();
  if (!entry) return null;
  return <TagsPartOf entry={entry} />;
}

function TagsPartOf({ entry }: { entry: Entry }) {
  const { blockTags } = useEntryBlockSources(entry);
  return <TagsSection tags={entry.tags ?? []} blockTags={blockTags} />;
}
