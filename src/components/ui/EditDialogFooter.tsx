import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from '../../lib/emeraldIconSet';
import Button from './Button';
import InlineConfirm from './InlineConfirm';

/**
 * The action row of a dialog that edits one thing (a category, a symbol, a
 * picture, a view's settings, a task): Delete on the far left — only with
 * `onDelete` —, an optional quiet `note`, then Cancel and Save. Every such
 * dialog saves only on Save. With `discard` (`useDiscardGuard`'s `question`)
 * the row is the question before unsaved changes are let go of instead:
 * "Discard changes?", Keep editing, Discard. A `Modal`'s `footer`.
 */
export default function EditDialogFooter({ onDelete, onCancel, onSave, saveDisabled, saveLabel, note, discard }: {
  onDelete?: () => void;
  onCancel: () => void;
  onSave: () => void;
  saveDisabled?: boolean;
  /** The confirming button's label, "Save" by default ("Create" for a new task). */
  saveLabel?: string;
  /** A quiet line before the buttons (when a task was created). */
  note?: ReactNode;
  /** Shown, the row asks whether to discard the unsaved changes. */
  discard?: { onKeep: () => void; onDiscard: () => void };
}) {
  const { t } = useTranslation();
  if (discard) {
    return (
      <span className="ml-auto">
        <InlineConfirm
          message={t('common.discardChanges')}
          confirmLabel={t('leaveGuard.discard')}
          cancelLabel={t('leaveGuard.stay')}
          onConfirm={discard.onDiscard}
          onCancel={discard.onKeep}
        />
      </span>
    );
  }
  return (
    <>
      {onDelete && (
        <Button tone="danger" className="mr-auto" onClick={onDelete}>
          <Trash2 size={14} /> {t('common.delete')}
        </Button>
      )}
      {note && <span className={`text-xs text-subtle${onDelete ? '' : ' mr-auto'}`}>{note}</span>}
      <Button tone="neutral" onClick={onCancel}>{t('common.cancel')}</Button>
      <Button tone="jade" onClick={onSave} disabled={saveDisabled}>{saveLabel ?? t('common.save')}</Button>
    </>
  );
}
