import { useTranslation } from 'react-i18next';
import { useTaskStore } from '../../store/taskStore';
import { displayTitle } from '../../lib/entryTitle';
import type { Task } from '../../types';
import { ENTRY_TITLE_HEADING_CLASSES } from '../ui/EntryDetailFrame';
import PageHead, { PageHeadTitle } from '../ui/PageHead';
import HeadSubline from './HeadSubline';
import HeadTags from './HeadTags';
import TaskCheck from './TaskCheck';

/**
 * The head of a task's page, built like an entry's (`EntryHead`): a large
 * tick where the entry has its icon, beside it the title and under it the
 * creation date and the category, below them the tags. The tick acts at once, reading and editing.
 * Date, category and tags are written straight to the store, like an entry's, and
 * Cancel restores them.
 */
export default function TaskHead({ task, isEditing, title, onTitleChange }: {
  task: Task;
  isEditing: boolean;
  /** Editing: the page's local title; reading: the saved one. */
  title: string;
  onTitleChange: (title: string) => void;
}) {
  const { t } = useTranslation();
  const updateTask = useTaskStore((s) => s.updateTask);
  const update = (change: Parameters<typeof updateTask>[1]) => {
    updateTask(task.id, change).catch((e: unknown) => console.error('[TaskHead] saving failed:', e));
  };
  const done = task.completed ? ' line-through' : '';
  return (
    <PageHead
      isEditing={isEditing}
      icon={<span className="entry-head-icon"><TaskCheck task={task} size={30} className="entry-head-check" /></span>}
      title={isEditing ? (
        <PageHeadTitle
          autoFocus
          value={title}
          onChange={onTitleChange}
          placeholder={t('tasks.untitled')}
          ariaLabel={t('tasks.titleLabel')}
        />
      ) : (
        <h1 className={`${ENTRY_TITLE_HEADING_CLASSES} entry-head-title${done}`}>{displayTitle(t, 'task', title)}</h1>
      )}
      sub={(
        <HeadSubline
          isEditing={isEditing}
          createdAt={task.created_at}
          categoryId={task.category_id}
          onDateChange={(date) => update({ created_at: date.toISOString() })}
          onCategoryChange={(category_id) => update({ category_id })}
        />
      )}
    >
      <HeadTags
        tags={task.tags}
        isEditing={isEditing}
        onChange={(change) => update((current) => ({ tags: change(current.tags) }))}
      />
    </PageHead>
  );
}
