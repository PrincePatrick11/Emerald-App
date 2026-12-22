import { useTranslation } from 'react-i18next';
import { Plus } from '../../lib/emeraldIconSet';
import AddField from '../ui/AddField';

/**
 * The end of a head's task list while editing: "+ Add task", and in its place
 * the field that takes the titles while one is being added. An entry's tasks
 * (`EntryHead`) and those a template brings (`TemplateTasks`).
 */
export default function TaskAddRow({ adding, onAddingChange, onAdd }: {
  adding: boolean;
  onAddingChange: (adding: boolean) => void;
  onAdd: (title: string) => void | Promise<unknown>;
}) {
  const { t } = useTranslation();
  if (adding) {
    return (
      <AddField
        autoFocus
        className="entry-tasks-add"
        placeholder={t('properties.addLinkedTask')}
        onAdd={onAdd}
        onDone={() => onAddingChange(false)}
      />
    );
  }
  return (
    <button type="button" className="entry-task-row entry-task-add" onClick={() => onAddingChange(true)}>
      <Plus size={16} />
      <span>{t('entryHead.addTask')}</span>
    </button>
  );
}
