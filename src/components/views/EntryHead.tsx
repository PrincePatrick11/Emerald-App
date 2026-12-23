import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, ChevronRight } from '../../lib/emeraldIconSet';
import { useEntryStore } from '../../store/entryStore';
import { displayTitle } from '../../lib/entryTitle';
import { resolveProperty } from '../../lib/blocks/entryProperties';
import type { Entry } from '../../types';
import { ENTRY_TITLE_HEADING_CLASSES } from '../ui/EntryDetailFrame';
import PageHead, { HeadAddPill, PageHeadIcon, PageHeadTitle } from '../ui/PageHead';
import { fromBlockTitle } from '../ui/FromBlockMark';
import { FaviconGlyph } from '../sidebar/fields/Favicon';
import { useEntryIconAndCategory } from '../sidebar/fields/CategoryFields';
import { useEntryBlockSources } from '../sidebar/fields/BlockSourced';
import { useCreateLinkedTask, useLinkedTasks } from '../sidebar/fields/LinkedTasksSection';
import { useAreaId, useShowHere } from '../layout/areas/AreaContext';
import { taskView } from '../../store/entryViews';
import { openInNewTab } from '../../store/tabStore';
import { middleClickHandlers } from '../../lib/mouseButtons';
import HeadSubline from './HeadSubline';
import HeadTags from './HeadTags';
import TaskAddRow from './TaskAddRow';
import TaskCheck from './TaskCheck';

/**
 * The head of an entry, above its text (Z46): the icon at the left, beside it
 * the title and under it the date and the category; below them the tags and,
 * once the entry has tasks, its tasks.
 *
 * Reading, the icon stands free and may reach past title and date line; date
 * and category are a quiet line. Editing, the icon sits in a square that opens
 * the icon menu (a quiet placeholder without one), the date opens a calendar
 * with the time of day (the creation date, the entry's date), the category its
 * menu, the tags carry their "×" and "+ Tag", and "+ Task" adds a task linked
 * to the entry. Icon, date, category and tags are written straight to the
 * store, like every field outside the text, and Cancel restores them; tasks
 * are records of their own, which Cancel leaves alone — except those a
 * template brought in this edit (`withdrawTemplateTasks`).
 */
export default function EntryHead({ entry, isEditing, title, onTitleChange }: {
  entry: Entry;
  isEditing: boolean;
  /** Editing: the page's local title; reading: the saved one. */
  title: string;
  onTitleChange: (title: string) => void;
}) {
  const { t } = useTranslation();
  const [addingTask, setAddingTask] = useState(false);
  // A task being added belongs to the edit: the next one starts without the field.
  useEffect(() => { if (!isEditing) setAddingTask(false); }, [isEditing]);
  const hasTasks = useLinkedTasks(entry.id).length > 0;
  return (
    <PageHead
      isEditing={isEditing}
      icon={<EntryHeadIcon entry={entry} isEditing={isEditing} />}
      title={isEditing ? (
        <PageHeadTitle autoFocus value={title} onChange={onTitleChange} placeholder={t('entries.untitled')} />
      ) : (
        <h1 className={`${ENTRY_TITLE_HEADING_CLASSES} entry-head-title`}>{displayTitle(t, 'entry', title)}</h1>
      )}
      sub={<EntrySubline entry={entry} isEditing={isEditing} />}
    >
      <EntryHeadTags
        entry={entry}
        isEditing={isEditing}
        // Without tasks "+ Task" stands with the tags; with them, at the end of their list.
        addTask={isEditing && !hasTasks && !addingTask ? () => setAddingTask(true) : undefined}
      />
      <EntryTasks
        key={entry.id}
        entryId={entry.id}
        isEditing={isEditing}
        adding={isEditing && addingTask}
        onAddingChange={setAddingTask}
      />
    </PageHead>
  );
}

/** The icon: free while reading, in a square that opens the icon menu while editing. */
function EntryHeadIcon({ entry, isEditing }: { entry: Entry; isEditing: boolean }) {
  const { t } = useTranslation();
  const blocks = useEntryBlockSources(entry);
  const { setIcon } = useEntryIconAndCategory(entry.id);
  const suggestion = blocks.suggestions.icon;
  const icon = resolveProperty(entry.icon, suggestion, null);
  const fromBlock = icon?.source === 'block' ? fromBlockTitle(t, blocks.blockName(icon.blockId ?? '')) : undefined;
  const glyph = icon ? <FaviconGlyph value={icon.value} className="entry-head-glyph" /> : null;

  if (!isEditing) {
    if (!glyph) return null;
    return <span className="entry-head-icon" title={fromBlock}>{glyph}</span>;
  }
  // A block's icon that may not be overridden: shown in its square, nothing to choose.
  if (suggestion && !suggestion.overridable) {
    return <span className="entry-head-icon entry-head-icon--edit entry-head-icon--fixed" title={fromBlock}>{glyph}</span>;
  }
  const label = t(icon ? 'entryHead.changeIcon' : 'entryHead.chooseIcon');
  return (
    <PageHeadIcon
      label={label}
      title={fromBlock ? `${label} · ${fromBlock}` : label}
      glyph={glyph}
      value={entry.icon}
      onChange={setIcon}
      onRemove={() => setIcon('')}
    />
  );
}

/** Date and category; editing, both write straight to the store. */
function EntrySubline({ entry, isEditing }: { entry: Entry; isEditing: boolean }) {
  const setEntryDate = useEntryStore((s) => s.setEntryDate);
  const { setCategory } = useEntryIconAndCategory(entry.id);
  return (
    <HeadSubline
      isEditing={isEditing}
      createdAt={entry.created_at}
      categoryId={entry.category_id}
      onDateChange={(date) => { setEntryDate(entry.id, date).catch((e) => console.error('[EntryHead] date change failed:', e)); }}
      onCategoryChange={setCategory}
    />
  );
}

/** The entry's tags and those its blocks bring; editing, maybe with "+ Task" behind "+ Tag". */
function EntryHeadTags({ entry, isEditing, addTask }: { entry: Entry; isEditing: boolean; addTask?: () => void }) {
  const { t } = useTranslation();
  const updateEntry = useEntryStore((s) => s.updateEntry);
  const { blockTags } = useEntryBlockSources(entry);
  return (
    <HeadTags
      tags={entry.tags ?? []}
      isEditing={isEditing}
      onChange={(change) => void updateEntry(entry.id, (current) => ({ tags: change(current.tags ?? []) }))}
      blockTags={blockTags}
      after={addTask && <HeadAddPill label={t('entryHead.taskShort')} onClick={addTask} />}
    />
  );
}

/**
 * The entry's tasks, before its text: "Tasks · 1 of 3" over a row per task,
 * ticked off in reading too, a click on the title opens the task's page.
 * Editing adds "+ Add task" below. With every task done the list folds to one
 * line, "Tasks · 3 of 3 ✓", that opens it again. Without tasks there is no
 * list — unless a task is being added (`adding`, from the head's "+ Task").
 */
function EntryTasks({ entryId, isEditing, adding, onAddingChange }: {
  entryId: string;
  isEditing: boolean;
  adding: boolean;
  onAddingChange: (adding: boolean) => void;
}) {
  const { t } = useTranslation();
  const tasks = useLinkedTasks(entryId);
  const create = useCreateLinkedTask(entryId);
  const showHere = useShowHere();
  const areaId = useAreaId();
  const [unfolded, setUnfolded] = useState(false);
  if (tasks.length === 0 && !adding) return null;

  const done = tasks.filter((task) => task.completed).length;
  const allDone = tasks.length > 0 && done === tasks.length;
  const label = tasks.length > 0 ? t('entryHead.tasksCount', { done, total: tasks.length }) : t('entryHead.tasks');
  const folded = allDone && !unfolded && !adding;

  return (
    <section className="entry-tasks" aria-label={t('entryHead.tasks')}>
      {allDone ? (
        <button
          type="button"
          className="entry-tasks-label entry-tasks-label--toggle"
          aria-expanded={!folded}
          onClick={() => setUnfolded(folded)}
        >
          {folded ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
          <span>{label}</span>
          <Check size={12} className="entry-tasks-done-mark" />
        </button>
      ) : (
        <div className="entry-tasks-label">{label}</div>
      )}
      {!folded && (
        <>
          {tasks.map((task) => {
            const name = displayTitle(t, 'task', task.title);
            return (
              <div key={task.id} className="entry-task-row">
                <TaskCheck task={task} />
                <button
                  type="button"
                  className={`entry-task-title${task.completed ? ' entry-task-title--done' : ''}`}
                  title={name}
                  onClick={() => showHere(taskView(task.id))}
                  {...middleClickHandlers(() => openInNewTab(taskView(task.id), { area: areaId }))}
                >
                  {name}
                </button>
              </div>
            );
          })}
        </>
      )}
      {/* Editing, a task can be added also while the done list is folded. */}
      {isEditing && <TaskAddRow adding={adding} onAddingChange={onAddingChange} onAdd={create} />}
    </section>
  );
}
