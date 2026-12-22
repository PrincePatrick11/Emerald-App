import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { Check, ChevronDown, ChevronRight, Plus, Smile } from '../../lib/emeraldIconSet';
import { useCategoryStore } from '../../store/categoryStore';
import { useEntryStore } from '../../store/entryStore';
import { categoryLabel } from '../../lib/categories';
import { displayTitle } from '../../lib/entryTitle';
import { formatEntryDate } from '../../lib/formatDate';
import { localMomentDate } from '../../lib/blocks/moment';
import { resolveProperty } from '../../lib/blocks/entryProperties';
import { tagListChange } from '../../lib/tagRefs';
import type { Entry } from '../../types';
import { ENTRY_TITLE_HEADING_CLASSES, ENTRY_TITLE_INPUT_CLASSES } from '../ui/EntryDetailFrame';
import { DateTimeField } from '../ui/DateField';
import TagInput from '../ui/TagInput';
import AddField from '../ui/AddField';
import { fromBlockTitle } from '../ui/FromBlockMark';
import { FaviconGlyph } from '../sidebar/fields/Favicon';
import { IconPicker } from '../sidebar/fields/EditProperties';
import { CategoryPicker, useEntryIconAndCategory } from '../sidebar/fields/CategoryFields';
import { useEntryBlockSources } from '../sidebar/fields/BlockSourced';
import { useCreateLinkedTask, useLinkedTasks } from '../sidebar/fields/LinkedTasksSection';
import { useTaskDialog } from '../../hooks/useTaskDialog';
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
 * are records of their own, which Cancel leaves alone.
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
    <div className={`entry-head${isEditing ? ' entry-head--edit' : ''}`}>
      <div className="entry-head-main">
        <EntryHeadIcon entry={entry} isEditing={isEditing} />
        <div className="entry-head-text">
          {isEditing ? (
            <input
              autoFocus
              type="text"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder={t('entries.untitled')}
              className={`${ENTRY_TITLE_INPUT_CLASSES} entry-head-title`}
            />
          ) : (
            <h1 className={`${ENTRY_TITLE_HEADING_CLASSES} entry-head-title`}>{displayTitle(t, 'entry', title)}</h1>
          )}
          {isEditing ? <EditSubline entry={entry} /> : <ReadSubline entry={entry} />}
        </div>
      </div>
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
    </div>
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
    <IconPicker
      label={label}
      value={entry.icon}
      onChange={setIcon}
      onRemove={() => setIcon('')}
      align="left"
      button={({ open, expanded }) => (
        <button
          type="button"
          className="entry-head-icon entry-head-icon--edit"
          aria-haspopup="menu"
          aria-expanded={expanded}
          aria-label={label}
          title={fromBlock ? `${label} · ${fromBlock}` : label}
          onClick={open}
        >
          {glyph ?? <Smile size={16} className="entry-head-icon-placeholder" />}
        </button>
      )}
    />
  );
}

/** The local moment a date field holds, from a stored ISO time; '' for none. */
function localMoment(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : format(date, "yyyy-MM-dd'T'HH:mm");
}

/** Reading: date and category as one quiet line. */
function ReadSubline({ entry }: { entry: Entry }) {
  const { t } = useTranslation();
  const category = useCategoryStore((s) => s.categories.find((c) => c.id === entry.category_id));
  const valid = !Number.isNaN(Date.parse(entry.created_at));
  const date = valid ? formatEntryDate(entry.created_at) : '';
  if (!date && !category) return null;
  return (
    <div className="entry-head-sub">
      {date && <span>{date}</span>}
      {date && category && <span aria-hidden>·</span>}
      {category && <span className="truncate">{category.emoji} {categoryLabel(t, category)}</span>}
    </div>
  );
}

/** Editing: the date (with its time) and the category as fields. */
function EditSubline({ entry }: { entry: Entry }) {
  const { t } = useTranslation();
  const setEntryDate = useEntryStore((s) => s.setEntryDate);
  const { setCategory } = useEntryIconAndCategory(entry.id);
  return (
    <div className="entry-head-sub entry-head-sub--edit">
      <DateTimeField
        value={localMoment(entry.created_at)}
        onChange={(moment) => {
          // The day already chosen (or "Today" on today) is no change: the minute-exact moment would cut the seconds off.
          if (!moment || moment === localMoment(entry.created_at)) return;
          const date = localMomentDate(moment);
          if (date) setEntryDate(entry.id, date).catch((e) => console.error('[EntryHead] date change failed:', e));
        }}
        clearable={false}
        align="left"
        show={formatEntryDate}
        ariaLabel={t('entryHead.changeDate')}
        className="prop-value-btn entry-head-field"
      />
      <CategoryPicker value={entry.category_id} onChange={setCategory} align="left" buttonClassName="entry-head-field" />
    </div>
  );
}

/** The tags: chips that open the tag window; editing, with "×", "+ Tag" and maybe "+ Task". */
function EntryHeadTags({ entry, isEditing, addTask }: { entry: Entry; isEditing: boolean; addTask?: () => void }) {
  const { t } = useTranslation();
  const updateEntry = useEntryStore((s) => s.updateEntry);
  const { blockTags } = useEntryBlockSources(entry);
  const tags = entry.tags ?? [];
  if (!isEditing) {
    if (tags.length === 0 && blockTags.length === 0) return null;
    return <div className="entry-head-tags"><TagInput tags={tags} onChange={() => {}} readOnly blockTags={blockTags} /></div>;
  }
  // Saved at once, one change after another: what this list adds and removes against the one it
  // was made from, applied to the tags as every earlier save left them — a quick second change
  // never overwrites a first one still being saved.
  const onChange = (next: string[], picked?: string) => {
    const change = tagListChange(tags, next, picked);
    void updateEntry(entry.id, (current) => ({ tags: change(current.tags ?? []) }));
  };
  return (
    <div className="entry-head-tags">
      <TagInput
        tags={tags}
        onChange={onChange}
        blockTags={blockTags}
        inline
        after={addTask && (
          <button type="button" className="head-add-pill" onClick={addTask}>
            <Plus size={12} />
            <span>{t('entryHead.taskShort')}</span>
          </button>
        )}
      />
    </div>
  );
}

/**
 * The entry's tasks, before its text: "Tasks · 1 of 3" over a row per task,
 * ticked off in reading too, a click on the title opens the task dialog.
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
  const { open: openTask, dialog } = useTaskDialog();
  const [unfolded, setUnfolded] = useState(false);
  if (tasks.length === 0 && !adding) return dialog;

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
                  onClick={() => openTask(task.id)}
                >
                  {name}
                </button>
              </div>
            );
          })}
        </>
      )}
      {/* Editing, a task can be added also while the done list is folded. */}
      {isEditing && (adding ? (
            <AddField
              autoFocus
              className="entry-tasks-add"
              placeholder={t('properties.addLinkedTask')}
              onAdd={create}
              onDone={() => onAddingChange(false)}
            />
          ) : (
            <button type="button" className="entry-task-row entry-task-add" onClick={() => onAddingChange(true)}>
              <Plus size={16} />
              <span>{t('entryHead.addTask')}</span>
            </button>
          ))}
      {dialog}
    </section>
  );
}
