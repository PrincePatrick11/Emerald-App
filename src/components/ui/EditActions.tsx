import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Pencil, Trash2, X } from '../../lib/emeraldIconSet';
import { entryBlockSummary } from '../../lib/blocks/entrySummary';
import { useUIStore } from '../../store/uiStore';
import { editInArea, useAreaView } from '../../store/tabStore';
import { useAreaId } from '../layout/areas/AreaContext';
import { findEntry, useEntryStore } from '../../store/entryStore';
import { useEditUnsaved } from '../../hooks/useUnsaved';
import Button from './Button';
import UnsavedDot from './UnsavedDot';
import { registerEditStart } from '../../lib/editStart';

/**
 * Done, Delete, Cancel: the buttons of every editing mode, in the head of an
 * entry (`EntryDetailFrame`) and of the library pages (`LibraryPageFrame`).
 * "Done" is the one filled primary action, Delete and Cancel are squares beside
 * it (`.edit-bar-*`). Without `onDelete` the Delete button is absent, with
 * `deleteBlocked` it stands greyed out with that reason as its tooltip; `busy`
 * disables Done while saving is in progress; `unsaved` puts the dot for unsaved
 * changes at the left of Done (`UnsavedDot`). All three follow
 * `uiStore.editLocked` — something is writing that is about to replace the
 * page — drawn as disabled and at click time: the lock applies from the click
 * that sets it, not only once the buttons are drawn as locked.
 *
 * Own classes instead of `Button`: its tone levels are tinted buttons with
 * 11px type for row actions; the editing mode has exactly one filled primary
 * action with 13px type. The height is the same (`--control-h`).
 */
export function EditActionButtons({ onDone, onDelete, deleteBlocked, onCancel, busy, doneTitle, unsaved = false }: {
  onDone: () => void;
  onDelete?: () => void;
  /** Why Delete cannot be used right now (the start view). */
  deleteBlocked?: string;
  onCancel: () => void;
  busy?: boolean;
  /** What Done does, where it is more than "Done" (a view: show it). */
  doneTitle?: string;
  /** The page carries unsaved changes. */
  unsaved?: boolean;
}) {
  const { t } = useTranslation();
  const locked = useUIStore((s) => s.editLocked);
  const unlessLocked = (run: () => void) => () => {
    if (!useUIStore.getState().editLocked) run();
  };
  return (
    <div className="flex items-center gap-1.5 flex-shrink-0">
      {unsaved && <UnsavedDot className="mr-1.5" />}
      <button type="button" className="edit-bar-done edit-bar-done--inline" disabled={busy || locked} title={doneTitle ?? t('editor.done')} onClick={unlessLocked(onDone)}>
        <Check size={14} />
        <span>{t('editor.done')}</span>
      </button>
      {onDelete && (
        // The reason hangs on a wrapper: a disabled square lets no mouse reach it.
        <span className="flex" title={deleteBlocked}>
          <button
            type="button"
            className="edit-bar-icon edit-bar-icon--danger"
            disabled={locked || !!deleteBlocked}
            title={deleteBlocked ? undefined : t('editor.delete')}
            aria-label={deleteBlocked ? `${t('editor.delete')} – ${deleteBlocked}` : t('editor.delete')}
            onClick={unlessLocked(onDelete)}
          >
            <Trash2 size={14} />
          </button>
        </span>
      )}
      <button type="button" className="edit-bar-icon" disabled={locked} title={t('editor.cancel')} aria-label={t('editor.cancel')} onClick={unlessLocked(onCancel)}>
        <X size={14} />
      </button>
    </div>
  );
}

/**
 * "Edit": the button of every read view that can be edited — an entry and a
 * language of the lexicon. Edited in another area already, it goes there
 * (`editInArea`): one record is edited in one place. `lockedTitle` disables it and says why (an entry
 * locked by a loaded sigil).
 */
export function EditButton({ onEdit, lockedTitle }: { onEdit: () => void; lockedTitle?: string }) {
  const { t } = useTranslation();
  const locked = lockedTitle !== undefined;
  // The shortcut for "Edit" does what this button does, in its area.
  const areaId = useAreaId();
  const edit = useRef(onEdit);
  edit.current = onEdit;
  useEffect(() => (locked ? undefined : registerEditStart(areaId, () => edit.current())), [areaId, locked]);
  return (
    // The tooltip hangs on a wrapper: a locked tone button lets no mouse
    // reach it (`disabled:pointer-events-none`).
    <span className="flex flex-shrink-0" title={lockedTitle}>
      <Button tone="amber" disabled={locked} title={locked ? undefined : t('editor.edit')} onClick={onEdit}>
        <Pencil size={14} />
        <span>{t('editor.edit')}</span>
      </Button>
    </span>
  );
}

/**
 * The editing buttons of the open entry or task: "Edit" while reading, Done/Delete/Cancel
 * while editing — the latter call what the page registered (`useEditActions`),
 * so leaving with changes asks exactly as before.
 */
export function EntryEditActions() {
  const { t } = useTranslation();
  const areaId = useAreaId();
  const activeView = useAreaView(areaId);
  const editActions = useUIStore((s) => s.editActions[areaId]);
  const unsaved = useEditUnsaved(activeView);
  const entry = useEntryStore((s) => (activeView.id ? findEntry(s.entries, activeView.id) : undefined));

  if (!activeView.id) return null;

  if (activeView.mode === 'edit') {
    if (!editActions) return null;
    const { onSave, onDelete, onCancel } = editActions;
    return (
      <EditActionButtons
        onDone={() => void onSave()}
        onDelete={onDelete && (() => void onDelete())}
        onCancel={() => void onCancel()}
        unsaved={unsaved}
      />
    );
  }

  // An entry a block locks (interface 6) cannot be edited. The button stays
  // and says why it does nothing, in the words of the block that locks it.
  const effects = entry ? entryBlockSummary(entry).effects : null;
  return (
    <EditButton
      onEdit={() => editInArea(areaId, activeView)}
      lockedTitle={effects?.lockEntry ? t(effects.lockReasonKey ?? 'editor.lockedByBlock') : undefined}
    />
  );
}
