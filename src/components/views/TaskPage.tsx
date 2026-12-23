import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { displayTitle } from '../../lib/entryTitle';
import { EDIT_ENDED, useEntryEditor } from '../../hooks/useEntryEditor';
import { useEditActions } from '../../hooks/useEditActions';
import { deleteTaskWithUndo } from '../../store/entryActions';
import { taskView } from '../../store/entryViews';
import { guardKey } from '../../store/leaveGuardStore';
import { reportSaveError } from '../../store/saveNoticeStore';
import type { WriteOptions } from '../../lib/stamp';
import { saveTaskEdit, taskEditFields, type TaskEditFields } from '../../store/taskEdit';
import { useTaskStore } from '../../store/taskStore';
import type { Task } from '../../types';
import { TextEditor, TextEditorHostContext, useTextEditorHost } from '../editors/text';
import { useOwnView, useShowHere } from '../layout/areas/AreaContext';
import { taskPropertiesSections } from '../sidebar/panels/taskPropertiesSections';
import { EntryEditActions } from '../ui/EditActions';
import LibraryPageFrame from '../ui/LibraryPageFrame';
import TaskHead from './TaskHead';

/** The key the description's editor reports to its host under. */
const DESCRIPTION_KEY = 'task-description';

/**
 * A task's page (`{ type: 'tasks', id }`), read and edited like an entry's
 * (`EntryView`): the same autosave, baseline and question on leaving
 * (`useEntryEditor`), so Done, Cancel and the dot for unsaved changes mean the
 * same here. "Back" leads to the Tasks list. Its caller keys it by the task.
 */
export default function TaskPage({ task }: { task: Task }) {
  const { t } = useTranslation();
  const activeView = useOwnView();
  const showHere = useShowHere();
  const isEditing = activeView.mode === 'edit';

  const [title, setTitle] = useState(task.title);
  const [ready, setReady] = useState(false);
  const [editorEpoch, setEditorEpoch] = useState(0);
  /** The title this page is saving itself: its arrival in the store must not undo what was typed since. */
  const ownTitle = useRef<string | null>(null);

  const save = (id: string, patch: Partial<TaskEditFields>, options?: WriteOptions) => {
    if (patch.title !== undefined) ownTitle.current = patch.title;
    return saveTaskEdit(id, patch, options);
  };

  const { triggerAutoSave, cancelAutoSave, flushAutoSave, restoreOnCancel, isDirty, contentRef, handleContentChange } = useEntryEditor<Partial<TaskEditFields>, TaskEditFields>({
    scope: 'tasks',
    entityId: task.id,
    isEditing,
    ready,
    // Date, category, tags and links are saved at once and stay out of the autosave, as on an entry's page.
    buildPatch: (content) => ({ title, content }),
    buildRestorePatch: (content) => ({ ...taskEditFields(task.id)!, title, content }),
    readStored: taskEditFields,
    readStamp: (id) => useTaskStore.getState().tasks.find((x) => x.id === id)?.updated_at,
    update: save,
  });

  // The hook's effects run before this one: it takes the baseline only once the text is here.
  useEffect(() => {
    contentRef.current = task.description;
    setReady(true);
  }, []);

  // The title from the store, also during editing (renamed in a list).
  useEffect(() => {
    if (task.title !== ownTitle.current) setTitle(task.title);
    ownTitle.current = null;
  }, [task.title]);

  // Reading: the text as another area's edit of the same task saved it.
  useEffect(() => {
    if (!ready || isEditing || contentRef.current === task.description) return;
    contentRef.current = task.description;
    setEditorEpoch((e) => e + 1);
  }, [ready, isEditing, task.description]);

  const handleDone = async () => {
    cancelAutoSave();
    try {
      await save(task.id, { title: title.trim(), content: contentRef.current });
    } catch (e) {
      // Nothing was saved: re-armed, the edit still counts as changed and is tried again.
      triggerAutoSave();
      reportSaveError(e, '[TaskPage] saving the task');
      // Whoever asked for the save (leaving the page) must learn that it failed.
      throw e;
    }
    setTitle(title.trim());
    showHere(taskView(task.id));
  };

  const handleDelete = async () => {
    // Write what is still deferred first: the trash holds the latest state.
    await flushAutoSave().catch(console.error);
    await deleteTaskWithUndo(task.id);
  };

  const handleCancel = async () => {
    // A task never confirmed with "Done" goes to the trash, like a new entry.
    if (activeView.isNew) return handleDelete();
    const restored = await restoreOnCancel();
    // The page no longer shows this task, editing has already ended.
    if (restored === EDIT_ENDED) return;
    const from = restored ?? taskEditFields(task.id);
    if (from) {
      setTitle(from.title);
      contentRef.current = from.content;
    }
    setEditorEpoch((e) => e + 1);
    showHere(taskView(task.id));
  };

  useEditActions(isEditing, {
    onSave: handleDone, onCancel: handleCancel, onDelete: handleDelete,
    guard: {
      key: guardKey('tasks', task.id),
      title: () => displayTitle(t, 'task', title.trim()),
      isDirty: () => isDirty(!!activeView.isNew),
    },
  });

  return (
    <LibraryPageFrame
      backLabel={t('nav.tasks')}
      onBack={() => showHere({ type: 'tasks' })}
      actions={<EntryEditActions />}
      sections={taskPropertiesSections(t, task, isEditing)}
      head={(
        <TaskHead
          task={task}
          isEditing={isEditing}
          title={isEditing ? title : task.title}
          onTitleChange={(next) => { setTitle(next); triggerAutoSave(); }}
        />
      )}
    >
      {ready && (
        <Description
          key={editorEpoch}
          initial={contentRef.current}
          isEditing={isEditing}
          onChange={handleContentChange}
        />
      )}
    </LibraryPageFrame>
  );
}

/** The description in the app's text editor, for reading and editing, with the host its toolbar, link picker and drops need. */
function Description({ initial, isEditing, onChange }: {
  initial: string;
  isEditing: boolean;
  onChange: (html: string) => void;
}) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const getOrder = useCallback(() => [DESCRIPTION_KEY], []);
  const getContainer = useCallback(() => containerRef.current, []);
  const host = useTextEditorHost({ isEditing, getOrder, getContainer });
  return (
    <TextEditorHostContext.Provider value={host.context}>
      {host.toolbar}
      <div ref={containerRef} className={`relative${isEditing ? ' task-description--editing' : ''}${host.dropActive ? ' block-stack--drop-target' : ''}`}>
        <TextEditor
          initialContent={initial}
          onChange={onChange}
          editable={isEditing}
          placeholder={t('tasks.descriptionPlaceholder')}
          hostKey={DESCRIPTION_KEY}
        />
      </div>
      {host.wordCount && <div className="block-stack-footer">{host.wordCount}</div>}
      {host.overlays}
    </TextEditorHostContext.Provider>
  );
}
