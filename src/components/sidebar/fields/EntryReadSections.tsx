import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Folder } from 'lucide-react';
import { useCategoryStore } from '../../../store/categoryStore';
import { categoryLabel } from '../../../lib/categories';
import { SECTION_BODY_CLASS, SidebarPropertyRow } from './SidebarSection';
import { LinkedEntriesSection } from './LinkedEntriesField';
import { TagsSection } from './TagsField';
import type { BlockTagChip } from '../../ui/TagInput';
import { BlockReadActions } from '../../blocks/BlockSidebarArea';

/**
 * The read view of an entry in its properties window: properties, links, who links here, tasks, tags,
 * and the actions its blocks offer while reading. A fragment, so that
 * the blocks below (`BlockSidebarArea`) follow at the same spacing.
 * Without `properties` the properties section is omitted.
 */
export default function EntryReadSections({ properties, content, linkedFrom, tasks, tags, blockTags }: {
  properties?: ReactNode;
  content: string;
  /** After the links: who links here (`LinkedFromSection`). */
  linkedFrom?: ReactNode;
  /** Between links and tags: an entry's tasks (`LinkedTasksSection`). */
  tasks?: ReactNode;
  tags: string[];
  /** The tags the entry's blocks give, marked as theirs. */
  blockTags?: readonly BlockTagChip[];
}) {
  return (
    <>
      {properties && <PropertiesSection>{properties}</PropertiesSection>}
      <LinkedEntriesSection content={content} />
      {linkedFrom}
      {tasks}
      <TagsSection tags={tags} blockTags={blockTags} />
      <BlockReadActions />
    </>
  );
}

/**
 * The properties rows at the top of the properties window, also used by the
 * library pages, which otherwise have different sections. No header of its
 * own: the window's title already says "Properties". The rows keep the
 * indentation of a section's content (`SidebarSection`).
 */
export function PropertiesSection({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return <section aria-label={t('properties.title')} className={SECTION_BODY_CLASS}>{children}</section>;
}

/** The category as a property; a deleted one shows "None" instead of the raw id. */
export function CategoryPropertyRow({ categoryId }: { categoryId?: string | null }) {
  const { t } = useTranslation();
  const category = useCategoryStore((s) => s.categories.find((c) => c.id === categoryId));
  return (
    <SidebarPropertyRow
      icon={<Folder size={14} />}
      label={t('properties.category')}
      value={category ? <><span className="font-normal">{category.emoji}</span><span className="truncate">{categoryLabel(t, category)}</span></> : t('properties.noCategory')}
      muted={!category}
    />
  );
}
