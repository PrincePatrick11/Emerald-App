import type { TFunction } from 'i18next';
import { Link, SlidersHorizontal, Tag } from '../../../lib/emeraldIconSet';
import { linkItemsByKey, resolveLink } from '../../../lib/linkItems';
import { linksOfTask, taskLinkKey, taskLinkTarget } from '../../../lib/tasks';
import { useLinkItems } from '../../../hooks/useLinkItems';
import { viewOfLinkTarget } from '../../../store/entryViews';
import { useTaskStore } from '../../../store/taskStore';
import type { Task } from '../../../types';
import { useTranslation } from 'react-i18next';
import { useShowHere } from '../../layout/areas/AreaContext';
import type { PropertiesSectionDef } from '../../ui/PropertiesFrame';
import { CategoryPropertyRow, PropertiesSection } from '../fields/EntryReadSections';
import LinkedFromSection from '../fields/LinkedFromSection';
import { LINKS_OPEN_KEY } from '../fields/LinkedEntriesField';
import LinkItemRow from '../fields/LinkItemRow';
import SidebarSection, { SidebarEmpty, SidebarRowRemove } from '../fields/SidebarSection';
import { TagsSection } from '../fields/TagsField';

/**
 * A task's properties, built like an entry's (`EntryPropertiesPanel`): its
 * category, its links and who links to it, its tags. Only shown — category
 * and tags are changed in the head, links in the text; a linked task ticks off here.
 */
export function taskPropertiesSections(t: TFunction, task: Task, isEditing: boolean): PropertiesSectionDef[] {
  return [
    {
      id: 'general',
      icon: SlidersHorizontal,
      label: t('properties.general'),
      content: <PropertiesSection><CategoryPropertyRow categoryId={task.category_id} /></PropertiesSection>,
    },
    {
      id: 'links',
      icon: Link,
      label: t('properties.linkedEntries'),
      content: (
        <>
          <TaskLinksSection task={task} isEditing={isEditing} />
          <LinkedFromSection target={{ kind: 'task', id: task.id }} />
        </>
      ),
    },
    { id: 'tags', icon: Tag, label: t('properties.tags'), content: <TagsSection tags={task.tags} /> },
  ];
}

/**
 * The task's links (`linksOfTask`), entries and tasks mixed; a click opens the
 * target. One in the description goes with the text. One set by hand (the
 * list's link button) stands nowhere in the text, so
 * editing gives it an "×"; Cancel brings it back.
 */
function TaskLinksSection({ task, isEditing }: { task: Task; isEditing: boolean }) {
  const { t } = useTranslation();
  const storeLinks = useTaskStore((s) => s.links);
  const removeLink = useTaskStore((s) => s.removeLink);
  const byKey = linkItemsByKey(useLinkItems());
  const showHere = useShowHere();
  const links = linksOfTask(task, storeLinks);
  // With an "×" in any row the others keep its space, so what stands at the right lines up.
  const removable = isEditing && links.some((l) => l.link);

  return (
    <SidebarSection storageKey={LINKS_OPEN_KEY} label={t('properties.linkedEntries')} count={links.length}>
      {links.length === 0 && <SidebarEmpty>{t('properties.noLinkedEntries')}</SidebarEmpty>}
      {links.map((link) => {
        const { item, gone } = resolveLink(byKey, taskLinkTarget(link, t('properties.linkGone')), t);
        const row = link.link;
        return (
          <LinkItemRow
            key={taskLinkKey(link)}
            item={item}
            gone={gone}
            onClick={() => { if (!gone) showHere(viewOfLinkTarget(link.target_type, link.target_id)); }}
            action={removable ? (
              <SidebarRowRemove
                title={t('properties.removeLink')}
                onClick={row && (() => void removeLink(row.id).catch((e: unknown) => console.error('[TaskLinksSection] removing a link failed:', e)))}
              />
            ) : undefined}
          />
        );
      })}
    </SidebarSection>
  );
}
