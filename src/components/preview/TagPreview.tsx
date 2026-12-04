import { Fragment, useEffect, useMemo, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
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
import PreviewModal from '../ui/PreviewModal';
import ImageTile from '../images/ImageTile';
import CompactTaskRow from '../views/CompactTaskRow';

/** A group's label with its count: "Entries · 5". */
const counted = (label: string, count: number) => `${label} · ${count}`;

/**
 * The tag window: a tag's name and colour, how often it is used, and what
 * carries it — the entries (the rows of the Tags collection, in its order),
 * the tasks and the pictures, each group only where there is one. A click on
 * an entry or a picture opens it and closes the window; a middle click opens
 * it in a new tab and the window stays. A task opens in the task dialog, over
 * the window. "Open in New Tab" shows the Tags collection with this tag expanded.
 * Creating, renaming and deleting tags stay in the collection.
 */
export default function TagPreview({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const tag = useTagMap().get(id);
  const entries = useEntryStore((s) => s.entries);
  const tagged = useEntriesByTag().get(id) ?? [];
  const rows = useEntryRows({ dateField: TAG_ENTRY_DATE });
  const { render: renderEntry, menu: entryMenu } = useEntryItems(rows, entries);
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

  return (
    <>
      <PreviewModal
        title={t('preview.tagTitle')}
        onClose={onClose}
        onOpenInTab={() => { openTab(tagView(id)); onClose(); }}
        head={(
          <div className="flex items-center gap-3 min-w-0">
            <span className={`${CHIP_CLASS} min-w-0`} style={chipStyle(tag.color)}>
              <span className="truncate">{tag.name}</span>
            </span>
            {/* Without entries, tasks and pictures the line below says so; a template or a
                dashboard filter may still use the tag, so it is not called "unused". */}
            {total > 0 && <span className="text-xs text-muted flex-shrink-0">{t('preview.tagUsage', { count: total })}</span>}
          </div>
        )}
      >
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
            <div className="flex flex-wrap gap-2">
              {images.map((image) => (
                <span
                  key={image.id}
                  className="flex"
                  {...middleClickHandlers(() => openInNewTab({ type: 'images', id: image.id }))}
                >
                  <ImageTile
                    file={image.file}
                    image={image}
                    compact
                    onClick={() => { setActiveView({ type: 'images', id: image.id }); onClose(); }}
                  />
                </span>
              ))}
            </div>
          </SidebarGroup>
        )}
      </PreviewModal>
      {entryMenu}
      {taskDialog}
    </>
  );
}

