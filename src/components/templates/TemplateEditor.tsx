import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import LibraryPageFrame from '../ui/LibraryPageFrame';
import type { PropertiesSectionDef } from '../ui/PropertiesFrame';
import { Box, FolderOpen, Link, SlidersHorizontal, Smile, Tag } from '../../lib/emeraldIconSet';
import { LinkedEntriesSection } from '../sidebar/fields/LinkedEntriesField';
import { TagsSection } from '../sidebar/fields/TagsField';
import { PropertiesSection } from '../sidebar/fields/EntryReadSections';
import { SidebarPropertyRow } from '../sidebar/fields/SidebarSection';
import { FaviconGlyph } from '../sidebar/fields/Favicon';
import TagInput from '../ui/TagInput';
import PageHead, { HeadAddPill, PageHeadIcon, PageHeadSub, PageHeadTags, PageHeadTitle } from '../ui/PageHead';
import BlockStack from '../blocks/BlockStack';
import BlockSidebarArea, { useBlocksSectionShows } from '../blocks/BlockSidebarArea';
import { useTemplateStore } from '../../store/templateStore';
import { useCategoryStore } from '../../store/categoryStore';
import TemplateTasks from './TemplateTasks';
import { TemplateCategoriesHead, TemplateCategoriesSection } from './TemplateCategoriesField';
import { useTemplateDraftStore, type TemplateCategoryChanges, type TemplateDraft } from '../../store/draftStore';
import { templateLabel } from '../../lib/blocks/blockAttrs';
import { useDraftPage } from '../../hooks/useDraftPage';
import { useShrunkIcon } from '../../hooks/useShrunkIcon';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import { DEFAULT_TEMPLATE_ICON, type Template } from '../../lib/blocks/templates';

const draftOf = (tpl: Template): TemplateDraft => ({
  name: tpl.name, icon: tpl.icon, title: tpl.title,
  content: tpl.content, tags: tpl.tags, tasks: tpl.tasks, categories: { add: [], remove: [] },
});

interface Props {
  template: Template;
  /** Back to the list. The back link above the title leaves the draft behind; "Done" and "Cancel" settle it first. */
  onClose: () => void;
  onDelete: () => void;
  /** Just created with "New": "Cancel" deletes it for good, quietly (`onDiscard`). */
  onDiscard: () => void;
  isNew?: boolean;
}

/**
 * A template's page (`LibraryPageFrame`, like a custom block), always in
 * edit mode: a head like an entry's (Z49, way B) — icon, name, the
 * categories it is assigned to as boxes with "+ Category", the tags with
 * "+ Tag" and "+ Task" — then the title of new entries, the tasks it brings
 * (`TemplateTasks`) and the block stack, the same
 * editor as in an entry. The properties window only shows: icon, categories,
 * linked entries, tags and the block list.
 *
 * A draft is edited (`useDraftPage`); only "Done" saves the
 * changed fields. Entries never change: they carry copies.
 */
export default function TemplateEditor({ template, onClose, onDelete, onDiscard, isNew }: Props) {
  const { t } = useTranslation();
  const updateTemplate = useTemplateStore((s) => s.updateTemplate);
  const setTemplateCategories = useCategoryStore((s) => s.setTemplateCategories);

  /** The template's fields through its store; the categories' start templates as the toggles made here. */
  const save = async (id: string, { categories, ...fields }: Partial<TemplateDraft>) => {
    await updateTemplate(id, fields);
    if (categories) await setTemplateCategories(id, categories);
  };

  const { draft, setDraft, patch, dirty, busy, finish, cancel } = useDraftPage({
    store: useTemplateDraftStore,
    viewType: 'templates',
    id: template.id,
    label: (current) => templateLabel(t, current),
    saved: draftOf(template),
    save,
    onClose,
    onCancelNew: isNew ? onDiscard : undefined,
    logTag: 'TemplateEditor',
  });
  // Only the initial value: the stack is uncontrolled afterwards (see BlockStack).
  const [initialContent] = useState(draft.content);
  const setIcon = useShrunkIcon((icon) => patch({ icon }), 'TemplateEditor');

  const [addingTask, setAddingTask] = useState(false);

  const blocksShow = useBlocksSectionShows();
  const assignment = { templateId: template.id, changes: draft.categories, onChange: (categories: TemplateCategoryChanges) => patch({ categories }) };
  const icon = draft.icon || DEFAULT_TEMPLATE_ICON;
  // Only shown: icon, categories and tags are changed in the head, like an entry's.
  const sections: PropertiesSectionDef[] = [
    {
      id: 'general',
      icon: SlidersHorizontal,
      label: t('properties.general'),
      content: (
        <PropertiesSection>
          <SidebarPropertyRow icon={<Smile size={14} />} label={t('properties.icon')} value={<FaviconGlyph value={icon} className="w-4 h-4 text-sm" />} />
        </PropertiesSection>
      ),
    },
    { id: 'categories', icon: FolderOpen, label: t('templates.assigned'), content: <TemplateCategoriesSection {...assignment} /> },
    { id: 'links', icon: Link, label: t('properties.linkedEntries'), content: <LinkedEntriesSection content={draft.content} /> },
    { id: 'tags', icon: Tag, label: t('properties.tags'), content: <TagsSection tags={draft.tags} /> },
    ...(blocksShow ? [{ id: 'blocks', icon: Box, label: t('blocks.sidebarTitle'), content: <BlockSidebarArea /> }] : []),
  ];

  return (
    <LibraryPageFrame
      backLabel={t('nav.templates')}
      onBack={onClose}
      draft={{ dirty, busy, onDone: () => void finish(), onCancel: cancel, onDelete }}
      head={(
        <PageHead
          isEditing
          icon={(
            <PageHeadIcon
              label={t('entryHead.changeIcon')}
              glyph={<FaviconGlyph value={icon} className="entry-head-glyph" />}
              value={draft.icon}
              onChange={(next) => void setIcon(next)}
              fallback={DEFAULT_TEMPLATE_ICON}
            />
          )}
          title={(
            <PageHeadTitle
              value={draft.name}
              onChange={(name) => patch({ name })}
              placeholder={t('templates.namePlaceholder')}
              ariaLabel={t('templates.name')}
            />
          )}
          sub={<PageHeadSub fields><TemplateCategoriesHead {...assignment} /></PageHeadSub>}
        >
          <PageHeadTags>
            <TagInput
              tags={draft.tags}
              onChange={(tags) => patch({ tags })}
              inline
              // As on an entry: without tasks "+ Task" stands with the tags, with them at the end of their list.
              after={draft.tasks.length === 0 && !addingTask && <HeadAddPill label={t('entryHead.taskShort')} onClick={() => setAddingTask(true)} />}
            />
          </PageHeadTags>
        </PageHead>
      )}
      sections={sections}
    >
      <div className="max-w-3xl mb-6">
        <p className="label-xs mb-2">{t('templates.entryTitle')}</p>
        <input
          className={`${OP_PROP_SELECT_CLASSES} selectable`}
          value={draft.title}
          placeholder={t('templates.entryTitlePlaceholder')}
          aria-label={t('templates.entryTitle')}
          onChange={(e) => patch({ title: e.target.value })}
        />
      </div>
      <TemplateTasks
        tasks={draft.tasks}
        onChange={(change) => setDraft((d) => ({ ...d, tasks: change(d.tasks) }))}
        adding={addingTask}
        onAddingChange={setAddingTask}
      />
      <p className="label-xs mb-2">{t('templates.content')}</p>
      <BlockStack
        entryId={template.id}
        initialContent={initialContent}
        placeholder={t('templates.contentPlaceholder')}
        onChange={(content) => patch({ content })}
        isEditing
      />
    </LibraryPageFrame>
  );
}
