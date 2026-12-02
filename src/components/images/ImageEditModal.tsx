import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useImageStore } from '../../store/imageStore';
import { deletePicture, placesShowing } from '../../store/imageActions';
import { useUndoStore } from '../../store/undoStore';
import { useUIStore } from '../../store/uiStore';
import { imageSrc } from '../../lib/images';
import { imageRoleLabelKey, type ImageUse } from '../../lib/imageUsage';
import { displayTitle } from '../../lib/entryTitle';
import { AUX_VIEWS, ENTRY_ICON, TASKS_VIEW } from '../../lib/modules';
import { entryView } from '../../store/entryViews';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import type { ActiveView, VaultImage } from '../../types';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import EditDialogFooter from '../ui/EditDialogFooter';
import TagInput, { commitDraftTags, type DraftTag } from '../ui/TagInput';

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
 * Name, tags and note of a picture in "Images", and where it is used, each
 * place a click away. Deleting puts the picture in the trash with Undo; where
 * it is still shown in texts, image fields or task descriptions, or is an
 * entry's cover, it asks first, naming how many places keep it and show
 * "Image no longer available" and how many covers it is taken off (`deletePicture`).
 * Opened with `confirmDelete`, it starts at that question (the right-click
 * menu).
 */
export default function ImageEditModal({ file, image, confirmDelete = false, onClose }: {
  file: string;
  image: VaultImage | null;
  confirmDelete?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const pushUndo = useUndoStore((s) => s.push);
  const setActiveView = useUIStore((s) => s.setActiveView);
  const uses = useImageStore((s) => s.uses.get(file)) ?? [];
  const [name, setName] = useState(image?.name ?? '');
  const [tags, setTags] = useState<string[]>(image?.tags ?? []);
  // Tags typed here are created on saving, not before.
  const [draftTags, setDraftTags] = useState<DraftTag[]>([]);
  const [note, setNote] = useState(image?.note ?? '');
  const [asking, setAsking] = useState(confirmDelete);
  const [touched, setTouched] = useState({ hints: 0, covers: 0 });

  // Where it is used now, not as of the view's last scan; asked straight away, what deleting does there.
  useEffect(() => {
    void useImageStore.getState().refreshUses();
    if (confirmDelete) void placesShowing(file).then(({ hints, covers }) => setTouched({ hints: hints.length, covers: covers.length }));
  }, [confirmDelete, file]);

  const save = async () => {
    const finalTags = await commitDraftTags(tags, draftTags);
    await useImageStore.getState().saveDetails(file, { name: name.trim(), tags: finalTags, note });
    onClose();
  };

  // The places are read at the click, not taken from a scan that may be old.
  const askOrDelete = async () => {
    const { hints, covers } = await placesShowing(file);
    if (!hints.length && !covers.length) { await deleteNow(); return; }
    setTouched({ hints: hints.length, covers: covers.length });
    setAsking(true);
  };

  const deleteNow = async () => {
    await deletePicture(file, image, t('undo.imageDeleted'), pushUndo);
    onClose();
  };

  return (
    <Modal
      title={t('images.edit')}
      onClose={onClose}
      widthClassName="w-full max-w-md"
      bodyClassName="modal-body space-y-3"
      footer={asking ? (
        <>
          <p className="mr-auto text-xs text-soft">
            {[
              touched.hints > 0 ? t('images.leavesHint', { count: touched.hints }) : '',
              touched.covers > 0 ? t('images.coversTaken', { count: touched.covers }) : '',
            ].filter(Boolean).join(' ')}
          </p>
          <Button tone="neutral" onClick={() => setAsking(false)}>{t('common.cancel')}</Button>
          <Button tone="danger" onClick={deleteNow}>{t('common.delete')}</Button>
        </>
      ) : (
        <EditDialogFooter onDelete={() => void askOrDelete()} onCancel={onClose} onSave={() => void save()} />
      )}
    >
      <div className="image-edit-preview">
        <img src={imageSrc(file)} alt="" draggable={false} />
      </div>
      <p className="label-xs -mb-2">{t('images.name')}</p>
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
        placeholder={t('images.name')}
        className={`${OP_PROP_SELECT_CLASSES} selectable w-full`}
      />
      <div>
        <p className="label-xs mb-1">{t('nav.tags')}</p>
        <TagInput tags={tags} onChange={setTags} drafts={draftTags} onDraftsChange={setDraftTags} flush />
      </div>
      <div>
        <p className="label-xs mb-1">{t('images.note')}</p>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          className={`${OP_PROP_SELECT_CLASSES} selectable w-full resize-y`}
        />
      </div>
      <div>
        <p className="label-xs mb-1">{t('images.usedIn')}</p>
        {uses.length === 0 ? (
          <p className="text-xs text-subtle">{t('images.unused')}</p>
        ) : (
          <ul className="image-uses">
            {uses.map((use) => {
              const Icon = iconOf(use);
              const title = use.kind === 'entry' || use.kind === 'task' ? displayTitle(t, use.kind, use.title) : use.title;
              return (
                <li key={`${use.kind}:${use.id}:${use.role}`}>
                  <button type="button" className="image-use-row" onClick={() => { setActiveView(viewOf(use)); onClose(); }}>
                    <Icon size={14} className="text-subtle flex-shrink-0" />
                    <span className="flex-1 truncate">{title}</span>
                    {use.role !== 'content' && <span className="text-[11px] text-subtle">{t(imageRoleLabelKey(use.role))}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
