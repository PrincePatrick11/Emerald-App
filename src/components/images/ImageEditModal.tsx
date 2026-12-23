import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileImage, Ruler } from '../../lib/emeraldIconSet';
import { useImageStore } from '../../store/imageStore';
import { deletePicture, placesShowing } from '../../store/imageActions';
import { useUndoStore } from '../../store/undoStore';
import { setActiveView } from '../../store/tabStore';
import { imageSrc, storedImageName } from '../../lib/images';
import { imageRoleLabelKey, type ImageUse } from '../../lib/imageUsage';
import { displayTitle } from '../../lib/entryTitle';
import { AUX_VIEWS, ENTRY_ICON, TASKS_VIEW } from '../../lib/modules';
import { entryView } from '../../store/entryViews';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import { formatEntryDate } from '../../lib/formatDate';
import { formatBytes } from '../../lib/helpers';
import { reportSaveError } from '../../store/saveNoticeStore';
import { useDiscardGuard } from '../../hooks/useDiscardGuard';
import type { ActiveView, VaultImage } from '../../types';
import ItemWindow from '../ui/ItemWindow';
import Button from '../ui/Button';
import EditDialogFooter from '../ui/EditDialogFooter';
import TagInput, { commitDraftTags, type DraftTag } from '../ui/TagInput';
import PageHead, { PageHeadSub, PageHeadTags, PageHeadTitle } from '../ui/PageHead';
import { SidebarGroup } from '../ui/SidebarColumn';
import { EditSidebarBody } from '../sidebar/fields/EditProperties';
import SidebarSection, { SidebarEmpty, SidebarItemRow, SidebarPropertyRow } from '../sidebar/fields/SidebarSection';

/** Open/closed state of a picture's "Used in" and "File". */
const USES_OPEN_KEY = 'image-window-uses-open';
const FILE_OPEN_KEY = 'image-window-file-open';

/** A picture file's format and size, "PNG · 24 KB": the format from the stored name's ending, the size from the vault's folder as the picture store holds it; `null` without either. */
function useFileInfo(file: string): string | null {
  const { t } = useTranslation();
  const name = storedImageName(file);
  const bytes = useImageStore((s) => (name ? s.files.find((f) => f.name === name)?.bytes : undefined));
  const format = name?.includes('.') ? name.split('.').pop()!.toUpperCase() : '';
  if (bytes === undefined) return format || null;
  const size = formatBytes(bytes, [t('common.bytes'), t('common.kilobytes'), t('common.megabytes')]);
  return format ? `${format} · ${size}` : size;
}

/** The icon of a place of use: an entry, the templates, the custom blocks, the tasks. */
function iconOf(use: ImageUse) {
  if (use.kind === 'entry') return ENTRY_ICON;
  if (use.kind === 'task') return TASKS_VIEW.icon;
  if (use.kind === 'template') return AUX_VIEWS.templates.icon;
  return AUX_VIEWS.blocks.icon;
}

/** Where a place of use opens. */
function viewOf(use: ImageUse): ActiveView {
  switch (use.kind) {
    case 'entry': return entryView(use.id);
    case 'template': return { type: 'templates', id: use.id };
    case 'blockDefinition': return { type: 'blocks', id: use.id };
    case 'task': return { type: 'tasks', id: use.id };
  }
}

/**
 * A picture of "Images" in the collections' window (`ItemWindow`): a head
 * like an entry's without an icon field — its name, when it was added, its
 * tags with "+ Tag" — then the picture and its note; on the right
 * only what the head does not say: the file's size and format, and where it
 * is used, each place a click away.
 * Changes wait for "Save"; Cancel, the X and Escape ask before they let go of
 * unsaved ones (`useDiscardGuard`), and so does following a place of use.
 * Deleting puts the picture in the trash with Undo; where it is still shown
 * in texts, image fields or task descriptions, it asks first, naming how
 * many places keep it and show "Image no longer available" (`deletePicture`). Opened
 * with `confirmDelete`, it starts at that question (the right-click menu).
 */
export default function ImageEditModal({ file, image, confirmDelete = false, onClose }: {
  file: string;
  image: VaultImage | null;
  confirmDelete?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const pushUndo = useUndoStore((s) => s.push);
  const uses = useImageStore((s) => s.uses.get(file)) ?? [];
  const [start] = useState(() => ({ name: image?.name ?? '', tags: image?.tags ?? [], note: image?.note ?? '' }));
  const [name, setName] = useState(start.name);
  const [tags, setTags] = useState<string[]>(start.tags);
  // Tags typed here are created on saving, not before.
  const [draftTags, setDraftTags] = useState<DraftTag[]>([]);
  // A tag name typed but not confirmed: an unsaved change; Save takes it where Enter would.
  const [pendingTag, setPendingTag] = useState('');
  const [note, setNote] = useState(start.note);
  const [confirmingDelete, setConfirmingDelete] = useState(confirmDelete);
  const [touched, setTouched] = useState(0);
  const src = imageSrc(file);
  // `unreadable`: the WebView could not show the file, so its size stays unknown.
  const [pixels, setPixels] = useState<{ width: number; height: number } | 'unreadable' | null>(null);
  const fileInfo = useFileInfo(file);

  const dirty = name !== start.name || note !== start.note || !!pendingTag.trim()
    || tags.length !== start.tags.length || tags.some((id, i) => id !== start.tags[i]);
  const { guard, close, question } = useDiscardGuard(dirty, onClose);
  // The question about unsaved changes (the app is closing) goes before the one about deleting.
  const askingDelete = confirmingDelete && !question;

  // Where it is used now, not as of the view's last scan; asked straight away, what deleting does there.
  useEffect(() => {
    void useImageStore.getState().refreshUses();
    if (confirmDelete) void placesShowing(file).then((hints) => setTouched(hints.length));
  }, [confirmDelete, file]);

  const save = async () => {
    try {
      const finalTags = await commitDraftTags(tags, draftTags, pendingTag);
      await useImageStore.getState().saveDetails(file, { name: name.trim(), tags: finalTags, note });
    } catch (e) {
      reportSaveError(e, '[ImageEditModal] saving the picture');
      return;
    }
    onClose();
  };

  // The places are read at the click, not taken from a scan that may be old.
  const askOrDelete = async () => {
    const hints = await placesShowing(file);
    if (!hints.length) { await deleteNow(); return; }
    setTouched(hints.length);
    setConfirmingDelete(true);
  };

  const deleteNow = async () => {
    await deletePicture(file, image, t('undo.imageDeleted'), pushUndo);
    onClose();
  };

  return (
    <ItemWindow
      title={t('images.window')}
      // While the delete question stands, Escape and the X step back from it.
      onClose={askingDelete ? () => setConfirmingDelete(false) : close}
      footer={askingDelete ? (
        <>
          <p className="mr-auto text-xs text-soft">
            {touched > 0 ? t('images.leavesHint', { count: touched }) : ''}
          </p>
          <Button tone="neutral" onClick={() => setConfirmingDelete(false)}>{t('common.cancel')}</Button>
          <Button tone="danger" onClick={deleteNow}>{t('common.delete')}</Button>
        </>
      ) : (
        <EditDialogFooter onDelete={() => void askOrDelete()} onCancel={close} onSave={() => void save()} unsaved={dirty} discard={question} />
      )}
      heading={(
        // A head like an entry's without an icon field (Z50, way 1): the name, the date quiet under it, the tags below.
        <PageHead
          isEditing
          title={(
            <PageHeadTitle
              autoFocus
              value={name}
              onChange={setName}
              onEnter={() => void save()}
              placeholder={t('images.unnamed')}
              ariaLabel={t('images.name')}
            />
          )}
          sub={image && <PageHeadSub>{t('images.addedOn', { date: formatEntryDate(image.created_at) })}</PageHeadSub>}
        >
          <PageHeadTags>
            <TagInput
              tags={tags}
              onChange={setTags}
              drafts={draftTags}
              onDraftsChange={setDraftTags}
              pending={pendingTag}
              onPendingChange={setPendingTag}
              inline
            />
          </PageHeadTags>
        </PageHead>
      )}
      main={(
        <>
          <div className="image-window-picture">
            <img src={src} alt="" draggable={false} onLoad={(e) => setPixels({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })} onError={() => setPixels('unreadable')} />
          </div>
          <SidebarGroup label={t('images.note')}>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              aria-label={t('images.note')}
              className={`${OP_PROP_SELECT_CLASSES} selectable w-full resize-y`}
            />
          </SidebarGroup>
        </>
      )}
      side={(
        <EditSidebarBody>
          <SidebarSection storageKey={FILE_OPEN_KEY} label={t('images.file')}>
            <SidebarPropertyRow icon={<Ruler size={14} />} label={t('images.size')} value={pixels === null ? '…' : pixels === 'unreadable' ? '–' : t('images.pixels', pixels)} muted={pixels === null || pixels === 'unreadable'} />
            <SidebarPropertyRow icon={<FileImage size={14} />} label={t('images.format')} value={fileInfo ?? '…'} muted={!fileInfo} />
          </SidebarSection>
          <SidebarSection storageKey={USES_OPEN_KEY} label={t('images.usedIn')} count={uses.length}>
            {uses.length === 0 && <SidebarEmpty>{t('images.unused')}</SidebarEmpty>}
            {uses.map((use) => {
              const Icon = iconOf(use);
              const title = use.kind === 'entry' || use.kind === 'task' ? displayTitle(t, use.kind, use.title) : use.title;
              return (
                <SidebarItemRow
                  key={`${use.kind}:${use.id}:${use.role}`}
                  icon={<Icon size={14} />}
                  label={title}
                  title={title}
                  meta={use.role !== 'content' ? t(imageRoleLabelKey(use.role)) : undefined}
                  onClick={() => guard(() => { setActiveView(viewOf(use)); onClose(); })}
                />
              );
            })}
          </SidebarSection>
        </EditSidebarBody>
      )}
    />
  );
}
