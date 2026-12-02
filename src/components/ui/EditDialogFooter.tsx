import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import Button from './Button';

/**
 * The action row of a dialog that edits one thing (a category, a symbol, a
 * picture, a dashboard's settings, a task): Delete on the far left — only with
 * `onDelete` —, then Cancel and Save. A dialog that saves as it changes (a
 * task's) has neither: it passes a `note` instead, on the right. A `Modal`'s `footer`.
 */
export default function EditDialogFooter({ onDelete, onCancel, onSave, saveDisabled, saveLabel, note }: {
  onDelete?: () => void;
  /** A quiet line on the right, for a dialog without Save (when it was created, that it saves at once). */
  note?: ReactNode;
} & (
  | {
      onCancel: () => void;
      onSave: () => void;
      saveDisabled?: boolean;
      /** The confirming button's label, "Save" by default ("Create" for a new task). */
      saveLabel?: string;
    }
  | { onCancel?: undefined; onSave?: undefined; saveDisabled?: undefined; saveLabel?: undefined }
)) {
  const { t } = useTranslation();
  return (
    <>
      {onDelete && (
        <Button tone="danger" className="mr-auto" onClick={onDelete}>
          <Trash2 size={14} /> {t('common.delete')}
        </Button>
      )}
      {note && <span className="text-xs text-subtle">{note}</span>}
      {onCancel && <Button tone="neutral" onClick={onCancel}>{t('common.cancel')}</Button>}
      {onSave && <Button tone="jade" onClick={onSave} disabled={saveDisabled}>{saveLabel ?? t('common.save')}</Button>}
    </>
  );
}
