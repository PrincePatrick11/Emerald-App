import { Fragment, useEffect, useMemo, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Hash, Palette, PanelTopOpen, type LucideIcon } from 'lucide-react';
import { useTagMap } from '../../store/tagStore';
import { useTaskStore } from '../../store/taskStore';
import { useImageStore } from '../../store/imageStore';
import { useEntryStore } from '../../store/entryStore';
import { openInNewTab, openTab, setActiveView } from '../../store/tabStore';
import { tagView } from '../../lib/tagWindow';
import { middleClickHandlers } from '../../lib/mouseButtons';
import { useEntriesByTag } from '../../hooks/useEntriesByTag';
import { TAG_ENTRY_DATE } from '../../lib/tagEntries';
import { useEntryItems, useEntryRows } from '../../hooks/useEntryRows';
import { useTaskDialog } from '../../hooks/useTaskDialog';
import { currentDueFrame, sortLinkedTasks } from '../../lib/tasks';
import { CHIP_CLASS, chipStyle } from '../ui/ChipLine';
import { SidebarGroup } from '../ui/SidebarColumn';
import ItemWindow from '../ui/ItemWindow';
import Button from '../ui/Button';
import { ENTRY_TITLE_HEADING_CLASSES } from '../ui/EntryDetailFrame';
import { EditSidebarBody } from '../sidebar/fields/EditProperties';
import { PropertiesSection } from '../sidebar/fields/EntryReadSections';
import SidebarSection, { SidebarPropertyRow } from '../sidebar/fields/SidebarSection';
import { tagChipColors } from '../../lib/tagChipColors';
import { AUX_VIEWS, ENTRY_ICON, TASKS_VIEW } from '../../lib/modules';
import ImageTile from '../images/ImageTile';
import CompactTaskRow from '../views/CompactTaskRow';

/** Open/closed state of the tag window's counts. */
const USAGE_OPEN_KEY = 'tag-window-usage-open';

/** A group's label with its count: "Entries · 5". */
const counted = (label: string, count: number) => `${label} · ${count}`;

/**
 * The tag window, in the collections' window (`ItemWindow`): the tag's name
 * in its colour as the heading, and on the left what carries it — the
 * entries (the rows of the Tags collection, in its order), the tasks and the
 * pictures, each group only where there is one; on the right its colour and
 * how often each kind uses it. A click on an entry or a picture opens it and
 * closes the window; a middle click opens it in a new tab and the window
 * stays. A task opens in the task dialog, over the window. "Open in New Tab"
 * shows the Tags collection with this tag expanded. Creating, renaming and
 * deleting tags stay in the collection.
 */
export default function TagPreview({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const tag = useTagMap().get(id);
  const entries = useEntryStore((s) => s.entries);
  const tagged = useEntriesByTag().get(id) ?? [];
  const rows = useEntryRows({ dateField: TAG_ENTRY_DATE });
  // Beside the properties column the rows are narrower than in a list of
  // their own: as in the left list, the blocks' info in its short form, and
  // the date alone before it while the blocks add something (`narrowMeta`).
  const narrowRows = useMemo(() => ({ ...rows, meta: rows.narrowMeta }), [rows]);
  const { render: renderEntry, menu: entryMenu } = useEntryItems(narrowRows, entries, 'short');
  const allTasks = useTaskStore((s) => s.tasks);
  const tasks = useMemo(() => sortLinkedTasks(allTasks.filter((task) => task.tags.includes(id))), [allTasks, id]);
  const allImages = useImageStore((s) => s.images);
  const images = useMemo(() => allImages.filter((image) => image.tags.includes(id)), [allImages, id]);
  const { open: openTask, dialog: taskDialog } = useTaskDialog();
  const frame = currentDueFrame();

  // Gone (deleted, in the trash, another vault): nothing left to show.
  useEffect(() => { if (!tag) onClose(); }, [tag, onClose]);
  if (!tag) return null;

  const total = tagged.length + tasks.length + images.length;
  /** A click on an entry row (its button) opens the entry: then the window goes. Middle clicks are `auxclick`s and leave it. */
  const closeOnOpen = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) onClose();
  };
  const countRow = (Icon: LucideIcon, label: string, count: number) => (
    <SidebarPropertyRow icon={<Icon size={14} />} label={label} value={String(count)} muted={count === 0} />
  );

  return (
    <>
      <ItemWindow
        title={t('preview.tagTitle')}
        onClose={onClose}
        footer={(
          <Button tone="jade" onClick={() => { openTab(tagView(id)); onClose(); }}>
            <PanelTopOpen size={14} /> {t('contextMenu.openInNewTab')}
          </Button>
        )}
        heading={(
          <>
            <span className="tag-window-dot" style={{ background: tagChipColors(tag.color)?.text ?? 'var(--text-muted)' }} />
            <h1 className={`${ENTRY_TITLE_HEADING_CLASSES} min-w-0 truncate`} title={tag.name}>{tag.name}</h1>
          </>
        )}
        main={(
          <>
            {/* A template or a view filter may still use the tag, so it is not called "unused". */}
            {total === 0 && <p className="text-xs text-subtle">{t('preview.tagEmpty')}</p>}

            {tagged.length > 0 && (
              <SidebarGroup label={counted(t('entries.label'), tagged.length)}>
                <div className="space-y-1.5" onClick={closeOnOpen}>
                  {tagged.map((e) => <Fragment key={e.id}>{renderEntry(e, 'row')}</Fragment>)}
                </div>
              </SidebarGroup>
            )}

            {tasks.length > 0 && (
              <SidebarGroup label={counted(t('nav.tasks'), tasks.length)}>
                <div className="space-y-1.5">
                  {tasks.map((task) => <CompactTaskRow key={task.id} task={task} frame={frame} onOpen={openTask} />)}
                </div>
              </SidebarGroup>
            )}

            {images.length > 0 && (
              <SidebarGroup label={counted(t('nav.images'), images.length)}>
                {/* The tiles of the Images collection, at its size: a compact tile would cut the names short. */}
                <div className="images-grid">
                  {images.map((image) => (
                    <span
                      key={image.id}
                      className="flex flex-col"
                      {...middleClickHandlers(() => openInNewTab({ type: 'images', id: image.id }))}
                    >
                      <ImageTile
                        file={image.file}
                        image={image}
                        onClick={() => { setActiveView({ type: 'images', id: image.id }); onClose(); }}
                      />
                    </span>
                  ))}
                </div>
              </SidebarGroup>
            )}
          </>
        )}
        side={(
          <EditSidebarBody>
            <PropertiesSection>
              <SidebarPropertyRow
                icon={<Palette size={14} />}
                label={t('preview.tagColor')}
                value={<span className={`${CHIP_CLASS} min-w-0`} style={chipStyle(tag.color)}><span className="truncate">{tag.name}</span></span>}
              />
              <SidebarPropertyRow
                icon={<Hash size={14} />}
                label={t('preview.tagUsed')}
                value={total > 0 ? t('preview.tagUsage', { count: total }) : t('preview.tagUnused')}
                muted={total === 0}
              />
            </PropertiesSection>
            <SidebarSection storageKey={USAGE_OPEN_KEY} label={t('preview.tagUsedBy')}>
              {countRow(ENTRY_ICON, t('entries.label'), tagged.length)}
              {countRow(TASKS_VIEW.icon, t('nav.tasks'), tasks.length)}
              {countRow(AUX_VIEWS.images.icon, t('nav.images'), images.length)}
            </SidebarSection>
          </EditSidebarBody>
        )}
      />
      {entryMenu}
      {taskDialog}
    </>
  );
}
