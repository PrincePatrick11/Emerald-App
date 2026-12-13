import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import RenameField from '../ui/RenameField';

/**
 * Setting a block's own title in place — in the shell above the block and in
 * the sidebar's block list alike. Enter or leaving the field keeps it (empty
 * removes the title), Escape drops the change; `onDone` gets the new title,
 * or `undefined` on Escape, exactly once.
 */
export default function BlockTitleField({ title, placeholder, className, onDone }: {
  title: string | null;
  /** What the type calls the block — the label while it has no title of its own. */
  placeholder: string;
  className: string;
  onDone: (title: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(title ?? '');
  const doneRef = useRef(false);
  const finish = (result: string | undefined) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone(result);
  };
  return (
    <RenameField
      value={value}
      onChange={setValue}
      onCommit={() => finish(value)}
      onCancel={() => finish(undefined)}
      placeholder={placeholder}
      ariaLabel={t('blocks.titlePlaceholder')}
      className={className}
    />
  );
}
